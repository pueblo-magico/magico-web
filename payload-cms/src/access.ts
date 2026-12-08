import type { Access, Payload, PayloadRequest } from 'payload';
import { readWebsiteSession, type WebsiteSession } from '../../functions/_lib/websiteOidc.ts';
import type { User } from './payload-types.ts';
import { authConfig } from './runtime.ts';

export const roles = ['reader', 'editor', 'publisher', 'admin'] as const;
type Role = typeof roles[number];

function hasRole(user: PayloadRequest['user'], allowed: readonly Role[]) {
  return user?.collection === 'users' && user.active === true && allowed.includes(user.role);
}

export const readContent: Access = ({ req }) => hasRole(req.user, roles);
export const editorRoles = ['editor', 'publisher', 'admin'] as const;
export const canUseBuilder = (user: PayloadRequest['user']) =>
  process.env.CMS_PAYLOAD_BUILDER_ENABLED === 'true' && hasRole(user, editorRoles);
export const editContent: Access = ({ req }) => hasRole(req.user, editorRoles);
export const manageUsers: Access = ({ req }) => hasRole(req.user, ['admin']);
export const publisherRoles = ['publisher', 'admin'] as const;
export const canPublish = (user: PayloadRequest['user']) => hasRole(user, publisherRoles);

export async function findGrant(payload: Payload, identity: Pick<WebsiteSession, 'issuer' | 'subject'>): Promise<User | undefined> {
  const result = await payload.find({
    collection: 'users',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { and: [{ oidcIssuer: { equals: identity.issuer } }, { oidcSubject: { equals: identity.subject } }] },
  });
  return result.docs[0];
}

export async function getIdentity(headers: Headers) {
  try {
    const config = authConfig();
    return await readWebsiteSession(new Request(config.appBaseUrl, { headers }), config);
  } catch {
    return null;
  }
}

export async function getAdminGrant(payload: Payload, identity: WebsiteSession) {
  const grant = await findGrant(payload, identity);
  if (grant) return grant.active ? grant : null;
  const bootstrap = process.env.PAYLOAD_BOOTSTRAP_SUBJECTS?.split(',').map(subject => subject.trim()) ?? [];
  if (!identity.email || !bootstrap.includes(identity.subject)) return null;
  try {
    return await payload.create({ collection: 'users', overrideAccess: true, data: {
      email: identity.email, name: identity.displayName, oidcIssuer: identity.issuer,
      oidcSubject: identity.subject, active: true, role: 'admin',
    } });
  } catch {
    // Multiple callbacks for the same subject can race on the unique grant.
    const current = await findGrant(payload, identity);
    return current?.active ? current : null;
  }
}
