import { notFound } from '../../cms/html.ts';
import { eventDocument } from '../../cms/event-document.ts';
import { publicEntry, type CmsContext } from '../../cms/store.ts';

export async function onRequestGet({ request, env, params }: CmsContext) {
  if (!env.CMS_DB || typeof params.slug !== 'string' || !/^[a-z0-9-]{1,64}$/.test(params.slug)) return notFound();
  try {
    const entry = await publicEntry(env.CMS_DB, params.slug, 'event');
    if (!entry) return notFound();
    return await eventDocument(JSON.parse(entry.published), env, request.url);
  } catch {
    return notFound('El evento no está disponible en este momento.', 503);
  }
}
