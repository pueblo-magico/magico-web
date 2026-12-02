import { CmsError, normalize, parseKind, parseSlug, type Kind } from './content.ts';
import { COMPONENT_TYPES, COMPOSITION_LAYOUTS, SECTION_TYPES } from './event-layout.ts';
import { eventLayoutContract } from './event-layout-schema.ts';
import { eventDraftSchema } from './builder-draft-schema.ts';
import { PROPOSAL_PRESETS, type ProposalPreset } from './proposal-layout.ts';
import { proposalContract } from './proposal-schema.ts';
import { festivalBuilderSource } from './builder-sources.ts';
import { retreatDefaultDraft, retreatPremiumDraft } from './retreat-template.ts';

const eventTemplates = {
  'event-blank': { label: 'Evento en blanco', description: 'Portada y secciones libres.' },
  'event-retreat': { label: 'Retiro · Landing de evento', description: 'Información, precios, equipo, lugar y preguntas frecuentes.' },
  'landing-blank': { label: 'Landing libre', description: 'Página sin fechas obligatorias ni entrada en la agenda.' },
} as const;

const templates = [
  ...Object.entries(eventTemplates).map(([id, value]) => ({ id, kind: 'event', ...value })),
  ...Object.entries(PROPOSAL_PRESETS)
    .filter(([preset]) => preset !== 'retreat' && preset !== 'corporate')
    .map(([preset, { label }]) => ({ id: 'proposal-' + preset, kind: 'proposal', label,
      ...(preset === 'retreat-default' ? { description: 'Diseño de Jorgelina Asís.', default: true, referencePath: '/presupuestos/jorgelina-asis' } : {}),
      ...(preset === 'retreat-premium' ? { description: 'Diseño de Jesús Córdoba.', referencePath: '/presupuestos/jesus-cordoba' } : {}) })),
];
const sources = [{ id: festivalBuilderSource.id, kind: 'event', label: festivalBuilderSource.label, url: festivalBuilderSource.url }];

const serviceActions = {
  'builder-schema': { input: '{kind?}', result: 'revision, templates, sources, components, schemas and this action reference' },
  'builder-compose': { input: '{kind?, template?, source?, sourceId?, slug?, draft?}', result: '{kind, slug?, draft}; normalizes and never saves' },
  'event-layout-schema': { input: '{}', result: 'Event presentation vocabulary' },
  'proposal-schema': { input: '{}', result: 'Proposal presets and draft schema' },
  'list-media': { input: '{query?, offset?, limit?}', result: 'Media library page' },
  'check-reservas-link': { input: '{bookingUrl}', result: 'Live offer from the linked environment' },
  list: { input: '{}', result: 'Entry summaries and actor label' },
  open: { input: '{id}', result: 'Saved draft, version and publication state' },
  lookup: { input: '{kind, slug}', result: 'Same as open, by slug' },
  create: { input: '{kind, slug, draft, publish?}', result: 'Created entry; use publish:false to save as draft' },
  save: { input: '{id, version, draft, slug?}', result: 'Saved draft at the next version' },
  preview: { input: '{id, version?}', result: '{markup, interactive, bookingLinks?}' },
  'preview-link': { input: '{id, version, ttlSeconds?}', result: '{link, expiresAt}; link is relative to the CMS origin and expires when the draft version changes' },
  validate: { input: '{kind, slug, draft}', result: 'Publish validation, with field errors on 400' },
  publish: { input: '{id, version, draft?, slug?}', result: 'Published entry' },
  unpublish: { input: '{id, version}', result: 'Entry with publication withdrawn' },
  'rotate-link': { input: '{id, version}', result: 'New link for a published proposal' },
  'set-proposal-access': { input: '{id, version, mode, username?, password?}', result: 'Updated access for the current proposal publication' },
  activity: { input: '{id}', result: '{items}; up to 30 audited actions' },
  'suggest-copy-slug': { input: '{kind, slug}', result: 'Available slug suggestion' },
};
export const isEditorialServiceAction = (value: unknown): value is keyof typeof serviceActions =>
  typeof value === 'string' && Object.hasOwn(serviceActions, value);

export function builderSchema(kind?: Kind) {
  return {
    revision: 1,
    templates: templates.filter(item => !kind || item.kind === kind),
    sources: sources.filter(item => !kind || item.kind === kind),
    components: { types: COMPONENT_TYPES, layouts: COMPOSITION_LAYOUTS, maxPerSection: 16 },
    schemas: {
      ...(!kind || kind === 'event' ? { event: { draftSchema: eventDraftSchema, sections: SECTION_TYPES, design: eventLayoutContract } } : {}),
      ...(!kind || kind === 'proposal' ? { proposal: { draftSchema: {
        ...proposalContract.draftSchema, title: 'Mágico Web CMS · Presupuesto', required: [],
      } } } : {}),
    },
    api: {
      path: 'POST /api/v1/cms/service/{action}',
      auth: 'HTTPS, Authorization: Bearer <server-side CMS service key>, Content-Type: application/json',
      actions: serviceActions,
      conventions: [
        'A compose call normalizes a draft without publishing or storing it. Pass the returned kind, slug and draft to create with publish:false.',
        'An event, retreat event and landing use /eventos/{slug}. A landing has pageType:landing and is excluded from the agenda.',
        'A composed presupuesto uses /presupuestos/{slug}; its access and validity rules remain in force.',
        'Use the current version for save, preview-link and publication. On 409 reopen the entry and reconcile edits.',
        'Amounts are integer minor units. Dates use YYYY-MM-DD and America/Argentina/Cordoba.',
        'Image paths are under /uploads/. Event images also accept HTTPS. Buttons accept HTTPS, site paths, and #section anchors.',
        'Only publication validation checks completeness. A draft can be incomplete.',
        'Treat preview and private publication links as credentials. Do not put them in logs or model context.',
      ],
      errors: {
        '400': 'Invalid input or draft; fields maps field paths to messages when available.',
        '401': 'Missing or invalid service key.', '403': 'Requires HTTPS and a server-side request.',
        '404': 'Unknown action, source, or entry.', '409': 'Slug conflict or stale version.',
        '405': 'Use POST.', '413': 'Request body exceeds 192,000 bytes.', '415': 'Expected application/json.',
        '422': 'Linked Reservas offer or preview image could not be prepared.', '503': 'CMS unavailable.',
      },
    },
  };
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const block = (id: string, type: string, title: string) => ({ id, type, title });

export function composePage(
  input: Record<string, unknown>,
  sourceEntry?: { kind: Kind; draft: Record<string, unknown> },
) {
  const choices = ['template', 'source', 'sourceId'].filter(key => input[key] !== undefined);
  if (choices.length > 1) throw new CmsError(400, 'Elegí solo una plantilla o página de origen.');
  if (input.draft !== undefined && !isObject(input.draft)) throw new CmsError(400, 'Ingresá un objeto para el borrador.');
  const changes = input.draft ?? {};
  let kind: Kind | undefined;
  let draft: Record<string, unknown> = {};
  if (input.source !== undefined) {
    if (input.source !== festivalBuilderSource.id && input.source !== festivalBuilderSource.url && input.source !== festivalBuilderSource.path) {
      throw new CmsError(404, 'La página no está disponible como origen en el constructor.', 'builder_source_not_found');
    }
    kind = festivalBuilderSource.kind;
    draft = festivalBuilderSource.draft;
  } else if (input.sourceId !== undefined) {
    if (!sourceEntry) throw new CmsError(404, 'No encontramos la página de origen.', 'entry_not_found');
    ({ kind, draft } = sourceEntry);
  } else if (input.template !== undefined) {
    const id = input.template;
    if (typeof id !== 'string') throw new CmsError(400, 'Elegí una plantilla del catálogo.');
    if (Object.hasOwn(eventTemplates, id)) {
      kind = 'event';
      if (id === 'landing-blank') draft = { pageType: 'landing', showInAgenda: false,
        sections: [{ ...block('contenido', 'composition', 'Contenido'), blocks: [] }] };
      if (id === 'event-retreat') draft = { sections: [
        block('experiencia', 'text', 'Sobre el retiro'), block('precios', 'pricing', 'Precios'),
        block('equipo', 'team', 'Equipo'), block('lugar', 'text', 'El lugar'), block('preguntas', 'faq', 'Preguntas frecuentes'),
      ] };
    } else {
      const preset = id.startsWith('proposal-') ? id.slice('proposal-'.length) as ProposalPreset : undefined;
      if (!preset || !Object.hasOwn(PROPOSAL_PRESETS, preset)) throw new CmsError(400, 'Elegí una plantilla del catálogo.');
      kind = 'proposal';
      if (preset === 'retreat-default' || preset === 'retreat-premium') {
        draft = { currency: 'ARS', ...(preset === 'retreat-default' ? retreatDefaultDraft : retreatPremiumDraft) };
      } else {
        draft = { currency: 'ARS', composer: { preset, status: 'preliminary', blocks: PROPOSAL_PRESETS[preset].defaultSections } };
      }
    }
  }
  if (input.kind !== undefined) {
    const requested = parseKind(input.kind);
    if (kind && kind !== requested) throw new CmsError(400, 'El tipo tiene que coincidir con la plantilla o página de origen.');
    kind = requested;
  }
  if (!kind) throw new CmsError(400, 'Elegí un tipo de página, una plantilla o un origen.');
  const merged = { ...draft, ...changes };
  if (isObject(draft.composer) && isObject(changes.composer)) merged.composer = { ...draft.composer, ...changes.composer };
  const { kind: normalizedKind, ...content } = normalize(kind, merged);
  return { kind: normalizedKind, ...(input.slug === undefined ? {} : { slug: parseSlug(input.slug) }), draft: content };
}
