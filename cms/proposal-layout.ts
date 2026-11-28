import { eventSection, safeEventLink, type EventSection } from './event-layout.ts';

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
} as const;

export const PROPOSAL_SECTION_TYPES = ['text', 'list', 'gallery', 'faq', 'team'] as const;
export const PROPOSAL_PRICE_MODES = ['group', 'per_person', 'pending'] as const;
export type ProposalPreset = keyof typeof PROPOSAL_PRESETS;
export type ProposalSection = Extract<EventSection, { type: typeof PROPOSAL_SECTION_TYPES[number] }>;
export type QuoteOption = {
  id: string; title: string; duration: string; description: string; recommended: boolean;
  pricing: { mode: typeof PROPOSAL_PRICE_MODES[number]; amountMinor: number | null; quantity: number | null; advanceMinor: number | null };
  scope: { included: string[]; excluded: string[]; optional: string[] };
  itinerary: { title: string; text: string }[];
};
export type ProposalComposer = {
  preset: ProposalPreset; status: 'preliminary' | 'firm'; linkExpiresOn: string;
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
  const preset = choice(v.preset, 'composer.preset', ['retreat', 'corporate'] as const, 'retreat');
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
    if (publish && mode === 'per_person' && quantity === null) error(prefix + '.quantity', 'Indicá cuántas personas incluye el importe calculado.');
    const pricing = { mode, amountMinor, quantity, advanceMinor };
    const { totalMinor } = optionTotals(pricing);
    if (advanceMinor !== null && totalMinor !== null && advanceMinor > totalMinor) error(prefix + '.advanceMinor', 'La seña no puede superar el total.');
    if (o.recommended != null && typeof o.recommended !== 'boolean') error(p + '.recommended', 'Elegí sí o no.');
    const s = o.scope == null ? {} : obj(o.scope, p + '.scope');
    return { id, title: text(o.title, p + '.title', 110, 'Nombrá esta opción.'), duration: text(o.duration, p + '.duration', 130),
      description: text(o.description, p + '.description', 1800), recommended: o.recommended === true, pricing,
      scope: { included: list(s.included, p + '.scope.included'), excluded: list(s.excluded, p + '.scope.excluded'), optional: list(s.optional, p + '.scope.optional') },
      itinerary: rows(o.itinerary, p + '.itinerary', 16, (day, path) => {
        const d = obj(day, path);
        return { title: text(d.title, path + '.title', 110, 'Nombrá esta jornada.'), text: text(d.text, path + '.text', 1600, 'Describí esta jornada.') };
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
    if (parsed.type === 'text') photo(parsed.image, p + '.image');
    if (parsed.type === 'gallery') parsed.items.forEach((im, i) => photo(im, p + '.items.' + i));
    if (parsed.type === 'list' || parsed.type === 'team') parsed.items.forEach((item, i) => photo(item.image, p + '.items.' + i + '.image'));
    return parsed;
  });
  distinct(blocks, 'composer.blocks', ['inversion', 'condiciones', 'contacto', 'cms-page']);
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
  return { preset, status, linkExpiresOn: expires, options, blocks, contact };
}
