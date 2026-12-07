import { clearWebsiteSession } from '../../../../../../../functions/_lib/websiteOidc.ts';
import { authConfig, matchesOrigin, privateHeaders, redirect } from '@/runtime';

export async function POST(request: Request) {
  const config = authConfig();
  if (!matchesOrigin(request, config.appBaseUrl) || request.headers.get('Origin') !== config.appBaseUrl.origin) {
    return new Response(null, { status: 403, headers: privateHeaders });
  }
  return redirect('/admin/login', [clearWebsiteSession(config)]);
}
