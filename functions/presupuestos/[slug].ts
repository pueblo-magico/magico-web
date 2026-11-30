import { notFound, page, proposalShell } from '../../cms/html.ts';
import { proposalPath } from '../../cms/proposal-path.ts';
import { body, canReadProposal, loadEntryBySlug, ready, sameOrigin, type CmsContext } from '../../cms/store.ts';

type Context = CmsContext & { next(): Promise<Response> };

async function load({ env, params }: Context) {
  const slug = params.slug;
  if (!env.CMS_DB || !env.CMS_LINK_SECRET || typeof slug !== 'string' || !proposalPath(slug)) return null;
  return loadEntryBySlug(ready(env), 'proposal', slug);
}

export async function onRequestGet(context: Context) {
  const entry = await load(context);
  if (entry?.published && entry.slug === 'british-aires' && new URL(context.request.url).origin === 'https://experienciamagico.com') {
    return page(JSON.parse(entry.published));
  }
  return entry?.published ? proposalShell() : context.next();
}

export async function onRequestPost(context: Context) {
  const { request, env } = context;
  try {
    sameOrigin(request);
    const entry = await load(context);
    if (!entry?.published) return notFound();
    const { token } = await body(request);
    return await canReadProposal(env, entry, token) ? page(JSON.parse(entry.published)) : notFound();
  } catch {
    return notFound();
  }
}
