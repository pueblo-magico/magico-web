import { CmsError } from './content.ts';
import { escape } from './escape.ts';
import { checkedLayout } from './page-layout-operations.ts';
import { layoutHeaders, pageLayoutPreview, readPageLayoutShell } from './page-layout-html.ts';
import { layoutBrowserApi, layoutMediaPath, layoutPreviewPath } from './payload-shared-paths.ts';
import { loadEntry, privateHeaders, type Db, type Env } from './store.ts';

const mediaId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:avif|gif|jpeg|png|webp)$/;
const legacyId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const isLegacyBuilderPreview = (path: string) => path.startsWith(layoutPreviewPath) && legacyId.test(path.slice(layoutPreviewPath.length));

export const mediaTypes = { avif: 'image/avif', gif: 'image/gif', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;

export function imageFormat(bytes: Uint8Array): keyof typeof mediaTypes | undefined {
  const prefix = Array.from(bytes.subarray(0, 12));
  const start = String.fromCharCode(...prefix);
  if (prefix[0] === 255 && prefix[1] === 216 && prefix[2] === 255) return 'jpeg';
  if (prefix[0] === 137 && start.slice(1, 8) === 'PNG\r\n\x1a\n') return 'png';
  if (start.startsWith('GIF87a') || start.startsWith('GIF89a')) return 'gif';
  if (start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP') return 'webp';
  if (start.slice(4, 12) === 'ftypavif' || start.slice(4, 12) === 'ftypavis') return 'avif';
}

export function layoutEditorShell(focused?: { id: string; back: string }) {
  const title = focused ? 'Editor de página' : 'Constructor de páginas';
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex,nofollow"><title>${title} · Pueblo Mágico</title>
    <link rel="stylesheet" href="/cms-layout-admin.v1.css"><link rel="stylesheet" href="/cms-rich-text.v1.css"><script type="module" src="/cms-layout-editor.v1.js"></script></head>
    <body class="pm-layout-admin" data-api="${layoutBrowserApi}"${focused ? ` data-page="${escape(focused.id)}"` : ''}>
    <header class="pm-builder-toolbar"><div><a href="${focused ? escape(focused.back) : '/payload-dev/admin'}">${focused ? 'Volver a Payload' : 'Payload'}</a></div>
      <h1${focused ? ' data-page-title' : ''}>${title}</h1><div id="layout-toolbar"></div></header>
    <p id="layout-status" role="status" aria-live="polite"></p>
    <div class="pm-preview-split">
      <main class="pm-builder-workspace" id="layout-editor" aria-label="Editor de diseño"><p>Cargando páginas…</p></main>
      <aside id="layout-preview-pane" class="pm-preview-pane" aria-label="Vista previa guardada" hidden></aside>
    </div>
    <dialog id="layout-dialog" class="pm-builder-dialog"></dialog></body></html>`, { headers: { ...layoutHeaders,
      'Content-Security-Policy': layoutHeaders['Content-Security-Policy'].replace('frame-src ', "frame-src 'self' "),
    } });
}

// Historical preview URLs and image references are read-only.
export async function readLegacyBuilderPreview(request: Request, env: Env, db: Db) {
  const url = new URL(request.url);
  const entry = await loadEntry(db, url.pathname.slice(layoutPreviewPath.length));
  const revision = url.searchParams.get('revision');
  if (revision !== null && revision !== String(entry?.version)) throw new CmsError(409, 'El borrador cambió. Pedí una vista previa nueva.');
  const draft = entry && JSON.parse(entry.draft);
  if (!entry || !draft?.pageLayout) throw new CmsError(404, 'No encontramos ese borrador del constructor.');
  const shell = await readPageLayoutShell(env.ASSETS, url);
  return pageLayoutPreview(checkedLayout(draft.pageLayout), String(draft.title), env.RESERVAS_PUBLIC_ORIGIN, undefined, { kind: entry.kind, shell });
}

export async function readLegacyBuilderMedia(path: string, env: Env) {
  const id = path.slice(layoutMediaPath.length);
  if (!mediaId.test(id)) throw new CmsError(404, 'No encontramos esa imagen.');
  const uploaded = await env.PAYLOAD_R2?.get('shared-constructor/' + id);
  if (!uploaded) throw new CmsError(404, 'No encontramos esa imagen.');
  return new Response(uploaded.body, { headers: { ...privateHeaders, 'X-Content-Type-Options': 'nosniff',
    'Content-Type': mediaTypes[id.split('.').at(-1) as keyof typeof mediaTypes] } });
}
