import config from '@payload-config';
import { getPayload } from 'payload';
import { renderEditorialPreview } from '@/editorial-preview';
import { authConfig, matchesOrigin, persistence, privateHeaders } from '@/runtime';
import { draftRevision, openStaffDraft } from '@/staff-drafts';
import { staffRouteContext } from '@/staff-proof';
import { renderHuellaPreview } from '@/huella-preview';
import { huellaPilotSlug } from '@/huella';
import { builderContext, renderBuilderDraft } from '@/builder';
import { builderDraft, revisionOf } from '@/builder-drafts';

export async function GET(request: Request, context: { params: Promise<{ collection: string; id: string }> }) {
  const { collection, id } = await context.params;
  const notFound = () => new Response('Vista previa no disponible.', { status: 404, headers: privateHeaders });
  const expected = authConfig().appBaseUrl;
  const builder = (() => { try { return builderContext(); } catch { return null; } })();
  const url = builder?.url ?? staffRouteContext(request)?.url ?? new URL(request.url);
  if ((!matchesOrigin(request, expected) && url.origin !== expected.origin)
    || !/^[1-9]\d{0,15}$/.test(id) || (collection !== 'experiences' && collection !== 'proposals')) return notFound();
  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers: request.headers });
  if (!user) return notFound();
  const doc = await payload.findByID({ collection, id, user, overrideAccess: false, draft: true, depth: 1, disableErrors: true });
  if (!doc) return notFound();
  if (collection === 'experiences' && doc.slug === huellaPilotSlug) {
    try {
      const draft = await openStaffDraft(payload, (await persistence()).D1, user, { id, slug: huellaPilotSlug });
      const revision = url.searchParams.get('revision');
      if (revision !== null && revision !== String(draftRevision(draft.row))) {
        return new Response('El borrador cambió. Pedí una vista previa nueva.', { status: 409, headers: privateHeaders });
      }
      return await renderHuellaPreview(draft.doc.layoutSections);
    } catch { return notFound(); }
  }
  if (builder && (doc.pageLayout != null || url.searchParams.has('revision'))) {
    try {
      const draft = await builderDraft(payload, (await persistence()).D1, user, {
        kind: collection === 'experiences' ? 'event' : 'proposal', id: Number(id),
      });
      const revision = url.searchParams.get('revision');
      if (revision !== null && revision !== String(revisionOf(draft.row))) {
        return new Response('El borrador cambió. Pedí una vista previa nueva.', { status: 409, headers: privateHeaders });
      }
      return await renderBuilderDraft(draft, builder.env.RESERVAS_PUBLIC_ORIGIN);
    } catch { return notFound(); }
  }
  if (url.searchParams.has('revision')) return notFound();
  return renderEditorialPreview(collection, doc);
}
