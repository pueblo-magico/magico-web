import config from '@payload-config';
import { getPayload, type Where } from 'payload';
import { type EditorialDoc } from './content.ts';

export async function publishedExperiences(scope: Where, limit: number) {
  const payload = await getPayload({ config });
  const result = await payload.find({ collection: 'experiences', overrideAccess: true,
    where: { and: [{ _status: { equals: 'published' } }, scope] },
    draft: false, depth: 1, limit, sort: 'slug',
    select: { slug: true, _status: true, updatedAt: true, title: true, intro: true, location: true,
      start: true, end: true, category: true, showInAgenda: true, image: true, alt: true, cover: true,
      ctaLabel: true, ctaUrl: true, sections: true, layoutSections: true, hero: true, pageLayout: true },
  });
  return { docs: result.docs as EditorialDoc[], total: result.totalDocs };
}
