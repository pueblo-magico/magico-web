import { notFound, page, proposalShell } from '../../../cms/html.ts';
import { body, canReadProposal, loadEntry, ready, sameOrigin, type CmsContext } from '../../../cms/store.ts';

export function onRequestGet({ env }: CmsContext) {
  if (!env.CMS_DB || !env.CMS_LINK_SECRET) return notFound();
  return proposalShell();
}

export async function onRequestPost({ request, env, params }: CmsContext) {
  try {
    sameOrigin(request);
    const db = ready(env);
    const { token } = await body(request);
    const entry = await loadEntry(db, params.id);
    if (!entry || entry.kind !== 'proposal' || !(await canReadProposal(env, entry, token))) return notFound();
    return page(JSON.parse(entry.published!));
  } catch {
    return notFound();
  }
}
