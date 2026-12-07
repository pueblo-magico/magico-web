import { eventHero, eventSection, validateLayoutLinks, type EventHero, type EventSection } from './event-layout.ts';

import { readProposalComposer, type ProposalComposer } from './proposal-layout.ts';
import { normalizeLayout, type PageLayout } from './page-layout.ts';
import { layoutAppearances } from './page-layout-references.ts';

export type Kind = 'event' | 'proposal';

export type Section = { title: string; text: string; image: string; alt: string };
export type Line = { label: string; quantity: number; amountMinor: number };

type Common = { title: string; intro: string; image: string; alt: string; sections: Section[]; pageLayout?: PageLayout };
export type EventContent = Omit<Common, 'sections'> & {
  kind: 'event'; start: string; end: string; location: string; showInAgenda: boolean;
  pageType?: 'landing';
  ctaLabel: string; ctaUrl: string;
  hero?: EventHero;
  sections: (Section | EventSection)[];
};
export type ProposalContent = Common & {
  kind: 'proposal'; client: string; dates: string; guests: string; validThrough: string;
  currency: 'ARS' | 'USD'; lines: Line[]; includes: string; terms: string;
  composer?: ProposalComposer;
};
export type Content = EventContent | ProposalContent;

export class CmsError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly fields?: Record<string, string>;
  constructor(status: number, message: string, code?: string, fields?: Record<string, string>) {
    super(message); this.status = status; this.code = code; this.fields = fields;
  }
}

function fieldIssues(fields: Record<string, string>): never {
  const messages = Object.values(fields);
  throw new CmsError(400, messages.length === 1 ? messages[0] : 'Revisá los campos marcados.', 'invalid_input', fields);
}

function validation() {
  const fields: Record<string, string> = {};
  const take = <T>(path: string, fallback: T, parse: () => T): T => {
    try { return parse(); }
    catch (error) {
      if (!(error instanceof CmsError)) throw error;
      fields[path] = error.message;
      return fallback;
    }
  };
  return { fields, take, done: () => { if (Object.keys(fields).length) fieldIssues(fields); } };
}

type RecordValue = Record<string, unknown>;
function object(value: unknown): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CmsError(400, 'El formato del contenido no es válido.');
  }
  return value as RecordValue;
}

function field(value: unknown, max: number, label: string): string {
  if (value == null) return '';
  if (typeof value !== 'string') throw new CmsError(400, label + ': ingresá un texto.');
  if (value.length > max) throw new CmsError(400, label + ': máximo ' + max + ' caracteres.');
  return value.trim();
}

export function parseKind(value: unknown): Kind {
  if (value === 'event' || value === 'proposal') return value;
  throw new CmsError(400, 'Elegí Evento o Presupuesto.');
}

export function parseSlug(value: unknown) {
  const v = validation();
  const slug = v.take('slug', '', () => {
    const s = field(value, 64, 'Identificador');
    if (!s) throw new CmsError(400, 'Escribí un identificador para la página.');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) {
      throw new CmsError(400, 'Usá letras minúsculas, números y guiones entre palabras (ej.: trekking-cerro).');
    }
    return s;
  });
  v.done();
  return slug;
}

function url(value: unknown, label: string, mode: 'local' | 'image' | 'https' = 'image'): string {
  const raw = field(value, 500, label);
  if (!raw) return '';
  if (mode !== 'https' && /^\/uploads\/[a-z0-9_.% ()/-]+$/i.test(raw)
    && !raw.split('/').some(part => part === '..' || part === '.')
    && !/%(?:00|2e|2f|5c|25)/i.test(raw)) return raw;
  if (mode !== 'local' && /^https:\/\//i.test(raw) && !/[\u0000-\u0020\u007f\\]/.test(raw)) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return parsed.href;
    } catch { /* report a field error below */ }
  }
  throw new CmsError(400, label + ({
    local: ': usá la ruta de una imagen existente en /uploads/.',
    image: ': usá una URL HTTPS válida o la ruta de una imagen en /uploads/.',
    https: ': ingresá una URL HTTPS completa (ej.: https://wa.me/549…).',
  }[mode]));
}

export function dateField(value: unknown, label: string): string {
  const s = field(value, 10, label);
  if (!s) return '';
  if (!/^[2-9]\d{3}-\d{2}-\d{2}$/.test(s)) throw new CmsError(400, label + ': fecha inválida.');
  const time = new Date(s + 'T12:00:00Z');
  if (Number.isNaN(time.getTime()) || time.toISOString().slice(0, 10) !== s) {
    throw new CmsError(400, label + ': fecha inválida.');
  }
  return s;
}

export function cordobaDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Argentina/Cordoba', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return [p.year, p.month, p.day].join('-');
}

function readList(value: unknown, max: number, label: string): unknown[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new CmsError(400, label + ': se esperaba una lista.');
  if (value.length > max) throw new CmsError(400, label + ': máximo ' + max + '.');
  return value;
}

export function normalize(kind: Kind, input: unknown, forPublish = false): Content {
  const check = validation();
  const v = check.take('draft', {} as RecordValue, () => object(input));
  const text = (path: string, value: unknown, max: number, label: string) =>
    check.take(path, '', () => field(value, max, label));
  const image = (path: string, value: unknown, label: string) =>
    check.take(path, '', () => url(value, label, kind === 'proposal' ? 'local' : 'image'));
  const date = (path: string, value: unknown, label: string) =>
    check.take(path, '', () => dateField(value, label));
  const pageLayout = v.pageLayout === undefined ? undefined : check.take('pageLayout', undefined, () => {
    try { return normalizeLayout(v.pageLayout, layoutAppearances.length); }
    catch (error) { throw new CmsError(400, (error as Error).message); }
  });
  if (forPublish && pageLayout) check.fields.pageLayout = 'Los diseños del constructor solo están disponibles como borradores en esta prueba.';
  const base = {
    title: text('title', v.title, 110, 'Título'),
    intro: text('intro', v.intro, 1800, 'Introducción'),
    image: image('image', v.image, 'Portada'),
    alt: text('alt', v.alt, 180, 'Descripción de portada'),
    ...(pageLayout ? { pageLayout } : {}),
  };
  const sections = check.take('sections', [], () => readList(v.sections, kind === 'event' ? 16 : 10, 'Secciones'));
  const legacySection = (entry: unknown, index: number): Section => {
      const path = 'sections.' + index;
      const s = check.take(path, {} as RecordValue, () => object(entry));
      return {
        title: text(path + '.title', s.title, 95, 'Título de sección'),
        text: text(path + '.text', s.text, 3200, 'Texto de sección'),
        image: image(path + '.image', s.image, 'Imagen de sección'),
        alt: text(path + '.alt', s.alt, 180, 'Descripción de imagen'),
      };
  };
  if (kind === 'event') {
    const landing = v.pageType === 'landing';
    if (v.pageType !== undefined && !landing) check.fields.pageType = 'Elegí un tipo de página válido.';
    const start = date('start', v.start, 'Inicio');
    const end = date('end', v.end, 'Fin');
    if (start && end && end < start) check.fields.end = 'Elegí una fecha de fin igual o posterior al inicio.';
    if (v.showInAgenda != null && typeof v.showInAgenda !== 'boolean') check.fields.showInAgenda = 'Indicá si el evento debe aparecer en la agenda.';
    const composed = sections.map((entry, index) =>
      entry && typeof entry === 'object' && !Array.isArray(entry) && 'type' in entry
        ? eventSection(entry, 'sections.' + index, check.fields, forPublish)
        : legacySection(entry, index));
    const pricing = composed.flatMap((section, i) => 'type' in section && section.type === 'pricing' ? [{ section, i }] : []);
    if (pricing.length > 1 && pricing.some(({ section }) => section.source === 'reservas')) {
      for (const { i } of pricing) check.fields['sections.' + i + '.source'] ??= 'El evento vinculado usa una sola sección de precios de Reservas.';
    }
    const hero = v.hero == null ? undefined : eventHero(v.hero, check.fields, forPublish, !landing);
    if (forPublish) validateLayoutLinks(hero, composed.map(s => 'type' in s ? s : {}), check.fields);
    const result: EventContent = {
      ...base, kind, start, end, location: text('location', v.location, 220, 'Lugar'),
      showInAgenda: !landing && v.showInAgenda !== false, ...(landing ? { pageType: 'landing' } : {}),
      ctaLabel: text('ctaLabel', v.ctaLabel, 64, 'Texto del botón'),
      ctaUrl: check.take('ctaUrl', '', () => url(v.ctaUrl, 'Enlace de inscripción', 'https')),
      sections: composed, ...(hero ? { hero } : {}),
    };
    if (forPublish) addPublishIssues(result, check.fields);
    check.done();
    return result;
  }
  if (v.currency != null && v.currency !== 'ARS' && v.currency !== 'USD') {
    check.fields.currency = 'Elegí ARS o USD.';
  }
  const composer = v.composer == null ? undefined : readProposalComposer(v.composer, check.fields, forPublish, cordobaDay(), dateField);
  const result: ProposalContent = {
    ...base, kind, sections: sections.map(legacySection), currency: v.currency === 'USD' ? 'USD' : 'ARS',
    ...(composer ? { composer } : {}),
    client: text('client', v.client, 180, 'Cliente o grupo'),
    dates: text('dates', v.dates, 180, 'Fechas del encuentro'),
    guests: text('guests', v.guests, 100, 'Cantidad de personas'),
    validThrough: date('validThrough', v.validThrough, 'Vigencia'),
    includes: text('includes', v.includes, 3200, 'Incluye'),
    terms: text('terms', v.terms, 3200, 'Condiciones'),
    lines: check.take('lines', [], () => readList(v.lines, 40, 'Ítems')).map((entry, index) => {
      const path = 'lines.' + index;
      const line = check.take(path, {} as RecordValue, () => object(entry));
      const quantity = check.take(path + '.quantity', 1, () => {
        if (typeof line.quantity !== 'number' || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 10000) {
          throw new CmsError(400, 'Ingresá una cantidad entera entre 1 y 10.000.');
        }
        return line.quantity;
      });
      const amountMinor = check.take(path + '.amountMinor', 0, () => {
        if (typeof line.amountMinor !== 'number' || !Number.isSafeInteger(line.amountMinor)
            || line.amountMinor < 0 || line.amountMinor > 1_000_000_000) {
          throw new CmsError(400, 'Ingresá un precio entre 0 y 10.000.000, con hasta dos decimales y sin separador de miles (ej.: 65000,50).');
        }
        return line.amountMinor;
      });
      return { label: text(path + '.label', line.label, 160, 'Concepto'), quantity, amountMinor };
    }),
  };
  if (forPublish) addPublishIssues(result, check.fields);
  check.done();
  return result;
}

export function publishable(content: Content, today = cordobaDay()) {
  if (content.pageLayout) fieldIssues({ pageLayout: 'Los diseños del constructor solo están disponibles como borradores en esta prueba.' });
  if (content.kind === 'event') { normalize('event', content, true); return; }
  const { fields, done } = validation();
  if (content.composer) readProposalComposer(content.composer, fields, true, today, dateField);
  addPublishIssues(content, fields, today);
  done();
}

function addPublishIssues(content: Content, fields: Record<string, string>, today = cordobaDay()) {
  if (!content.title) fields.title ??= 'Escribí el título de la página.';
  if (!content.intro) fields.intro ??= 'Escribí una introducción breve.';
  if (content.image && !content.alt) fields.alt ??= 'Describí la imagen de portada.';
  content.sections.forEach((section, index) => {
    if ('type' in section) return;
    const path = 'sections.' + index;
    if (!section.title) fields[path + '.title'] ??= 'Escribí el título de esta sección.';
    if (!section.text && !section.image && !fields[path + '.image']) fields[path + '.text'] ??= 'Agregá un texto o una imagen en esta sección.';
    if (section.image && !section.alt) fields[path + '.alt'] ??= 'Describí la imagen de esta sección.';
  });
  if (content.kind === 'event') {
    if (content.pageType === 'landing') return;
    if (!content.start) fields.start ??= 'Elegí la fecha de inicio del evento.';
    if (!content.location) fields.location ??= 'Indicá dónde se realiza el evento.';
    if (!content.hero) {
      if (!content.ctaLabel) fields.ctaLabel ??= 'Escribí el texto del botón (ej.: Inscribirme).';
      if (!content.ctaUrl) fields.ctaUrl ??= 'Agregá un enlace HTTPS de WhatsApp o inscripción.';
    }
    if (content.showInAgenda && !content.image) fields.image ??= 'Agregá una portada para mostrar el evento en la agenda.';
  } else {
    if (!content.client) fields.client ??= 'Ingresá el nombre del cliente o del grupo.';
    if ((!content.composer || content.composer.status === 'firm') && !content.validThrough) fields.validThrough ??= 'Elegí hasta qué fecha es válido el presupuesto.';
    if (content.validThrough && content.validThrough < today) fields.validThrough ??= 'Elegí una fecha de vigencia de hoy o posterior (hora de Córdoba).';
    if (!content.composer && !content.lines.length) fields.lines ??= 'Agregá al menos un ítem al presupuesto.';
    if (content.composer && content.lines.length) fields.lines ??= 'En el compositor, cargá todos los precios dentro de las opciones.';
    if (content.composer && content.sections.length) fields.sections ??= 'Usá composer.blocks para las secciones de un presupuesto compuesto.';
    if (content.composer && content.includes) fields.includes ??= 'Cargá lo que incluye cada opción dentro de su alcance.';
    content.lines.forEach((line, index) => {
      if (!line.label) fields['lines.' + index + '.label'] ??= 'Describí qué incluye este ítem.';
    });
  }
}

export function dateLabel(date: string) {
  return date ? new Intl.DateTimeFormat('es-AR', {
    timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date(date + 'T12:00:00Z')) : '';
}

export function eventDateLabel(e: EventContent) {
  return dateLabel(e.start) + (e.end && e.end !== e.start ? ' – ' + dateLabel(e.end) : '');
}

export function totalMinor(data: ProposalContent) {
  return data.lines.reduce((sum, row) => sum + row.quantity * row.amountMinor, 0);
}
