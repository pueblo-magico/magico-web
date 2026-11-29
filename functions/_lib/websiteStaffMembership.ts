import type { WebsiteAuthEnv } from './websiteAuthConfig.ts';
import type { WebsiteSession } from './websiteOidc.ts';

export async function hasWebsiteStaffMembership(env: WebsiteAuthEnv, session: WebsiteSession): Promise<boolean> {
  const token = env.WEBSITE_STAFF_MEMBERSHIP_TOKEN?.trim();
  if (!env.WEBSITE_STAFF_PORTAL_ORIGIN || !token || token.length < 32) return false;

  try {
    const portal = new URL(env.WEBSITE_STAFF_PORTAL_ORIGIN);
    if (portal.protocol !== 'https:' || portal.username || portal.password ||
      portal.pathname !== '/' || portal.search || portal.hash) return false;
    const response = await fetch(new URL('/api/v1/integrations/website/staff-membership', portal), {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ issuer: session.issuer, subject: session.subject }),
      redirect: 'manual',
      signal: AbortSignal.timeout(2000),
    });
    if (response.status !== 200) return false;
    const decision: unknown = await response.json();
    return decision !== null && typeof decision === 'object' && !Array.isArray(decision)
      && 'allowed' in decision && decision.allowed === true;
  } catch {
    return false;
  }
}
