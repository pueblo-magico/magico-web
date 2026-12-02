import { eventLayoutContract, faqIcons, pricingAccents, pricingBackgrounds, teamCardBackgrounds, teamLayouts, type PricingColors } from './event-layout-schema.ts';
import { isReservasOptionCode, MAX_RESERVAS_PRICE_OPTIONS, reservasBookingReference } from './reservas-event-pricing.ts';
import { cardIconNames, type CardIcon } from './card-icons.ts';

export const SECTION_TYPES = ['text', 'list', 'pricing', 'team', 'testimonials', 'faq', 'gallery', 'cta', 'composition'] as const;
export type SectionType = typeof SECTION_TYPES[number];
export const LIST_LAYOUTS = ['numbered', 'cards', 'icons', 'logos'] as const;
export const ICON_NAMES = ['mountain', 'calendar', 'pin', 'bed', 'food', 'fire', 'users', 'leaf', 'heart', 'check'] as const;

export type Photo = { src: string; alt: string; caption: string };
export type Action = { label: string; href: string };
export const COMPOSITION_LAYOUTS = ['stack', 'two-columns', 'three-columns'] as const;
export const COMPONENT_TYPES = ['heading', 'text', 'image', 'button', 'card'] as const;
export type PageComponent =
  | { type: 'heading'; title: string }
  | { type: 'text'; text: string }
  | { type: 'image'; image: Photo | null }
  | { type: 'button'; action: Action }
  | { type: 'card'; title: string; text: string; image: Photo | null; actions: Action[]; icon?: CardIcon | 'none' };
export type EventHero = { subtitle: string; description: string; tagsAbove: string[]; tagsBelow: string[]; actions: Action[] };
type Base<K extends SectionType> = {
  id: string; type: K; title: string; subtitle: string; body: string; navLabel: string; showInNav: boolean;
};
type ListItem = { title: string; text: string; icon: string; image: Photo | null };
export type PriceItem = {
  title: string; amountMinor: number | null; currency: 'ARS' | 'USD'; unit: string; text: string;
  highlighted: boolean; action: Action | null; colors?: PricingColors; badge?: string; features?: string[];
};
export type PricingSection = Base<'pricing'> & ({ source?: 'manual'; items: PriceItem[] } | {
  source: 'reservas'; bookingUrl: string; optionColors?: Record<string, PricingColors>; showPaymentPlans?: boolean;
  paymentPlansLayout?: 'cards' | 'below' | 'summary';
});
export type EventSection =
  | (Base<'text'> & { image: Photo | null; imagePosition: 'left' | 'right' | 'stacked' })
  | (Base<'list'> & { layout: typeof LIST_LAYOUTS[number]; items: ListItem[] })
  | PricingSection
  | (Base<'team'> & {
    layout?: keyof typeof teamLayouts;
    items: { name: string; role: string; text: string; image: Photo | null; link: string; background?: keyof typeof teamCardBackgrounds }[];
  })
  | (Base<'testimonials'> & { items: { name: string; text: string; image: Photo | null; videoId: string }[] })
  | (Base<'faq'> & { items: { question: string; answer: string; icon?: keyof typeof faqIcons }[] })
  | (Base<'gallery'> & { layout: 'grid' | 'rail'; items: Photo[] })
  | (Base<'cta'> & { image: Photo | null; actions: Action[] })
  | (Base<'composition'> & { layout: typeof COMPOSITION_LAYOUTS[number]; blocks: PageComponent[] });

type Fields = Record<string, string>;
const stableId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const localPhoto = /^\/uploads\/[a-z0-9_.% ()/-]+$/i;
const pathsAreSafe = (s: string) => !s.split('/').some(p => p === '..' || p === '.') && !/%(?:00|2e|2f|5c|25)/i.test(s);

export function safeEventLink(href: string) {
  if (/^#[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(href)) return href;
  if (/^\/(?!\/)[a-zA-Z0-9/_-]+\/?$/.test(href) && pathsAreSafe(href)) return href;
  if (!/^https:\/\//i.test(href) || /[\u0000-\u0020\u007f\\]/.test(href)) return '';
  try {
    const u = new URL(href);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
  } catch { return ''; }
}
function copy<T extends string>(allowed: readonly T[], fallback: T, value: unknown): T {
  return typeof value === 'string' && allowed.includes(value as T) ? value as T : fallback;
}

function read(fields: Fields, publish: boolean) {
  const issue = (path: string, message: string) => { fields[path] ??= message; };
  const obj = (input: unknown, path: string) => {
    if (input && typeof input === 'object' && !Array.isArray(input)) return input as Record<string, unknown>;
    issue(path, 'Ingresá un objeto válido.');
    return {} as Record<string, unknown>;
  };
  const text = (input: unknown, path: string, max: number, required?: string) => {
    if (input != null && typeof input !== 'string') { issue(path, 'Ingresá un texto.'); return ''; }
    const s = (input as string | undefined)?.trim() || '';
    if (s.length > max) issue(path, 'Usá un máximo de ' + max + ' caracteres.');
    if (!s && publish && required) issue(path, required);
    return s;
  };
  const flag = (input: unknown, path: string, fallback = false) => {
    if (input != null && typeof input !== 'boolean') issue(path, 'Elegí sí o no.');
    return typeof input === 'boolean' ? input : fallback;
  };
  const rows = <T>(input: unknown, path: string, max: number, map: (value: unknown, path: string) => T, required?: string) => {
    if (input != null && !Array.isArray(input)) { issue(path, 'Ingresá una lista.'); return []; }
    const items: unknown[] = Array.isArray(input) ? input : [];
    if (items.length > max) issue(path, 'Agregá como máximo ' + max + ' elementos.');
    if (publish && required && !items.length) issue(path, required);
    return items.slice(0, max).map((item, index) => map(item, path + '.' + index));
  };
  const choice = <T extends string>(v: unknown, path: string, choices: readonly T[], fallback: T): T => {
    if (v != null && (typeof v !== 'string' || !choices.includes(v as T))) issue(path, 'Elegí una de las opciones disponibles.');
    return copy(choices, fallback, v);
  };
  const optionalChoice = <T extends string>(v: unknown, path: string, choices: Record<T, unknown>): T | undefined => {
    if (v == null || v === '') return undefined;
    if (typeof v === 'string' && Object.hasOwn(choices, v)) return v as T;
    issue(path, 'Elegí una de las opciones disponibles.');
  };
  const photo = (input: unknown, path: string, required = false): Photo | null => {
    if (input == null && !required) return null;
    const v = input == null ? {} : obj(input, path);
    const raw = text(v.src, path + '.src', 500, 'Agregá la URL de una imagen.');
    const src = raw && localPhoto.test(raw) && pathsAreSafe(raw) ? raw
      : raw && /^https:\/\//i.test(raw) ? safeEventLink(raw) : '';
    if (raw && !src) issue(path + '.src', 'Usá una URL HTTPS válida o una imagen en /uploads/.');
    const alt = text(v.alt, path + '.alt', 180, src ? 'Describí esta imagen.' : undefined);
    const caption = text(v.caption, path + '.caption', 180);
    return (src || alt || caption || required) ? { src, alt, caption } : null;
  };
  const action = (input: unknown, path: string): Action => {
    const v = obj(input, path);
    const label = text(v.label, path + '.label', 70, 'Escribí el texto del botón.');
    const raw = text(v.href, path + '.href', 500, 'Agregá el destino del botón.');
    const href = safeEventLink(raw);
    if (raw && !href) issue(path + '.href', 'Usá un enlace HTTPS, una ruta del sitio o # seguido del identificador de la sección.');
    return { label, href };
  };
  const actions = (input: unknown, path: string, required?: string) => rows(input, path, 2, action, required);
  const link = (input: unknown, path: string) => {
    const raw = text(input, path, 500);
    const safe = safeEventLink(raw);
    if (raw && !safe) issue(path, 'Usá un enlace HTTPS válido o una ruta del sitio.');
    return safe;
  };
  return { issue, obj, text, flag, rows, choice, optionalChoice, photo, action, actions, link };
}

export function eventHero(input: unknown, fields: Fields, publish: boolean, requireAction = true): EventHero {
  const r = read(fields, publish);
  const v = r.obj(input, 'hero');
  return {
    subtitle: r.text(v.subtitle, 'hero.subtitle', 160),
    description: r.text(v.description, 'hero.description', 1800),
    tagsAbove: r.rows(v.tagsAbove, 'hero.tagsAbove', 6, (x, p) => r.text(x, p, 48, 'Escribí la etiqueta.')),
    tagsBelow: r.rows(v.tagsBelow, 'hero.tagsBelow', 6, (x, p) => r.text(x, p, 48, 'Escribí la etiqueta.')),
    actions: r.actions(v.actions, 'hero.actions', requireAction ? 'Agregá al menos un botón al encabezado.' : undefined),
  };
}

export function eventSection(input: unknown, path: string, fields: Fields, publish: boolean): EventSection {
  const r = read(fields, publish);
  const v = r.obj(input, path);
  const key = (name: string) => path + '.' + name;
  const type = r.choice(v.type, key('type'), SECTION_TYPES, 'text');
  const id = r.text(v.id, key('id'), 64, 'Escribí el identificador de esta sección.');
  if (id && (!stableId.test(id) || ['cms-event-root', 'cms-event-data', 'root'].includes(id))) {
    r.issue(key('id'), 'Usá un identificador único, empezando con una letra (ej.: preguntas).');
  }
  const base = {
    id, title: r.text(v.title, key('title'), 110, 'Escribí el título de esta sección.'),
    subtitle: r.text(v.subtitle, key('subtitle'), 160),
    body: r.text(v.body, key('body'), 3600),
    navLabel: r.text(v.navLabel, key('navLabel'), 48),
    showInNav: r.flag(v.showInNav, key('showInNav'), true),
  };
  const items = <T>(max: number, fn: (v: Record<string, unknown>, p: string) => T) => 
    r.rows(v.items, key('items'), max, (x, p) => fn(r.obj(x, p), p), 'Agregá al menos un elemento.');
  switch (type) {
    case 'text': {
      const image = r.photo(v.image, key('image'));
      if (publish && !base.body && !image?.src) r.issue(key('body'), 'Agregá un texto o una imagen.');
      return { ...base, type, image, imagePosition: r.choice(v.imagePosition, key('imagePosition'), ['left', 'right', 'stacked'] as const, 'right') };
    }
    case 'list': {
      const layout = r.choice(v.layout, key('layout'), LIST_LAYOUTS, 'cards');
      return { ...base, type, layout, items: items(20, (x, p) => ({
        title: r.text(x.title, p + '.title', 120, 'Escribí el título del elemento.'),
        text: r.text(x.text, p + '.text', 800),
        icon: r.choice(x.icon || '', p + '.icon', ['', ...ICON_NAMES] as const, ''),
        image: r.photo(x.image, p + '.image', layout === 'logos'),
      })) };
    }
    case 'pricing': {
      const readColors = (input: unknown, path: string): PricingColors | undefined => {
        const raw = input == null ? {} : r.obj(input, path);
        const colors = {
          background: r.optionalChoice(raw.background, path + '.background', pricingBackgrounds),
          accent: r.optionalChoice(raw.accent, path + '.accent', pricingAccents),
          button: r.optionalChoice(raw.button, path + '.button', pricingAccents),
        };
        return Object.values(colors).some(Boolean) ? colors : undefined;
      };
      const source = r.choice(v.source, key('source'), ['manual', 'reservas'] as const, 'manual');
      if (source === 'reservas') {
        const raw = r.text(v.bookingUrl, key('bookingUrl'), 500, 'Agregá el enlace de inscripción de Reservas.');
        const reference = reservasBookingReference(raw);
        if (raw && !reference) r.issue(key('bookingUrl'), 'Usá un enlace HTTPS de inscripción de un evento o retiro de Reservas.');
        if (v.items !== undefined && (!Array.isArray(v.items) || v.items.length)) {
          r.issue(key('source'), 'Usá las opciones de Reservas en esta sección.');
        }
        const entries = v.optionColors == null ? [] : Object.entries(r.obj(v.optionColors, key('optionColors')));
        if (entries.length > MAX_RESERVAS_PRICE_OPTIONS) {
          r.issue(key('optionColors'), 'Agregá como máximo ' + MAX_RESERVAS_PRICE_OPTIONS + ' opciones.');
        }
        const optionColors: Record<string, PricingColors> = {};
        for (const [code, rawColors] of entries.slice(0, MAX_RESERVAS_PRICE_OPTIONS)) {
          if (!isReservasOptionCode(code)) {
            r.issue(key('optionColors'), 'Usá los códigos de las opciones de Reservas.');
            continue;
          }
          const colors = readColors(rawColors, key('optionColors') + '.' + code);
          if (colors) optionColors[code] = colors;
        }
        return { ...base, type, source, bookingUrl: reference?.url ?? '',
          ...(v.showPaymentPlans === undefined ? {} : { showPaymentPlans: r.flag(v.showPaymentPlans, key('showPaymentPlans')) }),
          ...(v.paymentPlansLayout === undefined ? {} : { paymentPlansLayout:
            r.choice(v.paymentPlansLayout, key('paymentPlansLayout'), ['cards', 'below', 'summary'] as const, 'cards') }),
          ...(Object.keys(optionColors).length ? { optionColors } : {}),
        };
      }
      return { ...base, type, items: items(8, (x, p) => {
      const valid = typeof x.amountMinor === 'number' && Number.isSafeInteger(x.amountMinor) && x.amountMinor >= 0 && x.amountMinor <= 1_000_000_000;
      if (x.amountMinor != null && !valid) r.issue(p + '.amountMinor', 'Ingresá un precio válido entre 0 y 10.000.000.');
      const { limits } = eventLayoutContract.pricing;
      const colors = readColors(x.colors, p + '.colors');
      const badge = r.text(x.badge, p + '.badge', limits.badgeLength);
      const features = r.rows(x.features, p + '.features', limits.features, (value, index) =>
        r.text(value, index, limits.featureLength, 'Escribí el texto del punto.'));
      return {
        ...(colors ? { colors } : {}),
        ...(badge ? { badge } : {}),
        ...(features.length ? { features } : {}),
        title: r.text(x.title, p + '.title', 100, 'Nombrá esta opción.'),
        amountMinor: valid ? x.amountMinor as number : null,
        currency: r.choice(x.currency, p + '.currency', ['ARS', 'USD'] as const, 'ARS'),
        unit: r.text(x.unit, p + '.unit', 80),
        text: r.text(x.text, p + '.text', 1000),
        highlighted: r.flag(x.highlighted, p + '.highlighted'),
        action: x.action == null ? null : r.action(x.action, p + '.action'),
      };
      }) };
    }
    case 'team': {
      const layout = r.optionalChoice(v.layout, key('layout'), teamLayouts);
      return { ...base, type, ...(layout ? { layout } : {}), items: items(15, (x, p) => {
        const background = r.optionalChoice(x.background, p + '.background', teamCardBackgrounds);
        return {
          name: r.text(x.name, p + '.name', 110, 'Escribí el nombre.'),
          role: r.text(x.role, p + '.role', 100),
          text: r.text(x.text, p + '.text', 1000),
          image: r.photo(x.image, p + '.image'), link: r.link(x.link, p + '.link'),
          ...(background ? { background } : {}),
        };
      }) };
    }
    case 'testimonials': return { ...base, type, items: items(15, (x, p) => {
      const text = r.text(x.text, p + '.text', 1600);
      const videoId = r.text(x.videoId, p + '.videoId', 11);
      if (videoId && !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) r.issue(p + '.videoId', 'Ingresá el identificador de 11 caracteres del video de YouTube.');
      if (publish && !text && !videoId) r.issue(p + '.text', 'Agregá una cita o un video.');
      return { name: r.text(x.name, p + '.name', 120, 'Indicá quién da el testimonio.'), text, videoId, image: r.photo(x.image, p + '.image') };
    }) };
    case 'faq': return { ...base, type, items: items(18, (x, p) => {
      const icon = r.optionalChoice(x.icon, p + '.icon', faqIcons);
      return {
        question: r.text(x.question, p + '.question', 180, 'Escribí la pregunta.'),
        answer: r.text(x.answer, p + '.answer', 2400, 'Escribí la respuesta.'),
        ...(icon ? { icon } : {}),
      };
    }) };
    case 'gallery': return { ...base, type, layout: r.choice(v.layout, key('layout'), ['grid', 'rail'] as const, 'grid'),
      items: r.rows(v.items, key('items'), 16, (x, p) => r.photo(x, p, true)!, 'Agregá al menos una imagen.') };
    case 'cta': return { ...base, type, image: r.photo(v.image, key('image')),
      actions: r.actions(v.actions, key('actions'), 'Agregá al menos un botón.') };
    case 'composition': return { ...base, type, layout: r.choice(v.layout, key('layout'), COMPOSITION_LAYOUTS, 'stack'),
      blocks: r.rows(v.blocks, key('blocks'), 16, (input, path): PageComponent => {
        const part = r.obj(input, path);
        const type = r.choice(part.type, path + '.type', COMPONENT_TYPES, 'text');
        if (part.type === undefined) r.issue(path + '.type', 'Elegí el tipo de componente.');
        const title = () => r.text(part.title, path + '.title', 120, 'Escribí el título.');
        const text = () => r.text(part.text, path + '.text', 1600, 'Escribí el texto.');
        switch (type) {
          case 'heading': return { type, title: title() };
          case 'text': return { type, text: text() };
          case 'image': return { type, image: r.photo(part.image, path + '.image', true) };
          case 'button': return { type, action: r.action(part.action ?? {}, path + '.action') };
          case 'card': return { type, title: title(), text: r.text(part.text, path + '.text', 1600),
            image: r.photo(part.image, path + '.image'), actions: r.actions(part.actions, path + '.actions'),
            ...(part.icon != null ? { icon: r.choice(part.icon, path + '.icon', cardIconNames, 'none') } : {}) };
        }
      }, 'Agregá al menos un componente.') };
  }
}

export function validateLayoutLinks(hero: EventHero | undefined, sections: Array<{ id?: string; type?: string }>, fields: Fields) {
  const ids = new Map<string, number[]>();
  sections.forEach((s, i) => { if (s.id) ids.set(s.id, [...(ids.get(s.id) ?? []), i]); });
  for (const indexes of ids.values()) if (indexes.length > 1) {
    for (const i of indexes) fields['sections.' + i + '.id'] ??= 'El identificador está repetido en otra sección.';
  }
  const link = (action: Action | null, path: string) => {
    if (action?.href.startsWith('#') && !ids.has(action.href.slice(1))) fields[path + '.href'] ??= 'El destino no coincide con ninguna sección de la página.';
  };
  hero?.actions.forEach((a, i) => link(a, 'hero.actions.' + i));
  sections.forEach((s, index) => {
    const path = 'sections.' + index;
    const typed = s as EventSection;
    if (typed.type === 'cta') typed.actions.forEach((a, i) => link(a, path + '.actions.' + i));
    if (typed.type === 'pricing' && typed.source !== 'reservas') typed.items.forEach((item, i) => link(item.action, path + '.items.' + i + '.action'));
    if (typed.type === 'composition') typed.blocks.forEach((block, i) => {
      const target = path + '.blocks.' + i;
      if (block.type === 'button') link(block.action, target + '.action');
      if (block.type === 'card') block.actions.forEach((action, j) => link(action, target + '.actions.' + j));
    });
  });
}
