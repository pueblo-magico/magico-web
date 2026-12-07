import config from '@payload-config';
import { getPayload } from 'payload';
import { renderEditorialPreview } from '@/editorial-preview';
import { authConfig, matchesOrigin, privateHeaders } from '@/runtime';

export async function GET(request: Request, context: { params: Promise<{ collection: string; id: string }> }) {
  const { collection, id } = await context.params;
  const notFound = () => new Response('Vista previa no disponible.', { status: 404, headers: privateHeaders });
  if (!matchesOrigin(request, authConfig().appBaseUrl)
    || !/^[1-9]\d{0,15}$/.test(id) || (collection !== 'experiences' && collection !== 'proposals')) return notFound();
  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers: request.headers });
  if (!user) return notFound();
  const doc = await payload.findByID({ collection, id, user, overrideAccess: false, draft: true, depth: 1, disableErrors: true });
  if (!doc) return notFound();
  return renderEditorialPreview(collection, doc);
}
