import { CmsError, normalize } from '../../cms/content.ts';
import { pageLayoutFromDraft } from '../../cms/page-layout-from-draft.ts';
import { checkedLayout } from '../../cms/page-layout-operations.ts';
import type { LayoutNode } from '../../cms/page-layout.ts';
import { loadEntryBySlug, type Env } from '../../cms/store.ts';
import { editorForIdentity } from '../../cms/website-access.ts';
import { pilotOrigin } from './runtime.ts';
import { invalid } from './staff-proof.ts';

const prefix = 'cms-';
type Identity = { issuer: string; subject: string };
const catalogEntry = (slug: string, title: string) => ({ id: prefix + slug, kind: 'event' as const, title, path: '/eventos/' + slug });

async function referenceDb(env: Env, identity: Identity) {
  const db = env.CMS_DB;
  if (!db || env.CMS_AUTH_ORIGIN !== pilotOrigin || env.CMS_PAYLOAD_SHARED_EDITOR_ENABLED !== 'true') return;
  try {
    await editorForIdentity(db, identity);
    return db;
  } catch (error) {
    if (!(error instanceof CmsError && error.status === 403)) throw error;
  }
}

export async function legacyEventReferenceCatalog(env: Env, identity: Identity) {
  const db = await referenceDb(env, identity);
  if (!db) return [];
  const { results } = await db.prepare(
    "SELECT slug, json_extract(draft, '$.title') AS title FROM cms_entries WHERE kind='event' ORDER BY slug",
  ).all<{ slug: string; title: unknown }>();
  return results.map(({ slug, title }) => catalogEntry(slug, typeof title === 'string' && title.trim() ? title : slug));
}

export async function legacyEventReference(env: Env, identity: Identity, recipeId: string) {
  if (!recipeId.startsWith(prefix)) return;
  const slug = recipeId.slice(prefix.length);
  const db = await referenceDb(env, identity);
  if (!db) return;
  const entry = await loadEntryBySlug(db, 'event', slug);
  if (!entry) return;
  const draft = normalize('event', JSON.parse(entry.draft));
  return { catalog: catalogEntry(slug, draft.title || slug), draft, revision: entry.version };
}

export function legacyReferenceLayout(entry: NonNullable<Awaited<ReturnType<typeof legacyEventReference>>>) {
  const layout = entry.draft.pageLayout ?? pageLayoutFromDraft(entry.draft);
  let index = 0;
  function assignIds(nodes: LayoutNode[]) {
    for (const node of nodes) {
      // A refreshed source revision invalidates component operations based on an earlier copy.
      node.id = 'cms-' + entry.revision + '-' + ++index;
      assignIds(node.children ?? []);
    }
  }
  assignIds(layout.sections);
  try { return checkedLayout(layout); }
  catch { throw invalid(); }
}
