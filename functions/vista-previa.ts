import { draftPreviewPolicy, draftPreviewShell, notFound, page } from '../cms/html.ts';
import { eventDocument } from '../cms/event-document.ts';
import { body, readDraftPreview, ready, sameOrigin, type CmsContext } from '../cms/store.ts';

export function onRequestGet() {
  return draftPreviewShell();
}

export async function onRequestPost({ request, env }: CmsContext) {
  const unavailable = () => notFound('La vista previa no está disponible o el enlace venció.');
  try {
    sameOrigin(request);
    const { token } = await body(request);
    const entry = await readDraftPreview(env, ready(env), new URL(request.url).origin, token);
    if (!entry) return unavailable();
    const content = JSON.parse(entry.draft);
    const response = content.kind === 'event' ? await eventDocument(content, env, request.url, 'shared') : page(content);
    const headers = new Headers(response.headers);
    headers.set('Content-Security-Policy', draftPreviewPolicy + "; frame-ancestors 'none'");
    const markup = (await response.text()).replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' +
      draftPreviewPolicy + '">');
    return new Response(markup, { headers });
  } catch {
    return unavailable();
  }
}
