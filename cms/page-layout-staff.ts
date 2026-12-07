import { CmsError, parseKind, parseSlug, type Content } from './content.ts';
import { listMedia } from './media-library.ts';
import { pageLayoutFromDraft } from './page-layout-from-draft.ts';
import { layoutCatalog, normalizeLayout, type LayoutNode, type PageLayout } from './page-layout.ts';
import { layoutAppearances, layoutRecipes, referenceLayout } from './page-layout-references.ts';
import { verifyLayoutStaff } from './page-layout-staff-proof.ts';
import { layoutPreviewPath, layoutStaffApi, sharedEditorPilot } from './payload-shared-paths.ts';
import { json, loadEntry, loadEntryBySlug, ready, saveAdminAction, type Db, type Entry, type Env } from './store.ts';
import { editorForIdentity } from './website-access.ts';

const installation = 'pueblo-magico';
const actions = new Set(['access','documentation','list','open','media','compose','amend','save','create','preview']);
const invalid = (message: string) => new CmsError(400, message, 'invalid_layout');
const stale = () => new CmsError(409, 'El borrador cambió. Prepará la edición sobre su versión actual.', 'version_conflict');
const missing = () => new CmsError(404, 'No encontré ese borrador.', 'layout_not_found');
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const searchable = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const respond = (data: object, status = 200) => json({ version: 1, installation, ...data }, status);

function checkedLayout(value: unknown): PageLayout {
  try { return normalizeLayout(value, layoutAppearances.length); }
  catch (error) { throw invalid((error as Error).message); }
}

function locate(nodes: LayoutNode[], id: unknown): { node: LayoutNode; nodes: LayoutNode[]; index: number } | undefined {
  for (const [index, node] of nodes.entries()) {
    if (node.id === id) return { node, nodes, index };
    const match = node.children && locate(node.children, id);
    if (match) return match;
  }
}

function container(layout: PageLayout, id: unknown) {
  if (id === null || id === undefined) return layout.sections;
  const found = locate(layout.sections, id);
  if (!found || !('container' in layoutCatalog[found.node.type])) throw invalid('Elegí una sección o un componente que admita contenido.');
  return found.node.children ??= [];
}

function insert(nodes: LayoutNode[], node: LayoutNode, index: unknown) {
  if (index === undefined) nodes.push(node);
  else if (typeof index === 'number' && Number.isSafeInteger(index) && index >= 0 && index <= nodes.length) nodes.splice(index, 0, node);
  else throw invalid('Revisá la posición del componente.');
}

function newBlock(value: unknown, level = 0): LayoutNode {
  if (!record(value) || level > 18 || 'appearance' in value || !Object.hasOwn(layoutCatalog, String(value.type))
    || 'internal' in layoutCatalog[value.type as keyof typeof layoutCatalog] || (value.children !== undefined && !Array.isArray(value.children))) {
    throw invalid('Elegí componentes del catálogo para la nueva sección.');
  }
  return { id: value.id ?? crypto.randomUUID(), type: value.type, props: value.props ?? {},
    ...(Array.isArray(value.children) ? { children: value.children.map(child => newBlock(child, level + 1)) } : {}) } as LayoutNode;
}

export function applyLayoutOperations(original: PageLayout, operations: unknown) {
  if (!Array.isArray(operations) || operations.length < 1 || operations.length > 30) throw invalid('Prepará entre 1 y 30 cambios por vez.');
  let layout = checkedLayout(original);
  for (const change of operations) {
    if (!record(change)) throw invalid('Revisá los cambios del borrador.');
    if (change.op === 'add') {
      const target = container(layout, change.parent);
      insert(target, newBlock(change.block), change.index);
    } else {
      const source = locate(layout.sections, change.id);
      if (!source) throw invalid('Ese componente no está en el borrador actual.');
      const { node, index, nodes } = source;
      if (change.op === 'set' && typeof change.property === 'string' && Object.hasOwn(layoutCatalog[node.type].fields, change.property)) {
        node.props[change.property] = change.value as LayoutNode['props'][string];
      } else if (change.op === 'remove') nodes.splice(index, 1);
      else if (change.op === 'move') {
        if (node.id === change.parent || locate(node.children ?? [], change.parent)) throw invalid('Un componente no puede moverse dentro de sí mismo.');
        const target = container(layout, change.parent);
        nodes.splice(index, 1);
        insert(target, node, change.index);
      } else throw invalid('La operación o la propiedad no existe en el catálogo.');
    }
    layout = checkedLayout(layout);
  }
  return layout;
}

async function findEntry(db: Db, input: Record<string, unknown>) {
  const entry = input.id !== undefined ? await loadEntry(db, input.id) : await loadEntryBySlug(db, parseKind(input.kind), parseSlug(input.slug));
  if (!entry) throw missing();
  return entry;
}

function describe(entry: Entry) {
  const draft = JSON.parse(entry.draft) as Content;
  return { id: entry.id, kind: entry.kind, slug: entry.slug, title: draft.title, revision: entry.version,
    hasLayout: !!draft.pageLayout, isPublished: entry.published !== null };
}

function layoutFor(entry: Entry) {
  const draft = JSON.parse(entry.draft) as Content;
  return checkedLayout(draft.pageLayout ?? pageLayoutFromDraft(draft));
}

// Legacy components get stable draft-local identifiers for read/prepare across requests.
function stableLegacyLayout(entry: Entry) {
  const layout = layoutFor(entry);
  if (describe(entry).hasLayout) return layout;
  let index = 0;
  function visit(nodes: LayoutNode[]) {
    for (const node of nodes) { node.id = 'layout-' + (++index); visit(node.children ?? []); }
  }
  visit(layout.sections);
  return layout;
}

function summarizeChanges(before: PageLayout, after: PageLayout, operations: unknown) {
  return (operations as Record<string, unknown>[]).slice(0, 6).map(change => {
    if (change.op === 'add') {
      const type = (change.block as Record<string, unknown>).type as keyof typeof layoutCatalog;
      return { label: 'Agregar ' + layoutCatalog[type].label };
    }
    const previous = locate(before.sections, change.id)?.node;
    const next = locate(after.sections, change.id)?.node;
    const definition = previous ? layoutCatalog[previous.type] : next ? layoutCatalog[next.type] : undefined;
    if (change.op === 'set' && typeof change.property === 'string' && definition) {
      const field = (definition.fields as Record<string, { label: string }>)[change.property];
      return { label: `${definition.label} · ${field.label}`, after: String(next?.props[change.property] ?? '').slice(0, 180) };
    }
    return { label: (change.op === 'move' ? 'Mover ' : 'Quitar ') + (definition?.label ?? 'componente') };
  });
}

export async function staffLayoutAction(request: Request, env: Env) {
  const url = new URL(request.url);
  const action = url.pathname.slice(layoutStaffApi.length);
  if (url.origin !== sharedEditorPilot || url.search || env.PAYLOAD_ORIGIN !== sharedEditorPilot || env.CMS_AUTH_ORIGIN !== sharedEditorPilot
    || env.CMS_PAYLOAD_DEV_ENABLED !== 'true' || env.CMS_PAYLOAD_SHARED_EDITOR_ENABLED !== 'true' || env.CMS_PAYLOAD_BUILDER_ENABLED !== 'true'
    || env.PAYLOAD_STAFF_API_ENABLED !== 'true' || !actions.has(action)) return json({ error: 'layout_unavailable' }, 404);
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
  try {
    const { input, identity } = await verifyLayoutStaff(request, env, action);
    const db = ready(env);
    const actor = await editorForIdentity(db, identity);
    if (action === 'access') return respond({ canEditDraft: true });
    if (action === 'documentation') return respond({ components: layoutCatalog, recipes: layoutRecipes.map(({ key, kind, title, path }) => ({ id: key, kind, title, path })) });
    if (action === 'open' && input.recipe !== undefined) {
      const recipe = layoutRecipes.find(item => item.key === input.recipe);
      if (!recipe) throw missing();
      return respond({ template: { kind: recipe.kind, title: recipe.title, layout: referenceLayout(recipe.key) } });
    }
    if (action === 'media') return respond(await listMedia(env, { query: input.query, offset: input.offset, limit: 12 }, request.url));
    if (action === 'list') {
      const query = input.query ?? '';
      if (typeof query !== 'string' || query.length > 160) throw invalid('Revisá el nombre que querés buscar.');
      const kind = input.kind === undefined ? undefined : parseKind(input.kind);
      const { results } = await db.prepare(`SELECT id,kind,slug,version AS revision, json_extract(draft,'$.title') AS title,
        (json_type(draft,'$.pageLayout') IS NOT NULL) AS hasLayout, (published IS NOT NULL) AS isPublished FROM cms_entries
        ORDER BY updated_at DESC,id LIMIT 500`).all<{kind: string; slug: string; title: string}>();
      const terms = searchable(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      const matches = results.filter(item => (!kind || kind === item.kind)
        && terms.every(term => searchable(item.slug + ' ' + item.title).includes(term)));
      return respond({ entries: matches.slice(0, 30), total: matches.length });
    }
    if (action === 'compose' || action === 'create') {
      const recipe = input.recipe === undefined ? undefined : layoutRecipes.find(item => item.key === input.recipe);
      if (input.recipe !== undefined && !recipe) throw invalid('Elegí una plantilla del catálogo.');
      const slug = parseSlug(input.slug);
      const kind = recipe?.kind ?? parseKind(input.kind);
      const title = typeof input.title === 'string' ? input.title.trim() : '';
      if (!title || title.length > 110) throw invalid('Ingresá un título de hasta 110 caracteres.');
      if (action === 'compose') {
        if (await loadEntryBySlug(db, kind, slug)) throw new CmsError(409, 'Ese identificador ya está en uso.');
        const initial = recipe ? referenceLayout(recipe.key)! : { version: 1 as const, theme: 'magico' as const, sections: [] };
        return respond({ candidate: { kind, slug, title, layout: input.operations === undefined ? initial : applyLayoutOperations(initial, input.operations) } });
      }
      const draft = { title, ...(kind === 'event' ? { pageType: 'landing', showInAgenda: false } : {}), pageLayout: checkedLayout(input.layout) };
      const saved = await saveAdminAction('create', env, db, actor, { kind, slug, draft }, request.url, true);
      return respond({ entry: await saved.json() }, 201);
    }
    const entry = await findEntry(db, input);
    const details = describe(entry);
    if (action === 'open') return respond({ entry: { ...details, layout: stableLegacyLayout(entry) } });
    if (input.revision !== entry.version) throw stale();
    if (action === 'preview') {
      if (!details.hasLayout) throw invalid('Guardá el diseño en el constructor antes de abrir su vista previa.');
      return respond({ entry: details, preview: { provider: 'payload-layout', url: sharedEditorPilot + layoutPreviewPath + entry.id + '?revision=' + entry.version } });
    }
    if (action === 'amend') {
      const before = stableLegacyLayout(entry);
      const layout = applyLayoutOperations(before, input.operations);
      return respond({ entry: details, candidate: { layout }, changes: summarizeChanges(before, layout, input.operations) });
    }
    const draft = { ...JSON.parse(entry.draft), pageLayout: checkedLayout(input.layout) };
    const saved = await saveAdminAction('save', env, db, actor, { id: entry.id, version: entry.version, draft }, request.url, true);
    return respond({ entry: await saved.json() });
  } catch (error) {
    if (error instanceof CmsError) return json({ error: error.code ?? 'layout_request_failed', message: error.message }, error.status);
    return json({ error: 'layout_unavailable' }, 503);
  }
}
