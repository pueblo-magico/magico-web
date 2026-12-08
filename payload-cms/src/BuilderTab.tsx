import { notFound } from 'next/navigation';
import type { DocumentViewServerProps } from 'payload';
import { canUseBuilder } from './access.ts';
import BuilderWorkspace from './BuilderWorkspace';

export default function BuilderTab({ initPageResult }: DocumentViewServerProps) {
  const { collectionConfig, docID, req } = initPageResult;
  const collection = collectionConfig?.slug;
  if (!canUseBuilder(req.user) || (collection !== 'experiences' && collection !== 'proposals') || docID == null) notFound();
  const page = `${collection === 'experiences' ? 'event' : 'proposal'}-${docID}`;
  return <BuilderWorkspace key={page} page={page} />;
}
