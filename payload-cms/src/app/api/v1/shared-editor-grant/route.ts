import { getCloudflareContext } from '@opennextjs/cloudflare';
import config from '@payload-config';
import { getPayload } from 'payload';
import { authConfig, matchesOrigin, privateHeaders } from '@/runtime';

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const bindings = env as unknown as { PAYLOAD_INTERNAL_SHARED_GRANT_CHECK?: string };
  if (bindings.PAYLOAD_INTERNAL_SHARED_GRANT_CHECK !== 'true' || !matchesOrigin(request, authConfig().appBaseUrl)) {
    return new Response(null, { status: 404, headers: privateHeaders });
  }
  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers: request.headers });
  if (!user) return new Response(null, { status: 401, headers: privateHeaders });
  if (user.role === 'reader') return new Response(null, { status: 403, headers: privateHeaders });
  return Response.json({ issuer: user.oidcIssuer, subject: user.oidcSubject, role: user.role }, { headers: privateHeaders });
}
