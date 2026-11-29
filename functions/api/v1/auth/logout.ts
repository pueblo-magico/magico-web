import { configuredWebsiteAuth } from '../../../_lib/websiteAuthResponses.ts';
import { clearWebsiteSession, websiteEndSessionUrl } from '../../../_lib/websiteOidc.ts';
import { clearWebsiteCookie, websiteCookieName } from '../../../_lib/websiteAuthCookies.ts';
import type { WebsiteAuthEnv } from '../../../_lib/websiteAuthConfig.ts';

export async function onRequestPost({ request, env }: { request: Request; env: WebsiteAuthEnv }): Promise<Response> {
  const config = configuredWebsiteAuth(env);
  if (config instanceof Response) return config;
  if (request.headers.get('Origin') !== config.appBaseUrl.origin) {
    return Response.json({ error: { code: 'invalid_origin', message: 'La solicitud no es válida.' } }, { status: 403 });
  }
  const headers = new Headers({ 'Cache-Control': 'no-store', 'Set-Cookie': clearWebsiteSession(config) });
  if (new URL(request.url).searchParams.get('hard') !== '1') return new Response(null, { headers, status: 204 });
  headers.append('Set-Cookie', clearWebsiteCookie(websiteCookieName('transaction', config.appBaseUrl), config.appBaseUrl));
  try {
    return Response.json({ endSessionUrl: await websiteEndSessionUrl(config) }, { headers });
  } catch {
    return Response.json({ error: 'provider_logout_unavailable' }, { status: 503, headers });
  }
}
