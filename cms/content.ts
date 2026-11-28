export type Kind = 'event' | 'proposal';

export type Section = { title: string; text: string; image: string; alt: string };
export type Line = { label: string; quantity: number; amountMinor: number };

type Common = { title: string; intro: string; image: string; alt: string; sections: Section[] };
export type EventContent = Common & {
  kind: 'event'; start: string; end: string; location: string; showInAgenda: boolean;
  ctaLabel: string; ctaUrl: string;
};
export type ProposalContent = Common & {
  kind: 'proposal'; client: string; dates: string; guests: string; validThrough: string;
  currency: 'ARS' | 'USD'; lines: Line[]; includes: string; terms: string;
};
export type Content = EventContent | ProposalContent;

export class CmsError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message); this.status = status; this.code = code;
  }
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
  if (typeof value !== 'string' || value.length > max) {
    throw new CmsError(400, label + ': máximo ' + max + ' caracteres.');
  }
  return value.trim();
}

export function parseKind(value: unknown): Kind {
  if (value === 'event' || value === 'proposal') return value;
  throw new CmsError(400, 'Elegí Evento o Presupuesto.');
}

export function parseSlug(value: unknown) {
  const slug = field(value, 64, 'Identificador');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new CmsError(400, 'El identificador solo admite letras minúsculas, números y guiones.');
  }
  return slug;
}

function url(value: unknown, label: string, localOnly = false): string {
  const raw = field(value, 500, label);
  if (!raw) return '';
  if (/^\/uploads\/[a-z0-9_.% ()/-]+$/i.test(raw)
    && !raw.split('/').some(part => part === '..' || part === '.')
    && !/%(?:00|2e|2f|5c|25)/i.test(raw)) return raw;
  if (!localOnly && !/[\u0000-\u0020\u007f\\]/.test(raw)) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return parsed.href;
    } catch { /* report a field error below */ }
  }
  throw new CmsError(400, label + (localOnly ? ': usá una imagen de /uploads/.' : ': usá una URL HTTPS o una imagen de /uploads/.'));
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
  if (!Array.isArray(value) || value.length > max) throw new CmsError(400, label + ': máximo ' + max + '.');
  return value;
}

export function normalize(kind: Kind, input: unknown): Content {
  const v = object(input);
  const localOnly = kind === 'proposal';
  const base = {
    title: field(v.title, 110, 'Título'),
    intro: field(v.intro, 1800, 'Introducción'),
    image: url(v.image, 'Imagen de portada', localOnly),
    alt: field(v.alt, 180, 'Descripción de imagen'),
    sections: readList(v.sections, 10, 'Secciones').map(entry => {
      const s = object(entry);
      return {
        title: field(s.title, 95, 'Título de sección'), text: field(s.text, 3200, 'Texto de sección'),
        image: url(s.image, 'Imagen de sección', localOnly), alt: field(s.alt, 180, 'Descripción de imagen'),
      };
    }),
  };
  if (kind === 'event') {
    const start = dateField(v.start, 'Inicio');
    const end = dateField(v.end, 'Fin');
    if (start && end && end < start) throw new CmsError(400, 'El fin no puede ser anterior al inicio.');
    const ctaUrl = url(v.ctaUrl, 'Enlace de inscripción');
    if (ctaUrl && !ctaUrl.startsWith('https://')) throw new CmsError(400, 'El enlace de inscripción debe ser HTTPS.');
    return {
      ...base, kind, start, end, location: field(v.location, 220, 'Lugar'),
      showInAgenda: v.showInAgenda !== false, ctaLabel: field(v.ctaLabel, 64, 'Texto del botón'), ctaUrl,
    };
  }
  if (v.currency != null && v.currency !== 'ARS' && v.currency !== 'USD') {
    throw new CmsError(400, 'Elegí ARS o USD.');
  }
  return {
    ...base, kind, currency: v.currency === 'USD' ? 'USD' : 'ARS',
    client: field(v.client, 180, 'Cliente o grupo'),
    dates: field(v.dates, 180, 'Fechas del encuentro'),
    guests: field(v.guests, 100, 'Cantidad de personas'),
    validThrough: dateField(v.validThrough, 'Vigencia'),
    includes: field(v.includes, 3200, 'Incluye'),
    terms: field(v.terms, 3200, 'Condiciones'),
    lines: readList(v.lines, 40, 'Ítems').map(entry => {
      const line = object(entry);
      if (typeof line.quantity !== 'number' || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 10000
        || typeof line.amountMinor !== 'number' || !Number.isSafeInteger(line.amountMinor)
        || line.amountMinor < 0 || line.amountMinor > 1_000_000_000) {
        throw new CmsError(400, 'Revisá la cantidad y el importe unitario de los ítems.');
      }
      return { label: field(line.label, 160, 'Concepto'), quantity: line.quantity, amountMinor: line.amountMinor };
    }),
  };
}

export function publishable(content: Content, today = cordobaDay()) {
  if (!content.title || !content.intro) throw new CmsError(400, 'Completá el título y la introducción.');
  if ((content.image && !content.alt) || content.sections.some(s => s.image && !s.alt)) {
    throw new CmsError(400, 'Agregá una descripción a cada imagen.');
  }
  if (content.sections.some(s => !s.title || (!s.text && !s.image))) {
    throw new CmsError(400, 'Cada sección necesita título y texto o imagen.');
  }
  if (content.kind === 'event') {
    if (!content.start || !content.location || !content.ctaLabel || !content.ctaUrl) {
      throw new CmsError(400, 'Completá el inicio, lugar y botón de inscripción.');
    }
    if (content.showInAgenda && !content.image) throw new CmsError(400, 'Agregá una portada para mostrar el evento en la agenda.');
  } else if (!content.client || !content.validThrough || content.validThrough < today
    || !content.lines.length || content.lines.some(l => !l.label)) {
    throw new CmsError(400, 'Completá el cliente, una vigencia actual y al menos un ítem con concepto.');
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
