import type { Payload } from 'payload';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { CmsError } from '../../cms/content.ts';
import { listMedia } from '../../cms/media-library.ts';
import { imageFormat, mediaTypes, readLegacyBuilderMedia } from '../../cms/page-layout-editor.ts';
import { pageLayoutFromDraft } from '../../cms/page-layout-from-draft.ts';
import { renderPayloadLayout } from './layout-preview.ts';
import { applyLayoutOperations, checkedLayout, summarizeChanges } from '../../cms/page-layout-operations.ts';
import { layoutRecipes, referenceLayout } from '../../cms/page-layout-references.ts';
import { layoutCatalog } from '../../cms/page-layout.ts';
import { layoutMediaPath } from '../../cms/payload-shared-paths.ts';
import type { Env } from '../../cms/store.ts';
import { appendBuilderDraft, builderDraft, collectionsByKind, revisionOf, targetForId, type BuilderEditor, type Kind } from './builder-drafts.ts';
import { canPublish } from './access.ts';
import { agendaAmend, agendaDetails } from './builder-agenda.ts';
import { builderPublication } from './builder-publication.ts';
import { legacyEventReference, legacyEventReferenceCatalog, legacyReferenceLayout } from './builder-legacy-references.ts';
import { eventContent, proposalContent, rehearsalSlug } from './content.ts';
import { huellaPilotSlug, normalizeHuellaLayout, editHuellaLayout, huellaBlocks, huellaImages } from './huella.ts';
import { renderHuellaPreview } from './huella-preview.ts';
import { payloadPath } from './paths.ts';
import { installation, persistence, pilotOrigin, privateHeaders, rehearsalPrefix } from './runtime.ts';
import { openStaffDraft, publishedRevision, requireStaffEditor, saveStaffDraft } from './staff-drafts.ts';
import { denied, invalid, isRecord, missing, positive, StaffEditorialError, stale } from './staff-proof.ts';
import type { Experience } from './payload-types.ts';

type Actor = { actor: string; issuer: string; subject: string; conversation: string };
const actions = new Set(['access', 'documentation', 'list', 'open', 'media', 'compose', 'amend', 'save', 'create', 'preview', 'publish', 'publication', 'amend_agenda', 'save_agenda', 'amend_page', 'save_page']);
const operationId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const searchable = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const respond = (data: object, status = 200) => Response.json({ version: 1, installation, ...data }, { status, headers: privateHeaders });
const recipeNames = { 'raiz-sonora': 'Festival · Raíz Sonora', 'huella-sonora': 'Retiro · Huella Sonora', 'retiro-estandar': 'Presupuesto · Retiro Estándar' };
const recipes = layoutRecipes.map(({ key, kind, title, path }) => ({ id: key, kind, title: recipeNames[key as keyof typeof recipeNames] ?? title, path }));
const emptyLayout = { version: 1 as const, theme: 'magico' as const, sections: [] };
const kind = (value: unknown): Kind => value === 'event' || value === 'proposal' ? value : (() => { throw invalid(); })();

export function builderContext() {
  const env = getCloudflareContext().env as unknown as Env & { PAYLOAD_STAFF_REQUEST_URL?: string };
  if (env.CMS_PAYLOAD_BUILDER_ENABLED !== 'true' || env.PAYLOAD_ORIGIN !== pilotOrigin || !env.PAYLOAD_STAFF_REQUEST_URL) throw missing();
  const url = new URL(env.PAYLOAD_STAFF_REQUEST_URL);
  if (url.origin !== pilotOrigin) throw missing();
  return { env, url };
}

export function builderError(error: unknown) {
  if (error instanceof CmsError) return Response.json({ error: error.code ?? 'invalid_layout', message: error.message },
    { status: error.status, headers: privateHeaders });
  const status = error instanceof StaffEditorialError ? error.status : 503;
  const message = status === 409 ? 'El borrador cambió. Volvé a abrirlo para editar su última versión.'
    : status === 404 ? 'No encontramos esa página en Payload.' : status === 403 ? 'Tu cuenta necesita permiso de edición en Payload.'
      : status === 400 ? 'Revisá los datos de la página.' : 'El constructor no está disponible en este momento.';
  return Response.json({ error: error instanceof StaffEditorialError ? error.code : 'builder_unavailable', message },
    { status, headers: privateHeaders });
}

export async function browserEditor(payload: Payload, request: Request) {
  const { user } = await payload.auth({ headers: request.headers });
  if (!user || user.collection !== 'users') throw denied();
  return requireStaffEditor(payload, { issuer: user.oidcIssuer, subject: user.oidcSubject });
}

const hash = async (value: unknown) =>
  Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)))).toString('hex');
function describe(current: Awaited<ReturnType<typeof builderDraft>>) {
  const { row, doc, kind: pageKind } = current;
  const fixed = pageKind === 'event' && doc.slug === huellaPilotSlug;
  return { id: `${pageKind}-${row.parent_id}`, kind: pageKind, slug: doc.slug, title: doc.title, revision: revisionOf(row),
    hasLayout: fixed || doc.pageLayout != null, isPublished: row.published_at !== null, ...(fixed ? { template: 'huella-sonora' } : {}),
    publishedUrl: row.published_at === null ? null : payloadPath('/' + (pageKind === 'event' ? 'eventos' : 'presupuestos') + '/' + doc.slug),
    editorUrl: payloadPath(`/admin/collections/${collectionsByKind[pageKind]}/${row.parent_id}`),
    previewUrl: payloadPath(`/vista-previa/${collectionsByKind[pageKind]}/${row.parent_id}?revision=${revisionOf(row)}`) };
}

function getLayout(current: Awaited<ReturnType<typeof builderDraft>>) {
  if (current.doc.slug === huellaPilotSlug && current.kind === 'event') return normalizeHuellaLayout((current.doc as Experience).layoutSections);
  if (current.doc.pageLayout != null) return checkedLayout(current.doc.pageLayout);
  const layout = pageLayoutFromDraft(current.kind === 'event' ? eventContent({ ...current.doc }) : proposalContent({ ...current.doc }));
  let index = 0;
  function visit(nodes: typeof layout.sections) {
    for (const node of nodes) { node.id = 'layout-' + (++index); visit(node.children ?? []); }
  }
  visit(layout.sections);
  return checkedLayout(layout);
}

function nativeSlug(value: unknown) {
  if (typeof value !== 'string') throw invalid();
  const slug = value.startsWith(rehearsalPrefix) ? value : rehearsalPrefix + value;
  if (!rehearsalSlug(slug) || slug === huellaPilotSlug) throw invalid();
  return slug;
}

async function media(payload: Payload, user: BuilderEditor, env: Env, input: Record<string, unknown>) {
  const query = input.query ?? '';
  const offset = input.offset ?? 0;
  const limit = input.limit ?? 24;
  if (typeof query !== 'string' || query.length > 160 || typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0
    || typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1 || limit > 40) throw invalid();
  const uploads = await payload.find({ collection: 'media', user, overrideAccess: false, depth: 0, limit: 500, sort: '-createdAt',
    ...(query ? { where: { or: [{ alt: { like: query } }, { filename: { like: query } }] } } : {}) });
  const images = uploads.docs.flatMap(doc => doc.filename ? [{
    src: payloadPath('/api/media/file/' + encodeURIComponent(doc.filename)), name: doc.alt || doc.filename, folder: 'Payload',
  }] : []);
  const builtIn = await listMedia(env, { query, offset: Math.max(0, offset - images.length), limit }, pilotOrigin);
  const page = [...images.slice(offset, offset + limit), ...builtIn.images].slice(0, limit);
  const total = images.length + builtIn.total;
  return respond({ images: page, total, nextOffset: offset + page.length < total ? offset + page.length : null });
}

export async function uploadBuilderImage(payload: Payload, user: BuilderEditor, request: Request) {
  if (!request.body) throw invalid();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > 8_000_000) {
      await reader.cancel();
      throw new CmsError(413, 'Elegí una imagen de menos de 8 MB.');
    }
    chunks.push(part.value);
  }
  const data = Buffer.concat(chunks);
  const format = imageFormat(data);
  if (!format) throw new CmsError(415, 'Elegí una imagen AVIF, GIF, JPEG, PNG o WebP.');
  const alt = (request.headers.get('X-Image-Description') || '').trim().slice(0, 180) || 'Imagen del constructor';
  const doc = await payload.create({ collection: 'media', user, overrideAccess: false, data: { alt },
    file: { data, name: crypto.randomUUID() + '.' + format, mimetype: mediaTypes[format], size } });
  return respond({ src: payloadPath('/api/media/file/' + encodeURIComponent(doc.filename!)) }, 201);
}

export async function builderAction(payload: Payload, user: BuilderEditor, env: Env, actor: Actor, action: string,
  input: Record<string, unknown>, browser = false) {
  if (!actions.has(action)) throw missing();
  if (action === 'access') return respond({ canEditDraft: true });
  if (action === 'documentation') {
    const legacy = await legacyEventReferenceCatalog(env, actor).catch(() => []);
    return respond({ components: layoutCatalog, recipes: [...recipes, ...legacy],
      referenceDrafts: 'Para crear un borrador a partir de un evento existente, buscá su nombre en recipes y pasá su id como recipe al crear. Usá un título e identificador nuevos. Las fechas, tarifas y enlaces que figuran en el diseño son de la página original y necesitan revisión. El borrador nuevo queda fuera de la agenda.',
      huella: { fields: huellaBlocks, images: huellaImages.map(photo => photo.src), operations: ['set', 'move'] } });
  }
  if (action === 'media') return media(payload, user, env, input);
  const { D1 } = await persistence();
  if (action === 'publish' || action === 'publication') {
    if (browser || typeof input.id !== 'string') throw missing();
    const target = targetForId(input.id);
    if (!target?.id) throw missing();
    const publication = await builderPublication(payload, D1, user, actor, action, { kind: target.kind, id: target.id }, input, input.id);
    return respond({ publication });
  }
  const owner = await hash([actor.issuer, actor.subject, actor.actor, actor.conversation]);
  if (action === 'list') {
    const query = input.query ?? '';
    if (typeof query !== 'string' || query.length > 160) throw invalid();
    const terms = searchable(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const kinds: Kind[] = input.kind === undefined ? ['event', 'proposal'] : [kind(input.kind)];
    const candidates = (await Promise.all(kinds.map(async pageKind =>
      (await payload.find({ collection: collectionsByKind[pageKind], user, overrideAccess: false, draft: true,
        limit: 500, depth: 0, sort: '-updatedAt' })).docs.map(doc => ({ ...doc, kind: pageKind }))))).flat();
    const matches = candidates.filter(doc => rehearsalSlug(doc.slug) && terms.every(term => searchable(doc.slug + ' ' + doc.title).includes(term)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const entries = matches.slice(0, browser ? 500 : 30).map(doc => ({
      id: doc.kind + '-' + doc.id, kind: doc.kind, slug: doc.slug, title: doc.title,
      hasLayout: doc.pageLayout != null || doc.kind === 'event' && doc.slug === huellaPilotSlug,
    }));
    return respond({ entries, total: matches.length });
  }
  const staticRecipe = input.recipe ? layoutRecipes.find(item => item.key === input.recipe) : undefined;
  const legacy = !staticRecipe && typeof input.recipe === 'string'
    ? await legacyEventReference(env, actor, input.recipe) : undefined;
  const recipe = staticRecipe ?? legacy?.catalog;
  if (input.recipe && !recipe) throw invalid();
  const reference = () => legacy ? legacyReferenceLayout(legacy) : staticRecipe ? referenceLayout(staticRecipe.key)! : emptyLayout;
  if (action === 'open' && recipe) return respond({ template: { kind: recipe.kind, title: recipe.title, layout: reference() } });
  if (action === 'compose' || action === 'create') {
    const pageKind = recipe?.kind ?? kind(input.kind);
    const slug = nativeSlug(input.slug);
    const title = typeof input.title === 'string' ? input.title.trim() : recipe?.title ?? '';
    if (!title || title.length > 110) throw invalid();
    const initial = reference();
    const layout = action === 'compose' && input.operations !== undefined ? applyLayoutOperations(initial, input.operations)
      : action === 'create' && !browser ? checkedLayout(input.layout) : initial;
    const operation = action === 'create' && !browser ? staffOperation(input, owner, await hash([action, pageKind, slug, title, layout])) : null;
    const target = { kind: pageKind, slug };
    const existing = await builderDraft(payload, D1, user, target).catch(error => {
      if (error instanceof StaffEditorialError && error.status === 404) return null;
      throw error;
    });
    if (existing) {
      if (operation && operation === existing.row.operation) return respond({ entry: details(existing, owner) });
      throw stale();
    }
    if (action === 'compose') return respond({ candidate: { kind: pageKind, slug, title, layout } });
    const data = { slug, title, pageLayout: layout as unknown as NonNullable<Experience['pageLayout']>, builderOperation: operation, _status: 'draft' as const };
    try {
      if (pageKind === 'event') await payload.create({ collection: 'experiences', draft: true, depth: 0, overrideAccess: false, user,
        context: { nativeBuilderCreate: true }, data: { ...data, category: 'landing', showInAgenda: false } });
      else await payload.create({ collection: 'proposals', draft: true, depth: 0, overrideAccess: false, user,
        context: { nativeBuilderCreate: true }, data });
    } catch (error) {
      const current = await builderDraft(payload, D1, user, target).catch(() => null);
      if (!current) throw error;
      if (!operation || operation !== current.row.operation) throw stale();
    }
    return respond({ entry: details(await builderDraft(payload, D1, user, target), owner) }, 201);
  }

  const target = typeof input.id === 'string' ? targetForId(input.id)
    : { kind: kind(input.kind), slug: typeof input.slug === 'string' && rehearsalSlug(input.slug) ? input.slug : nativeSlug(input.slug) };
  if (!target) throw missing();
  const current = await builderDraft(payload, D1, user, target);
  const entry = { ...details(current, owner), canPublish: canPublish(user) };
  const fixed = entry.template === 'huella-sonora';
  const openHuella = () => openStaffDraft(payload, D1, user, { id: String(current.row.parent_id), slug: current.doc.slug });
  if (action === 'open') return respond({ entry: fixed ? { ...entry, lastOperationId: (await openHuella()).row.operation_id } : entry });
  if (!positive(input.revision)) throw invalid();
  const combined = action === 'amend_page' || action === 'save_page';
  if (combined || action === 'amend_agenda' || action === 'save_agenda') {
    if (browser || current.kind !== 'event' || (combined && fixed)) throw missing();
    const writing = action === 'save_agenda' || action === 'save_page';
    const layout = action === 'save_page' ? checkedLayout(input.layout) : undefined;
    const operation = writing
      ? staffOperation(input, owner, await hash([action, entry.id, input.revision, input.changes, ...(layout ? [layout] : [])])) : null;
    if (operation && operation === current.row.operation) return respond({ entry });
    if (entry.revision !== input.revision) throw stale();
    const result = agendaAmend(current.doc as Experience, input.changes);
    if (!writing) {
      if (!combined || !result.patch) return respond({ entry, ...result });
      const before = checkedLayout(entry.layout);
      const layout = applyLayoutOperations(before, input.operations);
      return respond({ entry, candidate: { layout, agenda: result.patch }, changes: summarizeChanges(before, layout, input.operations) });
    }
    if (!operation || !result.patch || !Object.keys(result.patch).length) throw invalid();
    await appendBuilderDraft(D1, user, current, layout, operation, result.patch);
    const saved = await builderDraft(payload, D1, user, target);
    if (saved.row.operation !== operation) throw stale();
    return respond({ entry: { ...details(saved, owner), canPublish: canPublish(user) } });
  }
  if (action === 'save') {
    if (fixed) {
      const layout = normalizeHuellaLayout(input.layout);
      const op = browser ? crypto.randomUUID() : input.operationId;
      if (typeof op !== 'string' || !operationId.test(op)) throw invalid();
      const result = await saveStaffDraft(payload, D1, user, { ...actor, requestHash: await hash([input.id, input.revision, layout]),
        action: 'save', id: String(current.row.parent_id), slug: current.doc.slug, expectedRevision: input.revision,
        expectedPublishedRevision: publishedRevision((await openHuella()).row), operationId: op, patch: { field: 'layoutSections', value: layout } });
      return respond({ entry: { ...details(await builderDraft(payload, D1, user, target), owner), canPublish: canPublish(user), lastOperationId: result.lastOperationId } });
    }
    const layout = checkedLayout(input.layout);
    const operation = browser ? JSON.stringify([owner, crypto.randomUUID()]) :
      staffOperation(input, owner, await hash([action, entry.id, input.revision, layout]));
    if (operation === current.row.operation) return respond({ entry });
    if (entry.revision !== input.revision) throw stale();
    await appendBuilderDraft(D1, user, current, layout, operation);
    const saved = await builderDraft(payload, D1, user, target);
    if (saved.row.operation !== operation) throw stale();
    return respond({ entry: { ...details(saved, owner), canPublish: canPublish(user) } });
  }
  if (entry.revision !== input.revision) throw stale();
  if (action === 'preview') return respond({ preview: { provider: 'payload-native-layout', url: pilotOrigin + entry.previewUrl } });
  if (action === 'amend') {
    if (fixed) {
      try { const { layout, changes } = editHuellaLayout(entry.layout, input.operations); return respond({ entry, candidate: { layout }, changes }); }
      catch { throw invalid(); }
    }
    const before = checkedLayout(entry.layout);
    const layout = applyLayoutOperations(before, input.operations);
    return respond({ entry, candidate: { layout }, changes: summarizeChanges(before, layout, input.operations) });
  }
  throw missing();
}

function staffOperation(input: Record<string, unknown>, owner: string, content: string) {
  if (typeof input.operationId !== 'string' || !operationId.test(input.operationId)) throw invalid();
  return JSON.stringify([owner, input.operationId, content]);
}

function details(current: Awaited<ReturnType<typeof builderDraft>>, owner: string) {
  const receipt: unknown = current.row.operation ? JSON.parse(current.row.operation) : null;
  return { ...describe(current), layout: getLayout(current),
    ...(current.kind === 'event' ? { agenda: agendaDetails(current.doc as Experience) } : {}),
    lastOperationId: Array.isArray(receipt) && receipt[0] === owner ? String(receipt[1]) : null };
}

export async function renderBuilderDraft(current: Awaited<ReturnType<typeof builderDraft>>, reservasOrigin?: string) {
  const entry = describe(current);
  if (entry.template === 'huella-sonora') return renderHuellaPreview((current.doc as Experience).layoutSections);
  return renderPayloadLayout(checkedLayout(entry.hasLayout ? current.doc.pageLayout : getLayout(current)), entry.title, entry.kind, reservasOrigin);
}

export function legacyImage(requestPath: string, env: Env) {
  return readLegacyBuilderMedia(requestPath, env);
}
