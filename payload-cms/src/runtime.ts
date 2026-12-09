import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { D1Database } from '@cloudflare/workers-types';
import type { R2StorageOptions } from '@payloadcms/storage-r2';
import { readWebsiteAuthConfig } from '../../functions/_lib/websiteAuthConfig.ts';
import { previewReturnTo } from './preview-auth.ts';
import { payloadBasePath, payloadCookieNamespace, payloadPath } from './paths.ts';

export const installation = 'pueblo-magico';
export const rehearsalPrefix = 'payload-dev-rehearsal-01-';
export const websiteOrigin = 'https://experienciamagico.com';
export const pilotOrigin = 'https://cms-dev-pilot.pueblo-magico-web-2pw.pages.dev';

export const canPublishBuilderPages = () => process.env.PAYLOAD_ORIGIN === pilotOrigin
  && process.env.CMS_PAYLOAD_BUILDER_ENABLED === 'true';

interface Bindings { D1: D1Database; R2: R2StorageOptions['bucket'] }

let local: Promise<{ env: Bindings; dispose: () => Promise<void> }> | undefined;
export async function persistence(): Promise<Bindings> {
  if (process.env.PAYLOAD_WORKER_RUNTIME === '1') {
    return (await getCloudflareContext({ async: true })).env as unknown as Bindings;
  }
  // Resolve Wrangler only in Node.js so Next's file tracer does not ship the local simulator in the Worker.
  const localSimulatorModule = `${'__wrangler'.replaceAll('_', '')}`;
  local ??= import(/* webpackIgnore: true */ localSimulatorModule).then(({ getPlatformProxy }: typeof import('wrangler')) => getPlatformProxy<Bindings>({
    remoteBindings: false,
    ...(process.env.PAYLOAD_LOCAL_EPHEMERAL === '1' || process.env.PAYLOAD_WORKER_BUILD === '1' ? { persist: false } : {}),
  }));
  return (await local).env;
}

export async function closeLocalPersistence() { if (local) await (await local).dispose(); }

export function authConfig(env: NodeJS.ProcessEnv = process.env) {
  const config = readWebsiteAuthConfig({
    WEBSITE_BASE_URL: env.PAYLOAD_ORIGIN,
    WEBSITE_SESSION_SECRET: env.PAYLOAD_AUTH_SESSION_SECRET,
    MAGICO_AUTH_ISSUER: env.PAYLOAD_MAGICO_AUTH_ISSUER,
    MAGICO_AUTH_CLIENT_ID: env.PAYLOAD_MAGICO_AUTH_CLIENT_ID,
  });
  const { hostname, protocol, port } = config.appBaseUrl;
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  if (!local) {
    const allowed = payloadBasePath ? config.appBaseUrl.origin === pilotOrigin
      : protocol === 'https:' && !port && hostname.endsWith('.dev-pueblomagico.workers.dev')
        && hostname !== 'magico-staff-portal-dev.dev-pueblomagico.workers.dev';
    if (!allowed) throw new Error('invalid_payload_dev_origin');
  }
  if (config.sessionSecret === env.PAYLOAD_SECRET) throw new Error('payload_auth_secret_must_be_distinct');
  return { ...config, validateReturnTo: previewReturnTo, ...(payloadBasePath ? { scope: {
    accountPath: payloadPath('/cuenta'),
    cookieNamespace: payloadCookieNamespace,
  } } : {}) };
}

export function matchesOrigin(request: Request, expected: URL) {
  const url = new URL(request.url);
  if (url.origin === expected.origin) return true;
  // The local Next server can replace the incoming loopback host when constructing Request.url.
  const loopback = ['localhost', '127.0.0.1'];
  return expected.protocol === 'http:' && loopback.includes(expected.hostname) && loopback.includes(url.hostname)
    && request.headers.get('Host') === expected.host;
}

export const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };

export function redirect(path: string, cookies: string[] = []) {
  const headers = new Headers({ ...privateHeaders, Location: payloadPath(path) });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}
