import { readWebsiteAuthConfig } from '../functions/_lib/websiteAuthConfig.ts';
import { readWebsiteSession } from '../functions/_lib/websiteOidc.ts';
import { CmsError } from './content.ts';
import { cmsIdentity } from './identity.ts';
import { hash, type Actor, type Db, type Env } from './store.ts';

export function cmsWebsiteAuth(env: Env, request: Request) {
  try {
    const config = readWebsiteAuthConfig(env);
    if (config.appBaseUrl.origin === env.CMS_AUTH_ORIGIN && new URL(request.url).origin === env.CMS_AUTH_ORIGIN) {
      return config;
    }
  } catch { /* Fail closed when the CMS OAuth setup is incomplete. */ }
  throw new CmsError(503, 'El ingreso con Mágico Auth no está disponible en este origen.');
}

export async function websiteEditor(request: Request, env: Env, db: Db) {
  const session = await readWebsiteSession(request, cmsWebsiteAuth(env, request));
  if (!session) throw new CmsError(401, 'Ingresá con Mágico Auth.');
  return editorForIdentity(db, session);
}

export async function editorForIdentity(db: Db, identity: { issuer: string; subject: string }) {
  const digest = 'oidc:' + await hash(cmsIdentity(identity.issuer, identity.subject));
  const editor = await db.prepare('SELECT digest,label FROM cms_keys WHERE digest=? AND revoked_at IS NULL')
    .bind(digest).first<Actor>();
  if (!editor) throw new CmsError(403, 'Tu cuenta no tiene acceso editorial.', 'cms_access_denied');
  return editor;
}
