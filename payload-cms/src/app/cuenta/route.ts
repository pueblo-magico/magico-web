import config from '@payload-config';
import { getPayload } from 'payload';
import { clearWebsiteSession } from '../../../../functions/_lib/websiteOidc.ts';
import { getAdminGrant, getIdentity } from '@/access';
import { authConfig, matchesOrigin, privateHeaders, redirect } from '@/runtime';

export async function GET(request: Request) {
  const auth = authConfig();
  if (!matchesOrigin(request, auth.appBaseUrl)) return new Response(null, { status: 403, headers: privateHeaders });
  const identity = await getIdentity(request.headers);
  if (identity && await getAdminGrant(await getPayload({ config }), identity)) return redirect('/admin');
  return redirect('/admin/login?acceso=denegado', [clearWebsiteSession(auth)]);
}
