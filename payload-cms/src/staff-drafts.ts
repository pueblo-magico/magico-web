import type { D1Database } from '@cloudflare/workers-types';
import type { Payload } from 'payload';
import { CmsError } from '../../cms/content.ts';
import { bookingFor } from '../../cms/reservas-editorial.ts';
import { editorRoles, findGrant } from './access.ts';
import { eventContent } from './content.ts';
import type { Experience } from './payload-types.ts';
import { denied, missing, StaffEditorialError, stale, type SaveInput, type StaffInput } from './staff-proof.ts';
import { huellaPilotSlug, normalizeHuellaLayout } from '../../src/huella-sonora/layout.ts';

type Identity = Pick<StaffInput, 'issuer' | 'subject'>;
type Entry = Pick<StaffInput, 'id' | 'slug'>;
type Version = { id: number; parent_id: number; updated_at: string; published_at: string | null; operation_id: string | null };
type Receipt = { actor: string; issuer: string; subject: string; conversation: string; entry_id: number;
  request_hash: string; result_version_id: number | null };

export async function requireStaffEditor(payload: Payload, identity: Identity) {
  const grant = await findGrant(payload, identity);
  if (!grant?.active || !editorRoles.some(role => role === grant.role)) throw denied();
  return { ...grant, collection: 'users' as const };
}

// Resolve the revision used by the native editor. Break timestamp ties with the
// native version ID so two native saves in the same millisecond differ.
const newer = `later.parent_id = v.parent_id AND later.latest = 1
  AND (later.updated_at > v.updated_at OR (later.updated_at = v.updated_at AND later.id > v.id))`;
const publishedAt = `CASE WHEN public._status = 'published' THEN public.updated_at END`;
const revision = (time: string, id = 0) => Date.parse(time) * 2048 + id % 2048;
const publishedRevision = (row: Version) => row.published_at === null ? null : revision(row.published_at);

async function currentVersion(db: D1Database, entry: Entry) {
  const result = await db.prepare(`SELECT v.id, v.parent_id, v.updated_at, ${publishedAt} AS published_at,
    receipt.operation_id
    FROM _experiences_v v JOIN experiences public ON public.id = v.parent_id
    LEFT JOIN payload_staff_operations receipt ON receipt.result_version_id = v.id
    WHERE v.latest = 1 AND v.version_slug = ? AND (? IS NULL OR v.parent_id = ?)
      AND NOT EXISTS (SELECT 1 FROM _experiences_v later WHERE ${newer})
    LIMIT 2`).bind(entry.slug, entry.id ?? null, entry.id ?? null).all<Version>();
  if (result.results.length !== 1) throw missing();
  return result.results[0]!;
}

type Editor = Awaited<ReturnType<typeof requireStaffEditor>>;

export async function openStaffDraft(payload: Payload, db: D1Database, user: Editor, entry: Entry, depth = 0) {
  const row = await currentVersion(db, entry);
  const saved = await payload.findVersionByID({ collection: 'experiences', id: String(row.id), user,
    overrideAccess: false, disableErrors: true, depth });
  // Payload's version types describe the unpopulated parent even when depth is set.
  const relation = saved?.parent as string | number | { id: number } | null | undefined;
  const parent = typeof relation === 'object' ? relation?.id : relation;
  if (!saved || saved.updatedAt !== row.updated_at || String(parent) !== String(row.parent_id)
    || saved.version.slug !== entry.slug) throw stale();
  return { row, doc: saved.version as Experience };
}

export function draftRevision(row: Version) {
  return revision(row.updated_at, row.id);
}

export function staffEntry({ row, doc }: Awaited<ReturnType<typeof openStaffDraft>>) {
  // Include all editorial content in the Portal fingerprint. Author, status,
  // timestamps and result ID are tracked separately from that fingerprint.
  const { title, intro, legacyId, cover, image, alt, sections, category, start, end,
    location, showInAgenda, ctaLabel, ctaUrl, hero, layoutSections } = doc;
  return {
    id: String(row.parent_id), kind: 'event', slug: doc.slug, revision: draftRevision(row),
    publishedRevision: publishedRevision(row), lastOperationId: row.operation_id,
    draft: { title: title ?? '', intro: intro ?? '', legacyId, cover, image, alt, sections,
      category, start, end, location, showInAgenda, ctaLabel, ctaUrl, hero, layoutSections },
  };
}

async function matchingReceipt(db: D1Database, input: SaveInput) {
  const receipt = await db.prepare('SELECT * FROM payload_staff_operations WHERE operation_id = ?')
    .bind(input.operationId).first<Receipt>();
  if (receipt && (receipt.request_hash !== input.requestHash || receipt.issuer !== input.issuer
    || receipt.subject !== input.subject || receipt.actor !== input.actor || receipt.conversation !== input.conversation
    || String(receipt.entry_id) !== input.id)) throw stale();
  return receipt;
}

export async function saveStaffDraft(payload: Payload, db: D1Database, user: Editor, input: SaveInput) {
  const current = await openStaffDraft(payload, db, user, input);
  const receipt = await matchingReceipt(db, input);
  if (receipt) {
    if (receipt.result_version_id !== current.row.id || current.row.operation_id !== input.operationId) throw stale();
    return staffEntry(current);
  }
  const { row, doc } = current;
  if (draftRevision(row) !== input.expectedRevision || publishedRevision(row) !== input.expectedPublishedRevision) throw stale();
  const huellaLayout = input.patch.field === 'layoutSections' && input.slug === huellaPilotSlug && row.published_at === null
    ? normalizeHuellaLayout(input.patch.value) : null;
  if (input.patch.field === 'layoutSections' && !huellaLayout) throw missing();
  try {
    const candidate = { ...doc, [input.patch.field]: input.patch.value };
    bookingFor(eventContent(candidate), { RESERVAS_PUBLIC_ORIGIN: process.env.RESERVAS_PUBLIC_ORIGIN });
  } catch (error) {
    if (error instanceof CmsError) throw new StaffEditorialError(422, 'invalid_draft_content');
    throw error;
  }

  const attempt = crypto.randomUUID();
  const timestamp = new Date(Math.max(Date.now(), Date.parse(row.updated_at) + 1)).toISOString();
  const forAttempt = 'operation_id = ? AND attempt_id = ?';
  const authRoles = editorRoles.map(() => '?').join(', ');
  // Payload's native D1 adapter writes a version and its arrays separately.
  // Commit a guarded copy, its child rows and the receipt together. The public
  // experiences row is only read, and is part of the compare-and-set.
  await db.batch([
    db.prepare(`INSERT INTO payload_staff_operations
      (operation_id, attempt_id, request_hash, actor, issuer, subject, conversation, entry_id, base_version_id, saved_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, v.parent_id, v.id, ?
      FROM _experiences_v v JOIN experiences public ON public.id = v.parent_id
      WHERE v.id = ? AND v.parent_id = ? AND v.version_slug = ? AND v.latest = 1 AND v.updated_at = ?
        AND (${publishedAt}) IS ?
        AND NOT EXISTS (SELECT 1 FROM _experiences_v later WHERE ${newer})
        AND EXISTS (SELECT 1 FROM users WHERE id = ? AND oidc_issuer = ? AND oidc_subject = ?
          AND active = 1 AND role IN (${authRoles}))
      ON CONFLICT(operation_id) DO NOTHING`).bind(input.operationId, attempt, input.requestHash, input.actor, input.issuer,
      input.subject, input.conversation, timestamp, row.id, row.parent_id, input.slug, row.updated_at, row.published_at,
      user.id, input.issuer, input.subject, ...editorRoles),
    db.prepare(`INSERT INTO _experiences_v (
      parent_id, version_title, version_slug, version_legacy_id, version_intro, version_cover_id, version_image, version_alt,
      version_category, version_start, version_end, version_location, version_show_in_agenda, version_cta_label, version_cta_url,
      version_hero, version_layout_sections, version_page_layout, version_last_edited_by_id, version_updated_at, version_created_at,
      version__status, created_at, updated_at, latest
    ) SELECT v.parent_id, COALESCE(?, v.version_title), v.version_slug, v.version_legacy_id, COALESCE(?, v.version_intro),
      v.version_cover_id, v.version_image, v.version_alt, v.version_category, v.version_start, v.version_end, v.version_location,
      v.version_show_in_agenda, v.version_cta_label, v.version_cta_url, v.version_hero, COALESCE(?, v.version_layout_sections), v.version_page_layout,
      ?, op.saved_at, v.version_created_at, 'draft', op.saved_at, op.saved_at, 1
      FROM _experiences_v v JOIN payload_staff_operations op ON op.base_version_id = v.id
      WHERE op.operation_id = ? AND op.attempt_id = ?`).bind(
      input.patch.field === 'title' ? input.patch.value : null, input.patch.field === 'intro' ? input.patch.value : null,
      huellaLayout ? JSON.stringify(huellaLayout) : null, user.id, input.operationId, attempt),
    db.prepare(`UPDATE payload_staff_operations SET result_version_id = last_insert_rowid() WHERE ${forAttempt}`)
      .bind(input.operationId, attempt),
    db.prepare(`INSERT INTO _experiences_v_version_sections (_order, _parent_id, title, text, image, alt, _uuid)
      SELECT s._order, op.result_version_id, s.title, s.text, s.image, s.alt, s._uuid
      FROM _experiences_v_version_sections s JOIN payload_staff_operations op ON op.base_version_id = s._parent_id
      WHERE op.operation_id = ? AND op.attempt_id = ?`).bind(input.operationId, attempt),
    db.prepare(`UPDATE _experiences_v SET latest = 0 WHERE parent_id = ? AND latest = 1
      AND id != (SELECT result_version_id FROM payload_staff_operations WHERE ${forAttempt})`)
      .bind(row.parent_id, input.operationId, attempt),
  ]);

  const activeEditor = await requireStaffEditor(payload, input);
  const committed = await matchingReceipt(db, input);
  if (!committed) throw stale();
  const reopened = await openStaffDraft(payload, db, activeEditor, input);
  if (reopened.row.id !== committed.result_version_id || reopened.row.operation_id !== input.operationId
    || publishedRevision(reopened.row) !== input.expectedPublishedRevision) throw stale();
  return staffEntry(reopened);
}
