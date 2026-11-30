import { CmsError } from './content.ts';
import { notFound, page, proposalShell } from './html.ts';
import { body, canReadProposal, canReadProposalWithPassword, proposalAccess, ready, sameOrigin, type Entry, type Env } from './store.ts';

export function openPublishedProposal(entry: Entry, request: Request) {
  if (!entry.published) return notFound();
  const { mode } = proposalAccess(entry, new URL(request.url).origin);
  return mode === 'public' ? page(JSON.parse(entry.published)) : proposalShell(mode === 'password');
}

export async function redeemPublishedProposal(env: Env, entry: Entry, request: Request) {
  try {
    sameOrigin(request);
    if (!entry.published) return notFound();
    const { mode } = proposalAccess(entry, new URL(request.url).origin);
    if (mode === 'public') return page(JSON.parse(entry.published));
    const input = await body(request);
    const allowed = mode === 'token' ? await canReadProposal(env, entry, input.token)
      : await canReadProposalWithPassword(env, ready(env), entry, input, request);
    return allowed ? page(JSON.parse(entry.published)) : notFound();
  } catch (error) {
    if (error instanceof CmsError && error.status === 429) return notFound(error.message, 429);
    return notFound();
  }
}
