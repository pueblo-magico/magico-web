import { editorShell, notFound } from '../../cms/html.ts';
import { type CmsContext } from '../../cms/store.ts';
import { cmsWebsiteAuth } from '../../cms/website-access.ts';

export function onRequestGet({ env, request }: CmsContext) {
  if (!env.CMS_DB || !/^[a-f0-9]{64}$/.test(env.CMS_LINK_SECRET ?? '')) {
    return notFound('El editor de contenido todavía no está habilitado.', 503);
  }
  if (env.CMS_AUTH_ORIGIN) {
    try { cmsWebsiteAuth(env, request); }
    catch { return notFound('El ingreso con Mágico Auth no está disponible en este origen.', 503); }
  }
  return editorShell(Boolean(env.CMS_AUTH_ORIGIN));
}
