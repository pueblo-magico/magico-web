import { payloadDevEnabled } from '../../cms/payload-published.ts';

const payloadRoute = /^\/payload-dev(?:\/(?:admin|api|cuenta|vista-previa|_next)(?:\/|$)|\/?$)/;
const websiteCalendar = '/payload-dev/api/v1/cms/calendar';

export async function onRequest(context) {
  const { request, env, data, next } = context;
  const path = new URL(request.url).pathname;
  const forPayload = payloadRoute.test(path) && path !== websiteCalendar;
  if (!payloadDevEnabled(request, env)) return forPayload ? new Response(null, { status: 404 }) : next();
  if (path.startsWith('/payload-dev/_next/static/')) return env.ASSETS.fetch(request);
  const payloadEnv = {
    ASSETS: env.ASSETS,
    D1: env.PAYLOAD_D1,
    R2: env.PAYLOAD_R2,
    PAYLOAD_WORKER_RUNTIME: '1',
    PAYLOAD_ORIGIN: env.PAYLOAD_ORIGIN,
    PAYLOAD_MAGICO_AUTH_ISSUER: env.PAYLOAD_MAGICO_AUTH_ISSUER,
    PAYLOAD_MAGICO_AUTH_CLIENT_ID: env.PAYLOAD_MAGICO_AUTH_CLIENT_ID,
    PAYLOAD_SECRET: env.PAYLOAD_SECRET,
    PAYLOAD_AUTH_SESSION_SECRET: env.PAYLOAD_AUTH_SESSION_SECRET,
    PAYLOAD_BOOTSTRAP_SUBJECTS: env.PAYLOAD_BOOTSTRAP_SUBJECTS,
    RESERVAS_PUBLIC_ORIGIN: env.RESERVAS_PUBLIC_ORIGIN,
  };
  if (!payloadEnv.D1 || !payloadEnv.R2) return forPayload ? new Response(null, { status: 503 }) : next();
  const dispatch = async scopedRequest => {
    const { default: payloadWorker } = await import('../.open-next/worker.js');
    return payloadWorker.fetch(scopedRequest, payloadEnv, {
      waitUntil: promise => context.waitUntil(promise),
      passThroughOnException: () => context.passThroughOnException(),
    });
  };
  data.payloadDispatch = dispatch;
  return forPayload ? dispatch(request) : next();
}
