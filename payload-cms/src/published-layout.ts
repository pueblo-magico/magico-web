import config from '@payload-config';
import { getPayload } from 'payload';
import { pageLayoutPreview } from '../../cms/page-layout-html.ts';
import { checkedLayout } from '../../cms/page-layout-operations.ts';
import { rehearsalSlug } from './content.ts';
import { renderEditorialPreview } from './editorial-preview.ts';
import { renderHuellaPreview } from './huella-preview.ts';
import { huellaPilotSlug } from './huella.ts';
import { publicLayoutMedia } from './layout-media.ts';
import { payloadPath } from './paths.ts';
import { canPublishBuilderPages, privateHeaders } from './runtime.ts';

export async function renderPublishedLayout(request: Request, slug: string, kind: 'event' | 'proposal') {
  const missing = () => new Response('Página no disponible.', { status: 404, headers: privateHeaders });
  if (!canPublishBuilderPages() || !rehearsalSlug(slug)) return missing();
  const collection = kind === 'event' ? 'experiences' : 'proposals';
  const payload = await getPayload({ config });
  const user = kind === 'proposal' ? (await payload.auth({ headers: request.headers })).user : undefined;
  if (kind === 'proposal' && !user) return missing();
  const { docs } = await payload.find({ collection, draft: false, depth: 1, limit: 1,
    overrideAccess: kind === 'event', user,
    where: { and: [{ _status: { equals: 'published' } }, { slug: { equals: slug } }] },
  });
  const doc = docs[0];
  if (!doc) return missing();
  const canonical = payloadPath('/' + (kind === 'event' ? 'eventos' : 'presupuestos') + '/' + slug);
  if (kind === 'event' && slug === huellaPilotSlug && 'layoutSections' in doc) return renderHuellaPreview(doc.layoutSections, true);
  if (doc.pageLayout) {
    const layout = checkedLayout(doc.pageLayout);
    return pageLayoutPreview(kind === 'event' ? publicLayoutMedia(layout, slug) : layout, doc.title, process.env.RESERVAS_PUBLIC_ORIGIN, canonical);
  }
  return kind === 'proposal' ? renderEditorialPreview('proposals', doc) : missing();
}
