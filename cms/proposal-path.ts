import { PRIVATE_PROPOSALS } from '../scripts/private-proposal.mjs';

const existing = new Set(PRIVATE_PROPOSALS.map(({ path }) => path));
export function proposalPath(slug: string) {
  const path = '/presupuestos/' + slug;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug) && slug !== 'cms' && !existing.has(path) ? path : undefined;
}
