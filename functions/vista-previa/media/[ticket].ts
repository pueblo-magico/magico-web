import { previewImageKey } from '../../../cms/preview-media.ts';
import { privateHeaders, readPreviewImage, ready, type CmsContext } from '../../../cms/store.ts';

export async function onRequestGet({ request, env, params }: CmsContext) {
  const unavailable = () => new Response(null, { status: 404, headers: privateHeaders });
  if (!env.CMS_PREVIEW_MEDIA || typeof params.ticket !== 'string') return unavailable();
  try {
    const image = await readPreviewImage(env, ready(env), new URL(request.url).origin, params.ticket);
    if (!image) return unavailable();
    const object = await env.CMS_PREVIEW_MEDIA.get(previewImageKey(image.entry, image.digest));
    if (!object || !object.httpMetadata?.contentType) return unavailable();
    return new Response(object.body, { headers: { ...privateHeaders, 'Content-Type': object.httpMetadata.contentType,
      'Content-Security-Policy': "default-src 'none'; sandbox" } });
  } catch {
    return unavailable();
  }
}
