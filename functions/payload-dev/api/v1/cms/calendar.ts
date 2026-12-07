import { payloadCalendarCards, payloadDevOrigin, readPayloadEvents } from '../../../../../cms/payload-published.ts';
import { json, sameOrigin, type CmsContext } from '../../../../../cms/store.ts';

export async function onRequestPost({ request, env }: CmsContext) {
  const origin = payloadDevOrigin(request, env);
  if (!origin) return json({ error: 'Prueba no disponible.' }, 404);
  try { sameOrigin(request); } catch { return json({ error: 'Origen no permitido.' }, 403); }
  try {
    return json({ cards: payloadCalendarCards(await readPayloadEvents(origin)) });
  } catch {
    return json({ error: 'La agenda de prueba no está disponible en este momento.' }, 503);
  }
}
