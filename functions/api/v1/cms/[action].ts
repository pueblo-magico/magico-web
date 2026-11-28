import { CmsError } from '../../../../cms/content.ts';
import { editorialAction } from '../../../../cms/editorial-api.ts';
import { actor, body, json, login, logout, publicCards, ready, sameOrigin, type CmsContext } from '../../../../cms/store.ts';
import { cmsWebsiteAuth, websiteEditor } from '../../../../cms/website-access.ts';
import { clearWebsiteSession } from '../../../_lib/websiteOidc.ts';

export async function onRequestPost({ request, env, params }: CmsContext) {
  try {
    const action = params.action as string;
    sameOrigin(request);
    if (action === 'calendar') {
      if (!env.CMS_DB) return json({ cards: [] });
      return json({ cards: await publicCards(env.CMS_DB) });
    }
    const db = ready(env);
    const input = await body(request);
    if (env.CMS_AUTH_ORIGIN) {
      if (action === 'login') throw new CmsError(403, 'Ingresá con Mágico Auth.');
      if (action === 'logout') return json({ ok: true }, 200, {
        'Set-Cookie': clearWebsiteSession(cmsWebsiteAuth(env, request)),
      });
      return await editorialAction(action, env, db, await websiteEditor(request, env, db), input, request.url);
    }
    if (action === 'login') return login(request, env, db, input.key).catch(errorResponse);
    if (action === 'logout') return logout(request, db).catch(errorResponse);
    const who = await actor(request, db);
    return await editorialAction(action, env, db, who, input, request.url);
  } catch (error) { return errorResponse(error); }
}

export function onRequestGet() {
  return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
}

function errorResponse(error: unknown) {
  if (error instanceof CmsError) return json({ error: error.message, ...(error.code ? { code: error.code } : {}),
    ...(error.fields ? { fields: error.fields } : {}) }, error.status);
  console.error('CMS request failed');
  return json({ error: 'El editor no está disponible en este momento.' }, 503);
}
