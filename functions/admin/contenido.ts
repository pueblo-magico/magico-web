import { editorShell, notFound } from '../../cms/html.ts';
import { type CmsContext } from '../../cms/store.ts';

export function onRequestGet({ env }: CmsContext) {
  if (!env.CMS_DB || !/^[a-f0-9]{64}$/.test(env.CMS_LINK_SECRET ?? '')) {
    return notFound('El editor de contenido todavía no está habilitado.', 503);
  }
  return editorShell();
}
