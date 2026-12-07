import { CmsError } from './content.ts';
import { editorialAction } from './editorial-api.ts';
import { editorShell, notFound } from './html.ts';
import { isLayoutPath, sharedEditorApi, sharedEditorGrant, sharedEditorPath, sharedEditorPilot } from './payload-shared-paths.ts';
import { pageLayoutAction } from './page-layout-editor.ts';
import { body, json, privateHeaders, ready, sameOrigin, type Env } from './store.ts';
import { cmsWebsiteAuth, editorForIdentity } from './website-access.ts';

const drafts = new Set([
  'list', 'open', 'create', 'save', 'validate', 'activity', 'preview', 'preview-link',
  'suggest-copy-slug', 'builder-schema', 'builder-compose', 'event-layout-schema',
  'proposal-schema', 'list-media', 'check-reservas-link',
]);
const publishing = new Set(['publish', 'unpublish', 'rotate-link', 'set-proposal-access']);
type DispatchGrant = (request: Request) => Promise<Response>;

export function sharedEditorAvailable(request: Request, env: Env) {
  return env.CMS_PAYLOAD_DEV_ENABLED === 'true' && env.CMS_PAYLOAD_SHARED_EDITOR_ENABLED === 'true'
    && env.CMS_AUTH_ORIGIN === sharedEditorPilot && env.PAYLOAD_ORIGIN === sharedEditorPilot
    && new URL(request.url).origin === sharedEditorPilot;
}

async function readGrant(request: Request, dispatch: DispatchGrant) {
  const url = new URL(sharedEditorGrant, sharedEditorPilot);
  const headers = new Headers({ Host: url.host, Accept: 'application/json' });
  const cookie = request.headers.get('Cookie');
  if (cookie) headers.set('Cookie', cookie);
  const response = await dispatch(new Request(url, { headers, redirect: 'manual' }));
  if (response.status === 401) throw new CmsError(401, 'Ingresá a Payload con Mágico Auth.');
  if (response.status === 403) throw new CmsError(403, 'Tu cuenta necesita permiso de edición en Payload.', 'cms_access_denied');
  if (!response.ok) throw new CmsError(503, 'No pudimos verificar tu acceso.');
  const grant = await response.json() as { issuer?: unknown; subject?: unknown; role?: unknown } | null;
  if (!grant || typeof grant.issuer !== 'string' || typeof grant.subject !== 'string' || !grant.subject
    || !['editor', 'publisher', 'admin'].some(role => role === grant.role)) {
    throw new CmsError(403, 'Tu cuenta necesita permiso de edición en Payload.', 'cms_access_denied');
  }
  return { issuer: grant.issuer, subject: grant.subject, canPublish: grant.role !== 'editor' };
}

export async function sharedEditor(request: Request, env: Env, dispatchGrant: DispatchGrant) {
  const path = new URL(request.url).pathname;
  const builder = isLayoutPath(path);
  const isScreen = path === sharedEditorPath || (builder && !path.startsWith(sharedEditorApi));
  if (!sharedEditorAvailable(request, env)) return new Response(null, { status: 404, headers: privateHeaders });
  if (builder && env.CMS_PAYLOAD_BUILDER_ENABLED !== 'true') return new Response(null, { status: 404, headers: privateHeaders });
  if (request.method !== (isScreen ? 'GET' : 'POST')) {
    return json({ error: 'Método no permitido.' }, 405, { Allow: isScreen ? 'GET' : 'POST' });
  }
  const action = path.startsWith(sharedEditorApi) ? path.slice(sharedEditorApi.length) : '';
  if (!isScreen && !builder && !drafts.has(action) && !publishing.has(action)) return json({ error: 'No encontramos esa acción.' }, 404);
  try {
    if (!isScreen) sameOrigin(request);
    const config = cmsWebsiteAuth(env, request);
    const db = ready(env);
    const grant = await readGrant(request, dispatchGrant);
    if (grant.issuer !== config.issuer) throw new CmsError(403, 'La cuenta no corresponde a este ambiente.', 'cms_access_denied');
    if (publishing.has(action) && !grant.canPublish) throw new CmsError(403, 'Tu cuenta solo puede guardar borradores.');
    const actor = await editorForIdentity(db, grant);
    if (builder) return await pageLayoutAction(request, env, db, actor, action);
    if (isScreen) return editorShell(false, { canPublish: grant.canPublish });
    const input = await body(request);
    if (action === 'create' && input.publish === true && !grant.canPublish) {
      throw new CmsError(403, 'Tu cuenta solo puede guardar borradores.');
    }
    return await editorialAction(action, env, db, actor, input, request.url);
  } catch (error) {
    const known = error instanceof CmsError;
    const message = known ? error.message : 'El editor no está disponible en este momento.';
    const status = known ? error.status : 503;
    if (isScreen) {
      if (status === 401) return new Response(null, { status: 303,
        headers: { ...privateHeaders, Location: '/payload-dev/admin/login' } });
      return notFound(message, status);
    }
    return json({ error: message, ...(known && error.code ? { code: error.code } : {}),
      ...(known && error.fields ? { fields: error.fields } : {}) }, status);
  }
}
