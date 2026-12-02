import { notFound } from '../../cms/html.ts';
import { openPublishedProposal, redeemPublishedProposal } from '../../cms/proposal-access-page.ts';
import { proposalPath } from '../../cms/proposal-path.ts';
import { loadEntryBySlug, ready, type CmsContext } from '../../cms/store.ts';

type Context = CmsContext & { next(): Promise<Response> };

async function load({ env, params }: Context) {
  const slug = params.slug;
  if (!env.CMS_DB || !env.CMS_LINK_SECRET || typeof slug !== 'string' || !proposalPath(slug)) return null;
  return loadEntryBySlug(ready(env), 'proposal', slug);
}

export async function onRequestGet(context: Context) {
  const entry = await load(context);
  return entry?.published ? openPublishedProposal(entry, context.request) : context.next();
}

export async function onRequestPost(context: Context) {
  const { request, env } = context;
  try {
    const entry = await load(context);
    return entry?.published ? await redeemPublishedProposal(env, entry, request) : notFound();
  } catch {
    return notFound();
  }
}
