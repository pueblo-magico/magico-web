import { CmsError, parseKind, type Content } from './content.ts';
import { layoutCatalog, normalizeLayout } from './page-layout.ts';
import { pageLayoutFromDraft } from './page-layout-from-draft.ts';
import { layoutAppearances, layoutRecipes, referenceLayout } from './page-layout-references.ts';
import { layoutHeaders, pageLayoutPreview } from './page-layout-html.ts';
import { layoutEditorPath, layoutMediaPath, layoutPreviewPath, sharedEditorApi, sharedEditorPath } from './payload-shared-paths.ts';
import { adminAction, body, json, loadEntry, privateHeaders, saveAdminAction, type Actor, type Db, type Env } from './store.ts';

const uploadMax = 8_000_000;
const mediaKey = (id: string) => 'shared-constructor/' + id;
const mediaId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:avif|gif|jpeg|png|webp)$/;
const mediaTypes = { avif: 'image/avif', gif: 'image/gif', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;

function imageFormat(bytes: Uint8Array): keyof typeof mediaTypes | undefined {
  const prefix = Array.from(bytes.subarray(0, 12));
  const start = String.fromCharCode(...prefix);
  if (prefix[0] === 255 && prefix[1] === 216 && prefix[2] === 255) return 'jpeg';
  if (prefix[0] === 137 && start.slice(1, 8) === 'PNG\r\n\x1a\n') return 'png';
  if (start.startsWith('GIF87a') || start.startsWith('GIF89a')) return 'gif';
  if (start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP') return 'webp';
  if (start.slice(4, 12) === 'ftypavif' || start.slice(4, 12) === 'ftypavis') return 'avif';
}

async function uploadImage(request: Request, env: Env) {
  if (!env.PAYLOAD_R2) throw new CmsError(503, 'No está disponible el almacenamiento de imágenes.');
  const reader = request.body?.getReader();
  if (!reader) throw new CmsError(400, 'Elegí una imagen.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > uploadMax) { await reader.cancel(); throw new CmsError(413, 'Elegí una imagen de menos de 8 MB.'); }
    chunks.push(part.value);
  }
  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.length; }
  const format = imageFormat(data);
  if (!format) throw new CmsError(415, 'Elegí una imagen AVIF, GIF, JPEG, PNG o WebP.');
  const id = crypto.randomUUID() + '.' + format;
  await env.PAYLOAD_R2.put(mediaKey(id), data, { httpMetadata: { contentType: mediaTypes[format] } });
  return json({ src: layoutMediaPath + id }, 201);
}

const defaults = { version: 1 as const, theme: 'magico' as const, sections: [] };
const names = { 'raiz-sonora': 'Festival · Raíz Sonora', 'huella-sonora': 'Retiro · Huella Sonora', 'retiro-estandar': 'Presupuesto · Retiro Estándar' };

function checkedLayout(value: unknown) {
  try { return normalizeLayout(value, layoutAppearances.length); }
  catch (error) { throw new CmsError(400, (error as Error).message, 'invalid_layout'); }
}

export function layoutEditorShell() {
  const title = 'Constructor de páginas';
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex,nofollow"><title>${title} · Pueblo Mágico</title>
    <link rel="stylesheet" href="/cms-layout.v1.css"><script type="module" src="/cms-layout-editor.v1.js"></script></head>
    <body class="pm-layout-admin" data-api="${sharedEditorApi}" data-preview="${layoutPreviewPath}">
    <header class="pm-builder-toolbar"><div><a href="/payload-dev/admin">Payload</a><a href="${sharedEditorPath}">Contenido compartido</a></div>
      <h1>${title}</h1><div id="layout-toolbar"></div></header>
    <p id="layout-status" role="status" aria-live="polite"></p>
    <main class="pm-builder-workspace" id="layout-editor" aria-label="Editor de diseño"><p>Cargando páginas…</p></main>
    <dialog id="layout-dialog" class="pm-builder-dialog"></dialog></body></html>`, { headers: layoutHeaders });
}

export async function pageLayoutAction(request: Request, env: Env, db: Db, actor: Actor, action: string) {
  const path = new URL(request.url).pathname;
  if (path === layoutEditorPath) return layoutEditorShell();
  if (path.startsWith(layoutMediaPath)) {
    const id = path.slice(layoutMediaPath.length);
    if (!mediaId.test(id)) throw new CmsError(404, 'No encontramos esa imagen.');
    const uploaded = await env.PAYLOAD_R2?.get(mediaKey(id));
    if (!uploaded) throw new CmsError(404, 'No encontramos esa imagen.');
    return new Response(uploaded.body, { headers: { ...privateHeaders, 'Content-Type': mediaTypes[id.split('.').at(-1) as keyof typeof mediaTypes] } });
  }
  if (path.startsWith(layoutPreviewPath)) {
    const entry = await loadEntry(db, path.slice(layoutPreviewPath.length));
    const revision = new URL(request.url).searchParams.get('revision');
    if (revision !== null && revision !== String(entry?.version)) throw new CmsError(409, 'El borrador cambió. Pedí una vista previa nueva.');
    const draft = entry && JSON.parse(entry.draft);
    if (!draft?.pageLayout) throw new CmsError(404, 'No encontramos ese borrador del constructor.');
    return pageLayoutPreview(checkedLayout(draft.pageLayout), String(draft.title), env.RESERVAS_PUBLIC_ORIGIN);
  }
  if (action === 'layout-upload') return uploadImage(request, env);
  const input = await body(request);
  if (action === 'layout-schema') return json({ version: 1, components: layoutCatalog,
    recipes: layoutRecipes.map(recipe => ({ id: recipe.key, kind: recipe.kind, title: names[recipe.key as keyof typeof names], path: recipe.path })) });
  if (action === 'layout-create') {
    const recipe = layoutRecipes.find(item => item.key === input.recipe);
    if (input.recipe && !recipe) throw new CmsError(400, 'Elegí una plantilla del constructor.');
    const kind = recipe?.kind ?? parseKind(input.kind);
    const title = typeof input.title === 'string' && input.title.trim() ? input.title : recipe?.title;
    if (!title) throw new CmsError(400, 'Ingresá un título para la página.');
    return saveAdminAction('create', env, db, actor, {
      kind, slug: input.slug, draft: { title, showInAgenda: false, ...(kind === 'event' ? { pageType: 'landing' } : {}),
        pageLayout: recipe ? referenceLayout(recipe.key) : defaults },
    }, request.url, true);
  }
  if (action === 'layout-open') {
    const details = await adminAction('open', env, db, actor, input, request.url).then(response => response.json()) as { draft: Content };
    return json({ ...details, initialLayout: details.draft.pageLayout ? undefined : pageLayoutFromDraft(details.draft) });
  }
  if (action === 'layout-save') {
    const entry = await loadEntry(db, input.id);
    if (!entry) throw new CmsError(404, 'No encontramos esa página.');
    // The canonical save performs a second version check in the D1 UPDATE.
    const draft = { ...JSON.parse(entry.draft), pageLayout: checkedLayout(input.layout) };
    return saveAdminAction('save', env, db, actor, { id: entry.id, version: input.version, draft }, request.url, true);
  }
  throw new CmsError(404, 'No encontramos esa acción.');
}
