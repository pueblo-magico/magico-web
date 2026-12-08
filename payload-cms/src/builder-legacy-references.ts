import { CmsError, normalize } from '../../cms/content.ts';
import { pageLayoutFromDraft } from '../../cms/page-layout-from-draft.ts';
import { checkedLayout } from '../../cms/page-layout-operations.ts';
import type { LayoutNode } from '../../cms/page-layout.ts';
import { loadEntryBySlug, type Env } from '../../cms/store.ts';
import { editorForIdentity } from '../../cms/website-access.ts';
import { pilotOrigin } from './runtime.ts';
import { invalid } from './staff-proof.ts';

const sources = [
  { id: 'cms-brangio-cordoiuzin', slug: 'brangio-cordoiuzin' },
  { id: 'cms-tambor-medicina', slug: 'tambor-medicina' },
];

export async function legacyEventReferences(env: Env, identity: { issuer: string; subject: string }, recipeId?: string) {
  const db = env.CMS_DB;
  const requested = recipeId ? sources.filter(source => source.id === recipeId) : sources;
  if (!requested.length || !db || env.CMS_AUTH_ORIGIN !== pilotOrigin || env.CMS_PAYLOAD_SHARED_EDITOR_ENABLED !== 'true') return [];
  try {
    await editorForIdentity(db, identity);
  } catch (error) {
    if (error instanceof CmsError && error.status === 403) return [];
    throw error;
  }
  const entries = await Promise.all(requested.map(async ({ id, slug }) => {
    const entry = await loadEntryBySlug(db, 'event', slug);
    if (!entry) return null;
    const draft = normalize('event', JSON.parse(entry.draft));
    return { catalog: { id, kind: 'event' as const, title: draft.title, path: '/eventos/' + slug }, draft, revision: entry.version };
  }));
  return entries.filter(entry => entry !== null);
}

export function legacyReferenceLayout(entry: Awaited<ReturnType<typeof legacyEventReferences>>[number]) {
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
