import { CmsError, type Content } from './content.ts';
import { fetchReservasEventOffer, linkedReservasPricing, reservasBookingReference, reservasOrigin } from './reservas-event-pricing.ts';

export function bookingFor(content: Content, env: { RESERVAS_PUBLIC_ORIGIN?: string }) {
  const pricing = content.kind === 'event' ? linkedReservasPricing(content) : undefined;
  if (!pricing?.bookingUrl) return;
  if (reservasBookingReference(pricing.bookingUrl)?.origin !== reservasOrigin(env.RESERVAS_PUBLIC_ORIGIN)) {
    const message = 'Usá el enlace de inscripción de Reservas de este ambiente.';
    throw new CmsError(400, message, 'invalid_input', { [pricing.field]: message });
  }
  return pricing;
}

export async function verifyBookingOnPublish(content: Content, env: { RESERVAS_PUBLIC_ORIGIN?: string }, previous?: Content) {
  const pricing = bookingFor(content, env);
  if (!pricing || (previous?.kind === 'event' && pricing.bookingUrl === linkedReservasPricing(previous)?.bookingUrl)) return;
  if (!await fetchReservasEventOffer(pricing.bookingUrl, env.RESERVAS_PUBLIC_ORIGIN)) {
    const message = 'No pudimos comprobar la inscripción en Reservas. Revisá el enlace y que la oferta esté habilitada.';
    throw new CmsError(422, message, 'reservas_offer_unavailable', { [pricing.field]: message });
  }
}
