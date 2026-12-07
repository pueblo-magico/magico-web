import { payloadCalendarCards, payloadDevEnabled, readPayloadEvents, type PayloadCmsContext } from '../../../../../cms/payload-published.ts';
import { json, sameOrigin } from '../../../../../cms/store.ts';

export async function onRequestPost({ request, env, data }: PayloadCmsContext) {
  if (!payloadDevEnabled(request, env) || !data?.payloadDispatch) return json({ error: 'Prueba no disponible.' }, 404);
  try { sameOrigin(request); } catch { return json({ error: 'Origen no permitido.' }, 403); }
  try {
    return json({ cards: payloadCalendarCards(await readPayloadEvents(request, data.payloadDispatch)) });
  } catch {
    return json({ error: 'La agenda de prueba no está disponible en este momento.' }, 503);
  }
}
