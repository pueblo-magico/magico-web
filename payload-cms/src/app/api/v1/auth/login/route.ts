import { beginWebsiteLogin } from '../../../../../../../functions/_lib/websiteOidc.ts';
import { authConfig, matchesOrigin, privateHeaders } from '@/runtime';

export async function GET(request: Request) {
  try {
    const config = authConfig();
    if (!matchesOrigin(request, config.appBaseUrl)) return new Response(null, { status: 403, headers: privateHeaders });
    return await beginWebsiteLogin(config, undefined, new URL(request.url).searchParams.get('returnTo') ?? undefined);
  } catch {
    return new Response('El ingreso con Mágico Auth no está disponible.', { status: 503, headers: privateHeaders });
  }
}
