import { draftPreviewPolicy, draftPreviewShell, notFound, page } from '../cms/html.ts';
import { eventDocument } from '../cms/event-document.ts';
import { previewMediaUrls } from '../cms/preview-media.ts';
import { body, readDraftPreview, ready, sameOrigin, type CmsContext } from '../cms/store.ts';

export function onRequestGet() {
  return draftPreviewShell();
}

export async function onRequestPost({ request, env }: CmsContext) {
  const unavailable = () => notFound('La vista previa no está disponible o el enlace venció.');
  try {
    sameOrigin(request);
    const { token } = await body(request);
    const origin = new URL(request.url).origin;
    const preview = await readDraftPreview(env, ready(env), origin, token);
    if (!preview) return unavailable();
    const { entry, expires } = preview;
    const content = JSON.parse(entry.draft);
    const response = content.kind === 'event'
      ? await eventDocument(content, env, request.url, 'shared', await previewMediaUrls(env, entry, content, origin, expires))
      : page(content, { previewFrame: true });
    const headers = new Headers(response.headers);
    if (content.kind === 'proposal' && content.composer && (
      (content.composer.retreatLayout && content.composer.preset === 'retreat-default') ||
      (content.composer.contact?.href && (content.composer.retreatLayout || content.composer.preset.startsWith('aula-verde-'))))) {
      headers.set('X-CMS-Preview-External-Links', '1');
    }
    headers.set('Content-Security-Policy', draftPreviewPolicy + "; frame-ancestors 'none'");
    const markup = (await response.text()).replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' +
      draftPreviewPolicy + '">');
    return new Response(markup, { headers });
  } catch {
    return unavailable();
  }
}
