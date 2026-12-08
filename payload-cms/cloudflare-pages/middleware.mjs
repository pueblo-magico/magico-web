import { AsyncLocalStorage } from 'node:async_hooks';
import { payloadDevEnabled } from '../../cms/payload-published.ts';
import { sharedEditor, sharedEditorAvailable } from '../../cms/payload-shared-editor.ts';
import { layoutBrowserApi, layoutEditorPath, layoutMediaPath, layoutStaffApi, sharedEditorApi, sharedEditorGrant, sharedEditorPath, sharedEditorPilot } from '../../cms/payload-shared-paths.ts';
import { isLegacyBuilderPreview } from '../../cms/page-layout-editor.ts';
import { readWebsiteAuthConfig } from '../../functions/_lib/websiteAuthConfig.ts';
import { matchesWebsiteCallbackTransaction, readWebsiteSession } from '../../functions/_lib/websiteOidc.ts';
import { payloadCookieNamespace } from '../src/paths.ts';

const payloadRoute = /^\/payload-dev(?:\/(?:admin|api|cuenta|vista-previa|presupuestos|_next)(?:\/|$)|\/?$)/;
const websiteCalendar = '/payload-dev/api/v1/cms/calendar';
const authCallback = '/api/v1/auth/callback';
const adminRoot = '/payload-dev/admin';
const adminLogin = adminRoot + '/login';
const payloadRequestScope = new AsyncLocalStorage();
const websiteFetch = globalThis.fetch;
const WebsiteRequest = globalThis.Request;
let runtimeScoped = false;

function fetchWithPayloadRuntime(fetchPayload) {
  return payloadRequestScope.run(true, () => {
    if (runtimeScoped) return fetchPayload();
    try {
      return fetchPayload();
    } finally {
      // OpenNext installs its fetch and Request shims synchronously on first entry.
      // Keep them available inside Payload without changing Website requests.
      const payloadFetch = globalThis.fetch;
      const PayloadRequest = globalThis.Request;
      if (payloadFetch !== websiteFetch) {
        globalThis.fetch = (input, init) => (payloadRequestScope.getStore() ? payloadFetch : websiteFetch)(input, init);
      }
      if (PayloadRequest !== WebsiteRequest) {
        globalThis.Request = new Proxy(WebsiteRequest, {
          construct(target, args, newTarget) {
            return Reflect.construct(payloadRequestScope.getStore() ? PayloadRequest : target, args, newTarget);
          },
        });
      }
      runtimeScoped = true;
    }
  });
}

export async function onRequest(context) {
  const { request, env, data, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const isPayloadPath = payloadRoute.test(path) && path !== websiteCalendar;
  if (!payloadDevEnabled(request, env)) return isPayloadPath ? new Response(null, { status: 404 }) : next();
  const legacyPreview = isLegacyBuilderPreview(path);
  const builderScreen = path === layoutEditorPath || path.startsWith(layoutMediaPath);
  const builderEnabled = url.origin === sharedEditorPilot && env.PAYLOAD_ORIGIN === sharedEditorPilot
    && env.CMS_PAYLOAD_BUILDER_ENABLED === 'true';
  if (builderScreen && !builderEnabled) return new Response(null, { status: 404 });
  const isSharedEditor = path === sharedEditorPath || path.startsWith(sharedEditorApi) || legacyPreview;
  if (path === sharedEditorGrant || (isSharedEditor && !sharedEditorAvailable(request, env))) {
    return new Response(null, { status: 404 });
  }
  if (path === '/payload-dev' + authCallback) return new Response(null, { status: 404 });
  const isSharedCallback = path === authCallback && request.method === 'GET';
  if (!path.startsWith('/payload-dev/') && path !== '/payload-dev' && !isSharedCallback) return next();
  if (isSharedCallback && (!env.PAYLOAD_AUTH_SESSION_SECRET ||
    !await matchesWebsiteCallbackTransaction(request, env.PAYLOAD_AUTH_SESSION_SECRET, payloadCookieNamespace))) return next();
  if (path.startsWith('/payload-dev/_next/static/')) return env.ASSETS.fetch(request);
  const sharedEnabled = sharedEditorAvailable(request, env);
  const readsLegacyReference = [layoutBrowserApi, layoutStaffApi].some(prefix =>
    path.startsWith(prefix) && ['documentation', 'open', 'compose', 'create'].includes(path.slice(prefix.length)));
  const payloadEnv = {
    ...(builderEnabled && sharedEnabled && readsLegacyReference && {
      CMS_DB: env.CMS_DB,
      CMS_AUTH_ORIGIN: env.CMS_AUTH_ORIGIN,
    }),
    ASSETS: env.ASSETS,
    D1: env.PAYLOAD_D1,
    R2: env.PAYLOAD_R2,
    PAYLOAD_WORKER_RUNTIME: '1',
    CMS_PAYLOAD_SHARED_EDITOR_ENABLED: sharedEnabled ? 'true' : 'false',
    CMS_PAYLOAD_BUILDER_ENABLED: builderEnabled ? 'true' : 'false',
    PAYLOAD_ORIGIN: env.PAYLOAD_ORIGIN,
    PAYLOAD_MAGICO_AUTH_ISSUER: env.MAGICO_AUTH_ISSUER,
    PAYLOAD_MAGICO_AUTH_CLIENT_ID: env.MAGICO_AUTH_CLIENT_ID,
    PAYLOAD_SECRET: env.PAYLOAD_SECRET,
    PAYLOAD_AUTH_SESSION_SECRET: env.PAYLOAD_AUTH_SESSION_SECRET,
    PAYLOAD_BOOTSTRAP_SUBJECTS: env.PAYLOAD_BOOTSTRAP_SUBJECTS,
    PAYLOAD_STAFF_API_ENABLED: env.PAYLOAD_STAFF_API_ENABLED,
    PAYLOAD_STAFF_SERVICE_KEY: env.PAYLOAD_STAFF_SERVICE_KEY,
    PAYLOAD_STAFF_PUBLIC_KEY: env.PAYLOAD_STAFF_PUBLIC_KEY,
    PAYLOAD_STAFF_REQUEST_URL: request.url,
    RESERVAS_PUBLIC_ORIGIN: env.RESERVAS_PUBLIC_ORIGIN,
  };
  const forPayload = isPayloadPath || isSharedCallback;
  if (!payloadEnv.D1 || !payloadEnv.R2) return forPayload ? new Response(null, { status: 503 }) : next();
  if ((path === adminRoot || path.startsWith(adminRoot + '/')) && path !== adminLogin && path !== adminLogin + '/') {
    const config = readWebsiteAuthConfig({
      WEBSITE_BASE_URL: payloadEnv.PAYLOAD_ORIGIN,
      WEBSITE_SESSION_SECRET: payloadEnv.PAYLOAD_AUTH_SESSION_SECRET,
      MAGICO_AUTH_ISSUER: payloadEnv.PAYLOAD_MAGICO_AUTH_ISSUER,
      MAGICO_AUTH_CLIENT_ID: payloadEnv.PAYLOAD_MAGICO_AUTH_CLIENT_ID,
    });
    const auth = { ...config, scope: { accountPath: '/payload-dev/cuenta', cookieNamespace: payloadCookieNamespace } };
    if (!await readWebsiteSession(request, auth)) {
      return new Response(null, {
        status: 303, headers: { Location: adminLogin, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' },
      });
    }
  }
  const dispatch = async (scopedRequest, requestBindings = payloadEnv) => {
    const { default: payloadWorker } = await import('../.open-next/worker.js');
    return fetchWithPayloadRuntime(() => payloadWorker.fetch(scopedRequest, requestBindings, {
      waitUntil: promise => context.waitUntil(promise),
      passThroughOnException: () => context.passThroughOnException(),
    }));
  };
  if (isSharedCallback) {
    url.pathname = '/payload-dev' + authCallback;
    return dispatch(new Request(url, request));
  }
  if (isSharedEditor) {
    return sharedEditor(request, env, grantRequest => dispatch(grantRequest, {
      ...payloadEnv, PAYLOAD_INTERNAL_SHARED_GRANT_CHECK: 'true',
    }), legacyPreview);
  }
  if (builderScreen) {
    url.pathname = layoutBrowserApi + (path === layoutEditorPath ? 'shell' : 'legacy-media');
    return dispatch(new Request(url, request));
  }
  data.payloadDispatch = scopedRequest => dispatch(scopedRequest);
  return forPayload ? dispatch(request) : next();
}
