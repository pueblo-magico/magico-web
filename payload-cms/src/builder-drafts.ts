import type { D1Database } from '@cloudflare/workers-types';
import type { Payload } from 'payload';
import type { PageLayout } from '../../cms/page-layout.ts';
import { agendaColumns, type AgendaPatch } from './builder-agenda.ts';
import type { DocumentRow, DocumentWrite } from './builder-document.ts';
import { editorRoles } from './access.ts';
import { rehearsalSlug } from './content.ts';
import { missing, stale } from './staff-proof.ts';
import type { Experience, Proposal, User } from './payload-types.ts';

export const collectionsByKind = { event: 'experiences', proposal: 'proposals' } as const;
export type Kind = keyof typeof collectionsByKind;
export type BuilderEditor = User & { collection: 'users' };
export type Target = { kind: Kind; id?: number; slug?: string };
type Version = { id: number; parent_id: number; updated_at: string; published_at: string | null; operation: string | null };

export function targetForId(id: string): Target | undefined {
  const match = /^(event|proposal)-([1-9]\d{0,15})$/u.exec(id);
  const number = Number(match?.[2]);
  if (match && Number.isSafeInteger(number)) return { kind: match[1] as Kind, id: number };
}

const tables = {
  event: { columns: 'category start end location show_in_agenda cta_label cta_url hero layout_sections'.split(' '),
    lines: false },
  proposal: { columns: 'client dates guests valid_through currency includes terms composer'.split(' '),
    lines: true },
};
const baseColumns = 'title slug legacy_id intro cover_id image alt created_at'.split(' ');
export const snapshotColumns = (kind: Kind) => [...baseColumns, ...tables[kind].columns];
const laterVersion = (versions: string) => `NOT EXISTS (SELECT 1 FROM ${versions} later
  WHERE later.parent_id = v.parent_id AND later.latest = 1
    AND (later.updated_at > v.updated_at OR (later.updated_at = v.updated_at AND later.id > v.id)))`;
const publishedAt = "CASE WHEN document._status = 'published' THEN document.updated_at END";

export function revisionOf(row: Version) {
  return Date.parse(row.updated_at) * 2048 + row.id % 2048;
}

export async function builderDraft(payload: Payload, db: D1Database, user: BuilderEditor, target: Target) {
  const collection = collectionsByKind[target.kind];
  const versions = `_${collection}_v`;
  const row = await db.prepare(`SELECT v.id, v.parent_id, v.updated_at, ${publishedAt} AS published_at,
    v.version_builder_operation AS operation FROM ${versions} v JOIN ${collection} document ON document.id=v.parent_id
    WHERE v.latest=1 AND (? IS NULL OR v.parent_id=?) AND (? IS NULL OR v.version_slug=?)
      AND ${laterVersion(versions)} LIMIT 1`).bind(target.id ?? null, target.id ?? null, target.slug ?? null, target.slug ?? null).first<Version>();
  if (!row) throw missing();
  const result = await payload.findVersionByID({ collection, id: String(row.id), user, overrideAccess: false, disableErrors: true, depth: 0 });
  if (!result || result.updatedAt !== row.updated_at || Number(result.parent) !== row.parent_id || !rehearsalSlug(result.version.slug)) throw stale();
  return { row, kind: target.kind, doc: result.version as Experience | Proposal };
}

// Store a guarded native version and its child rows as one D1 batch. The
// Payload D1 adapter's normal createVersion sequence cannot condition the
// version insert on the base revision observed by the builder.
export async function appendBuilderDraft(db: D1Database, user: BuilderEditor, current: Awaited<ReturnType<typeof builderDraft>>,
  layout: PageLayout | undefined, operation: string, agenda?: AgendaPatch, document?: DocumentWrite) {
  const { row, kind, doc } = current;
  const collection = collectionsByKind[kind];
  const versions = `_${collection}_v`;
  const columns = snapshotColumns(kind);
  const updates = new Map<string, string | number | null>(Object.entries(agenda ?? {}).map(([key, value]) => {
    const column = agendaColumns[key as keyof AgendaPatch];
    const stored = key === 'start' || key === 'end' ? value ? String(value) + 'T12:00:00.000Z' : null : typeof value === 'boolean' ? Number(value) : value;
    return [column, stored];
  }));
  for (const [key, value] of document?.columns ?? []) updates.set(key, value);
  const unique = ['slug', 'legacy_id'].filter(key => updates.has(key) && updates.get(key) != null);
  const available = unique.map(key => `AND NOT EXISTS (SELECT 1 FROM ${collection} other WHERE other.id != v.parent_id AND other.${key}=?)
    AND NOT EXISTS (SELECT 1 FROM ${versions} other WHERE other.parent_id != v.parent_id AND other.latest=1 AND other.version_${key}=?)`).join(' ');
  const timestamp = new Date(Math.max(Date.now(), Date.parse(row.updated_at) + 1)).toISOString();
  const roles = editorRoles.map(() => '?').join(', ');
  const inserted = `(SELECT id FROM ${versions} WHERE parent_id=? AND updated_at=? AND version_builder_operation=?)`;
  const insertKey = [row.parent_id, timestamp, operation] as const;
  const copyRows = (table: string, fields: string) => db.prepare(`INSERT INTO ${table} (_parent_id, _order, ${fields})
    SELECT ${inserted}, _order, ${fields} FROM ${table} WHERE _parent_id=? AND ${inserted} IS NOT NULL`)
    .bind(...insertKey, row.id, ...insertKey);
  const writeRows = (table: string, fields: string, items?: DocumentRow[]) => items === undefined ? copyRows(table, fields)
    : db.prepare(`INSERT INTO ${table} (_parent_id, _order, ${fields})
      SELECT ${inserted}, CAST(item.key AS INTEGER) + 1, ${fields.split(', ').map(field => `json_extract(item.value, '$.${field}')`).join(', ')}
      FROM json_each(?) item WHERE ${inserted} IS NOT NULL`).bind(...insertKey, JSON.stringify(items), ...insertKey);

  const result = await db.batch([
    db.prepare(`INSERT INTO ${versions} (parent_id, ${columns.map(column => 'version_' + column).join(', ')},
      version_page_layout, version_builder_operation, version_last_edited_by_id,
      version_updated_at, version__status, created_at, updated_at, latest)
    SELECT v.parent_id, ${columns.map(column => updates.has(column) ? '?' : 'v.version_' + column).join(', ')},
      ${layout ? '?' : 'v.version_page_layout'}, ?, ?, ?, 'draft', ?, ?, 1
    FROM ${versions} v JOIN ${collection} document ON document.id=v.parent_id
    WHERE v.id=? AND v.parent_id=? AND v.version_slug=? AND v.latest=1 AND v.updated_at=?
      AND (${publishedAt}) IS ? AND ${laterVersion(versions)} ${available}
      AND EXISTS (SELECT 1 FROM users WHERE id=? AND oidc_issuer=? AND oidc_subject=? AND active=1 AND role IN (${roles}))`)
      .bind(...columns.flatMap(column => updates.has(column) ? [updates.get(column)!] : []), ...(layout ? [JSON.stringify(layout)] : []),
        operation, user.id, timestamp, timestamp, timestamp,
        row.id, row.parent_id, doc.slug, row.updated_at, row.published_at,
        ...unique.flatMap(key => [updates.get(key)!, updates.get(key)!]), user.id, user.oidcIssuer, user.oidcSubject, ...editorRoles),
    writeRows(versions + '_version_sections', 'title, text, image, alt, _uuid', document?.sections),
    ...(tables[kind].lines ? [writeRows(versions + '_version_lines', 'label, quantity, amount_minor, _uuid', document?.lines)] : []),
    db.prepare(`UPDATE ${versions} SET latest=0 WHERE parent_id=? AND id != ${inserted} AND latest=1`)
      .bind(row.parent_id, ...insertKey),
  ]);
  if (result[0]?.meta.changes !== 1) throw stale();
}
