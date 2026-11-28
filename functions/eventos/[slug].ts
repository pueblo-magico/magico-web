import { notFound, page } from '../../cms/html.ts';
import { publicEntry, type CmsContext } from '../../cms/store.ts';

export async function onRequestGet({ request, env, params }: CmsContext) {
  if (!env.CMS_DB || typeof params.slug !== 'string' || !/^[a-z0-9-]{1,64}$/.test(params.slug)) return notFound();
  try {
    const entry = await publicEntry(env.CMS_DB, params.slug, 'event');
    if (!entry) return notFound();
    const event = JSON.parse(entry.published);
    const current = new URL(request.url);
    const canonical = current.origin === env.CMS_PUBLIC_ORIGIN
      ? current.origin + '/eventos/' + params.slug : undefined;
    return page(event, { canonical, description: event.intro.slice(0, 155), shareImage: event.image });
  } catch {
    return notFound('El evento no está disponible en este momento.', 503);
  }
}
