import { completeWebsiteCallback } from '../../../../../../../functions/_lib/websiteOidc.ts';
import { authConfig, matchesOrigin, privateHeaders, redirect } from '@/runtime';

export async function GET(request: Request) {
  try {
    const config = authConfig();
    if (!matchesOrigin(request, config.appBaseUrl)) return new Response(null, { status: 403, headers: privateHeaders });
    return await completeWebsiteCallback(request, config);
  } catch {
    return redirect('/admin/login?acceso=error');
  }
}
