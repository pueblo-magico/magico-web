import { eventSection, safeEventLink, type EventSection } from './event-layout.ts';
import { programs } from '../src/data/aula-verde-360.ts';
import { RETREAT_LAYOUT, retreatDefaultSections, retreatPremiumSections } from './retreat-template.ts';

const aulaBlocks = [
  { id: 'experiencia', type: 'list', title: 'Un viaje que sigue en la escuela' },
  { id: 'lugar', type: 'text', title: 'Un aula abierta en las Sierras Grandes' },
  { id: 'organizacion', type: 'list', title: 'De la planificación al regreso' },
];

export const PROPOSAL_PRESETS = {
  retreat: { label: 'Retiro y estadía grupal', defaultSections: [
    { id: 'experiencia', type: 'text', title: 'La experiencia' },
    { id: 'espacios', type: 'gallery', title: 'Alojamiento y espacios' },
  ] },
  corporate: { label: 'Encuentro corporativo', defaultSections: [
    { id: 'objetivo', type: 'text', title: 'El objetivo del encuentro' },
    { id: 'lugar', type: 'gallery', title: 'El lugar' },
    { id: 'experiencias', type: 'list', title: 'Experiencias para el equipo' },
  ] },
  'aula-verde-school': { label: 'Aula Verde · Escuela', defaultSections: [
    ...aulaBlocks, { id: 'actividades', type: 'list', title: 'Catálogo de actividades' },
    { id: 'preguntas', type: 'faq', title: 'Preguntas frecuentes' },
  ] },
  'aula-verde-empresa': { label: 'Aula Verde · Empresa', defaultSections: aulaBlocks, reference: {
    path: '/presupuestos/aulas-verdes-360-travel',
    image: '/uploads/Aula%20Verde/IMG-20251118-WA0085.jpg',
    placeImage: '/uploads/domos_2.jpg',
    programs,
    included: ['Alojamiento', 'Pensión completa', 'Programa pedagógico', 'Actividades acordadas', 'Facilitación', 'Materiales', 'Cierre'],
    terms: 'Tarifas netas por estudiante para la agencia. Transporte por separado. La agencia establece su precio de reventa sin descontar una comisión adicional. Capacidad, fechas, impuestos, vigencia, pagos y cancelaciones se confirman en la cotización definitiva.',
  } },
  'retreat-default': { label: 'Retiro · Estándar', defaultSections: retreatDefaultSections,
    reference: { path: '/presupuestos/jorgelina-asis' } },
  'retreat-premium': { label: 'Retiro · Premium', defaultSections: retreatPremiumSections,
    reference: { path: '/presupuestos/jesus-cordoba' } },
} as const;

export const PROPOSAL_SECTION_TYPES = ['text', 'list', 'gallery', 'faq', 'team', 'composition'] as const;
export const PROPOSAL_PRICE_MODES = ['group', 'per_person', 'pending'] as const;
export const PROPOSAL_SERVICES_LAYOUTS = ['per_offer', 'below_offers'] as const;
export type ProposalPreset = keyof typeof PROPOSAL_PRESETS;
export const PROPOSAL_PALETTES = ['forest', 'gold', 'earth'] as const;
export const PROPOSAL_TEXT_ALIGNS = ['start', 'center'] as const;
type ProposalTextSection = Extract<EventSection, { type: 'text' }> & { textAlign?: typeof PROPOSAL_TEXT_ALIGNS[number] };
export type ProposalSection = ProposalTextSection | Extract<EventSection, { type: Exclude<typeof PROPOSAL_SECTION_TYPES[number], 'text'> }>;
export type QuoteOption = {
  id: string; title: string; duration: string; description: string; recommended: boolean;
  pricing: { mode: typeof PROPOSAL_PRICE_MODES[number]; amountMinor: number | null; quantity: number | null; advanceMinor: number | null };
  scope: { included: string[]; excluded: string[]; optional: string[] };
  highlights?: string[];
  itinerary: { title: string; text: string; purpose?: string }[];
};
export type ProposalComposer = {
  preset: ProposalPreset; status: 'preliminary' | 'firm'; linkExpiresOn: string;
  heroTitle?: string; heroNote?: string; palette?: typeof PROPOSAL_PALETTES[number];
  servicesLayout?: typeof PROPOSAL_SERVICES_LAYOUTS[number];
  retreatLayout?: typeof RETREAT_LAYOUT;
  options: QuoteOption[]; blocks: ProposalSection[]; contact: { label: string; href: string } | null;
};

export function optionTotals(pricing: QuoteOption['pricing']) {
  const { mode, amountMinor, quantity, advanceMinor } = pricing;
  const totalMinor = mode === 'pending' || amountMinor === null || (mode === 'per_person' && quantity === null)
    ? null : amountMinor * (mode === 'per_person' ? quantity! : 1);
  return { totalMinor, balanceMinor: totalMinor !== null && advanceMinor !== null ? totalMinor - advanceMinor : null };
}

export function readProposalComposer(input: unknown, fields: Record<string, string>, publish: boolean, today: string, dateField: (v: unknown, label: string) => string): ProposalComposer {
  const error = (p: string, message: string) => { fields[p] ??= message; };
  const obj = (v: unknown, p: string) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    error(p, 'Ingresá un objeto válido.'); return {} as Record<string, unknown>;
  };
  const text = (v: unknown, p: string, limit: number, required?: string) => {
    if (v != null && typeof v !== 'string') { error(p, 'Ingresá texto.'); return ''; }
    const value = typeof v === 'string' ? v.trim() : '';
    if (value.length > limit) error(p, 'Usá hasta ' + limit + ' caracteres.');
    if (!value && required && publish) error(p, required);
    return value;
  };
  const choice = <T extends string>(v: unknown, p: string, options: readonly T[], initial: T): T => {
    if (v == null) return initial;
    if (typeof v === 'string' && options.includes(v as T)) return v as T;
    error(p, 'Elegí una de las opciones disponibles.'); return initial;
  };
  const integer = (v: unknown, p: string, min: number, max: number) => {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max) return v;
    error(p, 'Ingresá un número entero entre ' + min + ' y ' + max + '.'); return null;
  };
  const rows = <T>(v: unknown, p: string, max: number, read: (x: unknown, path: string) => T): T[] => {
    if (v == null) return [];
    if (!Array.isArray(v)) { error(p, 'Ingresá una lista.'); return []; }
    if (v.length > max) error(p, 'Agregá hasta ' + max + ' elementos.');
    return v.slice(0, max).map((x, i) => read(x, p + '.' + i));
  };
  const distinct = (all: { id: string }[], p: string, reserved: string[] = []) => all.forEach((item, i) => {
    if (item.id && (reserved.includes(item.id) || all.some((other, j) => j !== i && other.id === item.id))) {
      error(p + '.' + i + '.id', 'Usá un identificador único y no reservado.');
    }
  });
  const v = obj(input, 'composer');
  const preset = choice(v.preset, 'composer.preset', Object.keys(PROPOSAL_PRESETS) as ProposalPreset[], 'retreat');
  const retreatLayout = v.retreatLayout === RETREAT_LAYOUT && (preset === 'retreat-default' || preset === 'retreat-premium')
    ? RETREAT_LAYOUT : undefined;
  if (v.retreatLayout != null && v.retreatLayout !== RETREAT_LAYOUT) error('composer.retreatLayout', 'Elegí un diseño de retiro válido.');
  const status = choice(v.status, 'composer.status', ['preliminary', 'firm'] as const, 'preliminary');
  let expires = '';
  try { expires = dateField(v.linkExpiresOn, 'Vencimiento del enlace'); }
  catch (e) { error('composer.linkExpiresOn', e instanceof Error ? e.message : 'Ingresá una fecha válida.'); }
  if (publish && (!expires || expires < today)) error('composer.linkExpiresOn', 'Elegí una fecha de acceso de hoy o posterior (hora de Córdoba).');
  const list = (x: unknown, p: string) => rows(x, p, 16, (val, key) => text(val, key, 280, 'Escribí una descripción.'));
  const options = rows(v.options, 'composer.options', 6, (raw, p): QuoteOption => {
    const o = obj(raw, p);
    const id = text(o.id, p + '.id', 40, 'Ingresá el identificador de la opción.');
    if (id && !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)) error(p + '.id', 'Usá letras minúsculas, números y guiones.');
    const rawPrice = o.pricing == null ? {} : obj(o.pricing, p + '.pricing');
    const prefix = p + '.pricing';
    const mode = choice(rawPrice.mode, prefix + '.mode', PROPOSAL_PRICE_MODES, 'pending');
    const amountMinor = integer(rawPrice.amountMinor, prefix + '.amountMinor', 0, 1_000_000_000);
    const quantity = integer(rawPrice.quantity, prefix + '.quantity', 1, 10000);
    const advanceMinor = integer(rawPrice.advanceMinor, prefix + '.advanceMinor', 0, 1_000_000_000);
    if (mode !== 'per_person' && quantity !== null) error(prefix + '.quantity', 'Este tipo de precio no usa cantidad.');
    if (mode === 'pending' && amountMinor !== null) error(prefix + '.amountMinor', 'Quitá el importe para un precio a confirmar.');
    if (mode === 'pending' && advanceMinor !== null) error(prefix + '.advanceMinor', 'No se puede indicar una seña sin precio.');
    if (publish && mode === 'pending' && status === 'firm') error(prefix + '.mode', 'Una propuesta firme necesita un precio definido.');
    if (publish && mode !== 'pending' && amountMinor === null) error(prefix + '.amountMinor', 'Ingresá el importe de la opción.');
    if (publish && mode === 'per_person' && quantity === null && (!retreatLayout || advanceMinor !== null)) {
      error(prefix + '.quantity', 'Indicá cuántas personas incluye el importe calculado.');
    }
    const pricing = { mode, amountMinor, quantity, advanceMinor };
    const { totalMinor } = optionTotals(pricing);
    if (advanceMinor !== null && totalMinor !== null && advanceMinor > totalMinor) error(prefix + '.advanceMinor', 'La seña no puede superar el total.');
    if (o.recommended != null && typeof o.recommended !== 'boolean') error(p + '.recommended', 'Elegí sí o no.');
    const s = o.scope == null ? {} : obj(o.scope, p + '.scope');
    const highlights = list(o.highlights, p + '.highlights');
    return { id, title: text(o.title, p + '.title', 110, 'Nombrá esta opción.'), duration: text(o.duration, p + '.duration', 130),
      description: text(o.description, p + '.description', 1800), recommended: o.recommended === true, pricing,
      ...(highlights.length ? { highlights } : {}),
      scope: { included: list(s.included, p + '.scope.included'), excluded: list(s.excluded, p + '.scope.excluded'), optional: list(s.optional, p + '.scope.optional') },
      itinerary: rows(o.itinerary, p + '.itinerary', 16, (day, path) => {
        const d = obj(day, path);
        const purpose = text(d.purpose, path + '.purpose', 160);
        return { title: text(d.title, path + '.title', 110, 'Nombrá esta jornada.'), text: text(d.text, path + '.text', 1600, 'Describí esta jornada.'),
          ...(purpose ? { purpose } : {}) };
      }) };
  });
  if (publish && !options.length) error('composer.options', 'Agregá al menos una opción al presupuesto.');
  distinct(options, 'composer.options');
  const blocks = rows(v.blocks, 'composer.blocks', 10, (raw, p) => {
    const block = obj(raw, p);
    if (!PROPOSAL_SECTION_TYPES.includes(block.type as ProposalSection['type'])) error(p + '.type', 'Elegí un bloque editorial de presupuesto.');
    const parsed = eventSection({ ...block, type: PROPOSAL_SECTION_TYPES.includes(block.type as ProposalSection['type']) ? block.type : 'text' }, p, fields, publish) as ProposalSection;
    const photo = (image: { src: string } | null, path: string) => {
      if (image?.src && !image.src.startsWith('/uploads/')) error(path + '.src', 'Usá una imagen del sitio (/uploads/) en propuestas privadas.');
    };
    if (parsed.type === 'text') {
      photo(parsed.image, p + '.image');
      const textAlign = choice(block.textAlign, p + '.textAlign', PROPOSAL_TEXT_ALIGNS, 'start');
      return block.textAlign == null ? parsed : { ...parsed, textAlign };
    }
    if (parsed.type === 'gallery') parsed.items.forEach((im, i) => photo(im, p + '.items.' + i));
    if (parsed.type === 'list' || parsed.type === 'team') parsed.items.forEach((item, i) => photo(item.image, p + '.items.' + i + '.image'));
    if (parsed.type === 'composition') parsed.blocks.forEach((item, i) => {
      if (item.type === 'image' || item.type === 'card') photo(item.image, p + '.blocks.' + i + '.image');
    });
    return parsed;
  });
  const reserved = ['inversion', 'condiciones', 'contacto', 'cms-page'];
  if (preset.startsWith('aula-verde-')) reserved.push('inicio', 'programas', 'itinerario',
    ...options.flatMap((_, i) => ['jornadas-' + (i + 1), 'elegir-jornadas-' + (i + 1)]));
  distinct(blocks, 'composer.blocks', reserved);
  blocks.forEach((block, i) => { if (block.id.startsWith('opcion-')) error('composer.blocks.' + i + '.id', 'El prefijo opcion- está reservado.'); });
  let contact: ProposalComposer['contact'] = null;
  if (v.contact != null) {
    const c = obj(v.contact, 'composer.contact');
    const label = text(c.label, 'composer.contact.label', 70);
    const raw = text(c.href, 'composer.contact.href', 500);
    const href = /^https:\/\//i.test(raw) ? safeEventLink(raw) : '';
    if (raw && !href) error('composer.contact.href', 'Usá un enlace HTTPS válido.');
    if (publish && (label || raw)) {
      if (!label) error('composer.contact.label', 'Escribí el texto del botón.');
      if (!raw) error('composer.contact.href', 'Agregá el enlace de contacto.');
    }
    if (label || raw) contact = { label, href };
  }
  const heroTitle = text(v.heroTitle, 'composer.heroTitle', 110);
  const heroNote = text(v.heroNote, 'composer.heroNote', 300);
  const palette = v.palette == null ? undefined : choice(v.palette, 'composer.palette', PROPOSAL_PALETTES, 'forest');
  const servicesLayout = v.servicesLayout == null ? undefined
    : choice(v.servicesLayout, 'composer.servicesLayout', PROPOSAL_SERVICES_LAYOUTS, 'per_offer');
  return { preset, status, linkExpiresOn: expires, options, blocks, contact,
    ...(heroTitle ? { heroTitle } : {}), ...(heroNote ? { heroNote } : {}), ...(palette ? { palette } : {}),
    ...(servicesLayout ? { servicesLayout } : {}), ...(retreatLayout ? { retreatLayout } : {}) };
}
