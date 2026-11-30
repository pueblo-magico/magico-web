import { notFound, proposalShell } from '../../../cms/html.ts';
import { openPublishedProposal, redeemPublishedProposal } from '../../../cms/proposal-access-page.ts';
import { loadEntry, ready, type CmsContext } from '../../../cms/store.ts';

export async function onRequestGet({ env, params, request }: CmsContext) {
  if (!env.CMS_DB || !env.CMS_LINK_SECRET) return notFound();
  const entry = await loadEntry(ready(env), params.id);
  return entry?.kind === 'proposal' && entry.published ? openPublishedProposal(entry, request) : proposalShell();
}

export async function onRequestPost({ request, env, params }: CmsContext) {
  try {
    const db = ready(env);
    const entry = await loadEntry(db, params.id);
    return entry?.kind === 'proposal' && entry.published ? await redeemPublishedProposal(env, entry, request) : notFound();
  } catch {
    return notFound();
  }
}
