import { proposalContract } from './proposal-schema.ts';
import { CmsError, parseKind } from './content.ts';
import { eventLayoutContract } from './event-layout-schema.ts';
import { eventDocument } from './event-document.ts';
import { page } from './html.ts';
import { listMedia } from './media-library.ts';
import { preparePreviewMedia } from './preview-media.ts';
import { fetchReservasEventOffer, reservasBookingReference, reservasOrigin } from './reservas-event-pricing.ts';
import { builderSchema, composePage } from './page-builder.ts';
import { adminAction, draftPreviewDuration, draftPreviewLink, json, loadEntry, type Actor, type Db, type Env } from './store.ts';

export async function editorialAction(
  action: string, env: Env, db: Db, who: Actor, input: Record<string, unknown>, requestUrl: string,
): Promise<Response> {
  if (action === 'builder-schema') return json(builderSchema(input.kind === undefined ? undefined : parseKind(input.kind)));
  if (action === 'builder-compose') {
    const entry = input.sourceId === undefined ? null : await loadEntry(db, input.sourceId);
    return json(composePage(input, entry ? { kind: entry.kind, draft: JSON.parse(entry.draft) } : undefined));
  }
  if (action === 'proposal-schema') return json(proposalContract);
  if (action === 'event-layout-schema') return json(eventLayoutContract);
  if (action === 'list-media') return json(await listMedia(env, input, requestUrl));
  if (action === 'check-reservas-link') {
    const reference = reservasBookingReference(input.bookingUrl);
    if (!reference || reference.origin !== reservasOrigin(env.RESERVAS_PUBLIC_ORIGIN)) {
      throw new CmsError(400, 'Usá el enlace de inscripción de Reservas de este ambiente.', 'invalid_input');
    }
    const offer = await fetchReservasEventOffer(reference.url, env.RESERVAS_PUBLIC_ORIGIN);
    if (!offer) throw new CmsError(422, 'La inscripción de Reservas no está disponible. Revisá el enlace y que la oferta esté habilitada.', 'reservas_offer_unavailable');
    return json({ offer });
  }
  if (action === 'preview' || action === 'preview-link') {
    const entry = await loadEntry(db, input.id);
    if (!entry) throw new CmsError(404, 'No encontramos esa página.');
    if ((action === 'preview-link' || input.version !== undefined) && input.version !== entry.version) {
      throw new CmsError(409, 'El borrador cambió. Volvé a abrirlo para ver la versión actual.', 'version_conflict');
    }
    const content = JSON.parse(entry.draft);
    if (action === 'preview-link') {
      const ttl = draftPreviewDuration(input.ttlSeconds);
      const origin = new URL(requestUrl).origin;
      if (content.kind === 'event' && env.CMS_PREVIEW_MEDIA) {
        await preparePreviewMedia(env.CMS_PREVIEW_MEDIA, entry, content, origin);
        if ((await loadEntry(db, entry.id))?.version !== entry.version) {
          throw new CmsError(409, 'El borrador cambió. Volvé a abrirlo para ver la versión actual.', 'version_conflict');
        }
      }
      return json(await draftPreviewLink(env, entry, origin, ttl));
    }
    const preview = entry.kind === 'event' ? await eventDocument(content, env, requestUrl, true) : page(content);
    const bookingLinks = preview.headers.get('X-CMS-Preview-Booking-Links') === '1';
    return json({ markup: await preview.text(), interactive: entry.kind === 'event' && !!env.ASSETS,
      ...(bookingLinks ? { bookingLinks } : {}) });
  }
  return adminAction(action, env, db, who, input, new URL(requestUrl).origin);
}
