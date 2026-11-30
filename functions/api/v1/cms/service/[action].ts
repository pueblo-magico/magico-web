import { CmsError, parseKind, parseSlug } from '../../../../../cms/content.ts';
import { editorialAction } from '../../../../../cms/editorial-api.ts';
import { body, entryDetails, hash, json, loadEntryBySlug, ready, type Actor, type CmsContext } from '../../../../../cms/store.ts';

const SERVICE_AUTH = /^Bearer (pmcms_api_[a-f0-9]{64})$/i;
const ACTIONS = new Set(['list', 'open', 'lookup', 'create', 'save', 'preview', 'preview-link', 'publish',
  'unpublish', 'rotate-link', 'set-proposal-access', 'activity', 'suggest-copy-slug', 'validate', 'proposal-schema', 'event-layout-schema', 'check-reservas-link', 'list-media']);

function unauthorized() {
  return json({ code: 'unauthorized', error: 'Se requiere una clave de servicio CMS válida.' }, 401,
    { 'WWW-Authenticate': 'Bearer realm="cms-service"' });
}

export async function onRequest({ request, env, params }: CmsContext) {
  if (request.method !== 'POST') return json({ code: 'method_not_allowed', error: 'Método no permitido.' }, 405,
    { Allow: 'POST' });
  if (new URL(request.url).protocol !== 'https:') {
    return json({ code: 'https_required', error: 'Esta API requiere HTTPS.' }, 403);
  }
  // Server-to-server only. Origin is not an identity or an authentication factor.
  if (request.headers.has('Origin') || request.headers.has('Sec-Fetch-Site')) {
    return json({ code: 'server_only', error: 'Llamá esta API desde el backend, no desde el navegador.' }, 403);
  }
  const key = SERVICE_AUTH.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!key) return unauthorized();
  const action = params.action;
  if (typeof action !== 'string' || !ACTIONS.has(action)) {
    return json({ code: 'action_not_found', error: 'No encontramos esa acción editorial.' }, 404);
  }
  try {
    const db = ready(env);
    const who = await db.prepare('SELECT digest,label FROM cms_keys WHERE digest=? AND revoked_at IS NULL')
      .bind(await hash(key)).first<Actor>();
    if (!who) return unauthorized();
    const input = await body(request);
    if (action === 'lookup') {
      const entry = await loadEntryBySlug(db, parseKind(input.kind), parseSlug(input.slug));
      if (!entry) throw new CmsError(404, 'No encontramos esa página.', 'entry_not_found');
      return json(await entryDetails(env, entry, new URL(request.url).origin));
    }
    return await editorialAction(action, env, db, who, input, request.url);
  } catch (error) {
    if (error instanceof CmsError) {
      const code = error.code ?? ({ 400: 'invalid_input', 404: 'entry_not_found', 409: 'conflict',
        413: 'body_too_large', 415: 'unsupported_content_type', 503: 'unavailable' } as Record<number, string>)[error.status] ?? 'request_failed';
      return json({ code, error: error.message, ...(error.fields ? { fields: error.fields } : {}) }, error.status);
    }
    console.error('CMS service request failed');
    return json({ code: 'unavailable', error: 'La API editorial no está disponible en este momento.' }, 503);
  }
}
