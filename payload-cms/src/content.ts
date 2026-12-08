import { normalize, type EventContent, type ProposalContent } from '../../cms/content.ts';
import { rehearsalPrefix, websiteOrigin } from './runtime.ts';
import { payloadPath } from './paths.ts';
import { huellaPilotSlug, isHuellaLayout } from '../../src/huella-sonora/layout.ts';

export type EditorialDoc = Record<string, unknown> & { id: number | string; slug: string; updatedAt: string; _status?: string };

export function rehearsalSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64 && value.startsWith(rehearsalPrefix)
    && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.slice(rehearsalPrefix.length));
}

function date(value: unknown) {
  return typeof value === 'string' ? value.slice(0, 10) : '';
}

function mediaRecord(value: unknown) {
  return value && typeof value === 'object' && 'filename' in value ? value as { filename: string; alt?: string; mimeType?: string } : undefined;
}

export function eventContent(doc: Record<string, unknown>, options: { publishing?: boolean } = {}) {
  const media = mediaRecord(doc.cover);
  return normalize('event', {
    title: doc.title, intro: doc.intro, location: doc.location,
    start: date(doc.start), end: date(doc.end), showInAgenda: doc.showInAgenda,
    ...(doc.category === 'landing' ? { pageType: 'landing' } : {}),
    image: doc.image || (media ? '/uploads/' + encodeURIComponent(media.filename) : ''), alt: doc.alt || media?.alt,
    ctaLabel: doc.ctaLabel, ctaUrl: doc.ctaUrl,
    sections: isHuellaLayout(doc.layoutSections) ? doc.sections : doc.layoutSections ?? doc.sections, hero: doc.hero,
  }, options.publishing) as EventContent;
}

export function proposalContent(doc: Record<string, unknown>, publishing = false) {
  return normalize('proposal', { ...doc, pageLayout: undefined, validThrough: date(doc.validThrough) }, publishing) as ProposalContent;
}

export function publishedEvent(doc: EditorialDoc, origin: string) {
  const revision = Date.parse(doc.updatedAt);
  if (doc._status !== 'published' || !rehearsalSlug(doc.slug) || (doc.slug === huellaPilotSlug && doc.showInAgenda !== true) || !Number.isSafeInteger(revision) || revision < 1) return null;
  if (doc.pageLayout != null && (doc.category === 'landing' || doc.showInAgenda === false)) return null;
  const cover = mediaRecord(doc.cover);
  const content = eventContent(doc, { publishing: true });
  if (cover && !doc.image) content.image = origin + payloadPath(`/api/v1/published/cover/${doc.slug}`);
  return { id: String(doc.id), slug: doc.slug, kind: 'event', state: 'published', revision,
    canonicalUrl: `${websiteOrigin}/eventos/${doc.slug}`, content };
}

export { mediaRecord };
