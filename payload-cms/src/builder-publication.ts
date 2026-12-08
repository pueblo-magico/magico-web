import type { D1Database } from '@cloudflare/workers-types';
import type { Payload } from 'payload';
import { CmsError } from '../../cms/content.ts';
import { canPublish, publisherRoles } from './access.ts';
import { builderDraft, collectionsByKind, revisionOf, snapshotColumns, type BuilderEditor, type Kind } from './builder-drafts.ts';
import { rehearsalSlug } from './content.ts';
import { validateEditorialSnapshot } from './editorial-snapshot.ts';
import { payloadPath } from './paths.ts';
import { canPublishBuilderPages, pilotOrigin } from './runtime.ts';
import { denied, invalid, positive, stale } from './staff-proof.ts';

type Actor = { actor: string; issuer: string; subject: string; conversation: string };
const operationId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const publicPath = { event: 'eventos', proposal: 'presupuestos' } as const;

export async function builderPublication(payload: Payload, db: D1Database, user: BuilderEditor, actor: Actor,
  action: 'publish' | 'publication', target: { kind: Kind; id: number }, input: Record<string, unknown>, externalId: string) {
  if (!canPublishBuilderPages() || !canPublish(user)) throw denied();
  if (!positive(input.revision) || typeof input.operationId !== 'string' || !operationId.test(input.operationId)) throw invalid();
  const { kind, id } = target;
  const collection = collectionsByKind[kind];
  const operation = JSON.stringify(['publish', actor.issuer, actor.subject, actor.actor, actor.conversation, input.operationId, input.revision]);
  const receipt = async () => {
    // A later draft doesn't change the published record. Withdrawal or a new publish replaces its receipt.
    const row = await db.prepare(`SELECT slug FROM ${collection} WHERE id=? AND _status='published' AND builder_operation=?`)
      .bind(id, operation).first<{ slug: string }>();
    return row && rehearsalSlug(row.slug) ? { id: externalId, kind, slug: row.slug, revision: input.revision, operationId: input.operationId,
      url: pilotOrigin + payloadPath('/' + publicPath[kind] + '/' + row.slug) } : null;
  };
  const existing = await receipt();
  if (existing || action === 'publication') return existing;

  const current = await builderDraft(payload, db, user, target);
  if (revisionOf(current.row) !== input.revision) {
    const recovered = await receipt();
    if (recovered) return recovered;
    throw stale();
  }
  const persisted = await payload.findByID({ collection, id, draft: false, depth: 0, overrideAccess: false, user, disableErrors: true });
  if (!persisted) throw stale();
  const published = persisted._status === 'published' ? { ...persisted } : null;
  if ((published?.updatedAt ?? null) !== current.row.published_at) {
    const recovered = await receipt();
    if (recovered) return recovered;
    throw stale();
  }
  const candidate = { ...current.doc };
  if (kind === 'event' && candidate.cover && typeof candidate.cover !== 'object') {
    candidate.cover = await payload.findByID({ collection: 'media', id: candidate.cover, depth: 0, overrideAccess: false, user });
  }
  let snapshot: Awaited<ReturnType<typeof validateEditorialSnapshot>>;
  try { snapshot = await validateEditorialSnapshot(kind, candidate, published, true); }
  catch (error) {
    if (error instanceof CmsError) throw error;
    throw new CmsError(400, 'Revisá el diseño de la página antes de publicar.');
  }

  const { row } = current;
  const versions = `_${collection}_v`;
  const columns = snapshotColumns(kind).filter(column => column !== 'layout_sections');
  const time = new Date(Math.max(Date.now(), Date.parse(row.updated_at) + 1, Date.parse(persisted.updatedAt) + 1)).toISOString();
  const selected = `(SELECT id FROM ${versions} WHERE parent_id=? AND updated_at=? AND version_builder_operation=?)`;
  const attempt = JSON.stringify(['publication', operation, crypto.randomUUID()]);
  const key = [id, time, attempt] as const;
  const children = [
    ['sections', 'title, text, image, alt'],
    ...(kind === 'proposal' ? [['lines', 'label, quantity, amount_minor']] : []),
  ];
  // One D1 transaction publishes only the confirmed version, copies its arrays,
  // records the actor, and checks the active publisher grant at commit time.
  await db.batch([
    db.prepare(`INSERT INTO ${versions} (parent_id, ${columns.map(col => 'version_' + col).join(', ')},
      version_page_layout, ${kind === 'event' ? 'version_layout_sections,' : ''} version_builder_operation,
      version_last_edited_by_id, version_updated_at, version__status, created_at, updated_at, latest)
    SELECT v.parent_id, ${columns.map(col => 'v.version_' + col).join(', ')}, ?,
      ${kind === 'event' ? 'COALESCE(?, v.version_layout_sections),' : ''} ?, ?, ?, 'published', ?, ?, 1
    FROM ${versions} v JOIN ${collection} d ON d.id=v.parent_id
    WHERE v.id=? AND v.parent_id=? AND v.version_slug=? AND v.latest=1 AND v.updated_at=? AND d.updated_at=?
      AND NOT EXISTS (SELECT 1 FROM ${versions} latest WHERE latest.parent_id=v.parent_id AND latest.latest=1
        AND (latest.updated_at > v.updated_at OR (latest.updated_at=v.updated_at AND latest.id > v.id)))
      AND EXISTS (SELECT 1 FROM users WHERE id=? AND oidc_issuer=? AND oidc_subject=? AND active=1 AND role IN (?, ?))`)
      .bind(snapshot.layout ? JSON.stringify(snapshot.layout) : null, ...(kind === 'event' ? [snapshot.native ? JSON.stringify(snapshot.native) : null] : []),
        attempt, user.id, time, time, time, row.id, id, current.doc.slug, row.updated_at, persisted.updatedAt,
        user.id, actor.issuer, actor.subject, ...publisherRoles),
    db.prepare(`UPDATE ${collection} AS d SET ${columns.map(col => col + ' = v.version_' + col).join(', ')},
      page_layout=v.version_page_layout, ${kind === 'event' ? 'layout_sections=v.version_layout_sections,' : ''}
      builder_operation=?, last_edited_by_id=v.version_last_edited_by_id,
      updated_at=v.version_updated_at, _status='published'
      FROM ${versions} v WHERE d.id=? AND v.id=${selected}`).bind(operation, id, ...key),
    ...children.flatMap(([name, fields]) => {
      const versionRows = `${versions}_version_${name}`;
      const mainRows = `${collection}_${name}`;
      return [
        db.prepare(`DELETE FROM ${mainRows} WHERE _parent_id=? AND ${selected} IS NOT NULL`).bind(id, ...key),
        db.prepare(`INSERT INTO ${mainRows} (_order, _parent_id, id, ${fields})
          SELECT _order, ?, COALESCE(_uuid, lower(hex(randomblob(12)))), ${fields}
          FROM ${versionRows} WHERE _parent_id=? AND ${selected} IS NOT NULL`).bind(id, row.id, ...key),
        db.prepare(`INSERT INTO ${versionRows} (_order, _parent_id, _uuid, ${fields})
          SELECT _order, ${selected}, id, ${fields} FROM ${mainRows} WHERE _parent_id=? AND ${selected} IS NOT NULL`)
          .bind(...key, id, ...key),
      ];
    }),
    db.prepare(`UPDATE ${versions} SET latest=0 WHERE parent_id=? AND id != ${selected} AND latest=1`).bind(id, ...key),
  ]);
  const committed = await receipt();
  if (!committed) throw stale();
  return committed;
}
