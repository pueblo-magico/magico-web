import { configuredWebsiteAuth, websiteAuthJson } from '../../_lib/websiteAuthResponses.ts';
import { clearWebsiteSession, readWebsiteSession } from '../../_lib/websiteOidc.ts';
import { hasWebsiteStaffMembership } from '../../_lib/websiteStaffMembership.ts';
import type { WebsiteAuthEnv } from '../../_lib/websiteAuthConfig.ts';

export async function onRequestGet({ request, env }: { request: Request; env: WebsiteAuthEnv }): Promise<Response> {
  const config = configuredWebsiteAuth(env);
  if (config instanceof Response) return config;
  const session = await readWebsiteSession(request, config);
  if (!session) return websiteAuthJson({ status: 'signed_out' }, 401, { 'Set-Cookie': clearWebsiteSession(config) });
  return websiteAuthJson({
    status: 'authenticated',
    canAccessStaffPortal: await hasWebsiteStaffMembership(env, session),
    user: {
      displayName: session.displayName,
      ...(session.email ? { email: session.email } : {}),
      ...(session.pictureUrl ? { pictureUrl: session.pictureUrl } : {}),
    },
  });
}
