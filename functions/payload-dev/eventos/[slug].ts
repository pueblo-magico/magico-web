import { eventDocument } from '../../../cms/event-document.ts';
import { notFound } from '../../../cms/html.ts';
import { isPayloadRehearsalSlug, payloadDevEnabled, readPayloadEvents, type PayloadCmsContext } from '../../../cms/payload-published.ts';
import { privateHeaders } from '../../../cms/store.ts';

export async function onRequestGet({ request, env, params, data }: PayloadCmsContext) {
  if (!payloadDevEnabled(request, env) || !data?.payloadDispatch || !isPayloadRehearsalSlug(params.slug)) return notFound();
  try {
    if (env.CMS_PAYLOAD_BUILDER_ENABLED === 'true') {
      const url = new URL('/payload-dev/api/v1/published/layout/' + params.slug, request.url);
      const response = await data.payloadDispatch(new Request(url, {
        headers: { Host: url.host }, redirect: 'manual',
      }));
      if (response.status !== 404) return response;
    }
    const event = (await readPayloadEvents(request, data.payloadDispatch)).find(({ slug }) => slug === params.slug);
    if (!event) return notFound();
    const response = await eventDocument(event.content, env, request.url, false, undefined, event.canonicalUrl);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(privateHeaders)) headers.set(key, value);
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return notFound('El evento de prueba no está disponible en este momento.', 503);
  }
}
