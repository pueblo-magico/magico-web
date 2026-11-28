import { CmsError } from '../../../../cms/content.ts';
import { page } from '../../../../cms/html.ts';
import { actor, adminAction, body, json, loadEntry, login, logout, publicCards, ready, sameOrigin, type CmsContext } from '../../../../cms/store.ts';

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
    if (action === 'login') return login(request, env, db, input.key).catch(errorResponse);
    if (action === 'logout') return logout(request, db).catch(errorResponse);
    const who = await actor(request, db);
    if (action === 'preview') {
      const entry = await loadEntry(db, input.id);
      if (!entry) throw new CmsError(404, 'No encontramos esa página.');
      return json({ markup: await page(JSON.parse(entry.draft)).text() });
    }
    return await adminAction(action, env, db, who, input);
  } catch (error) { return errorResponse(error); }
}

export function onRequestGet() {
  return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
}

function errorResponse(error: unknown) {
  if (error instanceof CmsError) return json({
    error: error.message, ...(error.fields ? { fields: error.fields } : {}),
  }, error.status);
  console.error('CMS request failed');
  return json({ error: 'El editor no está disponible en este momento.' }, 503);
}
