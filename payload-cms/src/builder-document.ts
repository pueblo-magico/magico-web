import type { Payload } from 'payload';
import { CmsError } from '../../cms/content.ts';
import type { PageLayout } from '../../cms/page-layout.ts';
import { applyLayoutOperations, checkedLayout } from '../../cms/page-layout-operations.ts';
import { editHuellaLayout, huellaPilotSlug, normalizeHuellaLayout } from './huella.ts';
import { validateEditorialSnapshot } from './editorial-snapshot.ts';
import { isRecord } from './staff-proof.ts';
import type { BuilderEditor, Kind } from './builder-drafts.ts';

type Field = { label: string; kind: 'text' | 'multiline' | 'date' | 'boolean' | 'select' | 'number' | 'json' | 'rows';
  column: string; max?: number; min?: number; required?: true; options?: string[]; row?: Record<string, Field> };
const text = (label: string, column: string, max: number, required?: true): Field => ({ label, column, kind: 'text', max, required });
const multiline = (label: string, column: string, max: number): Field => ({ ...text(label, column, max), kind: 'multiline' });
const choice = (label: string, column: string, options: string[]): Field => ({ label, column, kind: 'select', options });
const date = (label: string, column: string): Field => ({ label, column, kind: 'date' });
const json = (label: string, column: string): Field => ({ label, column, kind: 'json' });
const rows = (label: string, column: string, max: number, row: Record<string, Field>): Field => ({ label, column, max, row, kind: 'rows' });

const common = {
  title: text('Título de la página', 'title', 110, true), slug: text('Ruta', 'slug', 64, true),
  legacyId: text('ID del CMS anterior', 'legacy_id', 128), intro: multiline('Introducción', 'intro', 1800),
  cover: { label: 'ID de la imagen de la biblioteca', column: 'cover_id', kind: 'number', min: 1 },
  image: text('Enlace de portada', 'image', 2048), alt: text('Descripción de portada', 'alt', 180),
  sections: rows('Secciones de contenido', 'sections', 10, {
    title: text('Título', 'title', 95), text: multiline('Texto', 'text', 3200),
    image: text('Enlace de imagen', 'image', 2048), alt: text('Descripción de imagen', 'alt', 180),
  }),
} satisfies Record<string, Field>;

export const draftFields: Record<Kind, Record<string, Field>> = {
  event: { ...common, category: choice('Tipo', 'category', ['event', 'retreat', 'landing']), start: date('Fecha de inicio', 'start'),
    end: date('Fecha de fin', 'end'), location: text('Lugar', 'location', 220),
    showInAgenda: { label: 'Mostrar en la agenda', column: 'show_in_agenda', kind: 'boolean' },
    ctaLabel: text('Texto de inscripción', 'cta_label', 64), ctaUrl: text('Enlace de inscripción', 'cta_url', 500),
    hero: json('Portada avanzada', 'hero'), layoutSections: json('Diseño editorial avanzado', 'layout_sections'),
  },
  proposal: { ...common, client: text('Cliente o grupo', 'client', 180), dates: text('Fechas del encuentro', 'dates', 180),
    guests: text('Participantes', 'guests', 100), validThrough: date('Vigencia', 'valid_through'),
    currency: choice('Moneda', 'currency', ['ARS', 'USD']),
    lines: rows('Ítems de presupuesto', 'lines', 40, { label: text('Concepto', 'label', 160),
      quantity: { label: 'Cantidad', column: 'quantity', kind: 'number', min: 1 },
      amountMinor: { label: 'Importe en centavos', column: 'amount_minor', kind: 'number', min: 0 } }),
    includes: multiline('Servicios incluidos', 'includes', 3200), terms: multiline('Condiciones', 'terms', 3200),
    composer: json('Composición avanzada', 'composer'),
  },
};

const badField = (label: string) => new CmsError(400, `Revisá el campo «${label}».`, 'invalid_draft_field');
const rowId = /^[a-zA-Z0-9_-]{1,64}$/u;

function valueFor(field: Field, value: unknown): unknown {
  if (field.kind === 'rows') {
    if (!Array.isArray(value) || value.length > field.max!) throw badField(field.label);
    const ids = new Set<string>();
    const fields = field.row!;
    return value.map(item => {
      if (!isRecord(item) || Object.keys(item).some(key => key !== 'id' && !Object.hasOwn(fields, key))) throw badField(field.label);
      const id = item.id == null ? crypto.randomUUID() : String(item.id);
      if (!rowId.test(id) || ids.has(id)) throw badField(field.label);
      ids.add(id);
      return { id, ...Object.fromEntries(Object.entries(fields).map(([key, spec]) => [key, valueFor(spec, item[key] ?? (key === 'quantity' ? 1 : null))])) };
    });
  }
  if (field.kind === 'boolean') {
    if (typeof value !== 'boolean') throw badField(field.label);
    return value;
  }
  if (field.kind === 'select') {
    if (typeof value !== 'string' || !field.options?.includes(value)) throw badField(field.label);
    return value;
  }
  if (value === null || value === '') {
    if (field.required) throw badField(field.label);
    return null;
  }
  if (field.kind === 'number') {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < (field.min ?? 0)) throw badField(field.label);
    return value;
  }
  if (field.kind === 'json') {
    if (!(Array.isArray(value) || isRecord(value)) || JSON.stringify(value).length > 90_000) throw badField(field.label);
    return value;
  }
  if (typeof value !== 'string') throw badField(field.label);
  if (field.kind === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(value) || !Number.isFinite(Date.parse(value))
      || new Date(value).toISOString().slice(0, 10) !== value) throw badField(field.label);
    return value;
  }
  const result = value.trim();
  if (result.length > field.max! || (field.required && !result)) throw badField(field.label);
  return result || null;
}

export function editableDocument(kind: Kind, doc: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(draftFields[kind]).map(([name, field]) => {
    const value = doc[name];
    if (field.kind === 'rows') {
      const entries = Array.isArray(value) ? value.filter(isRecord) : [];
      return [name, entries.map(item => Object.fromEntries(['id', ...Object.keys(field.row!)].map(key => [key, item[key] ?? null])))];
    }
    if (field.kind === 'date') return [name, typeof value === 'string' ? value.slice(0, 10) : null];
    if (name === 'cover' && isRecord(value)) return [name, value.id ?? null];
    return [name, value ?? (field.kind === 'boolean' ? false : null)];
  }));
}

export type DocumentRow = Record<string, string | number | null>;
export type DocumentWrite = { columns: [string, string | number | null][]; sections?: DocumentRow[]; lines?: DocumentRow[] };

export function documentWrite(kind: Kind, fields: Record<string, unknown>): DocumentWrite {
  const change: DocumentWrite = { columns: [] };
  for (const [key, value] of Object.entries(fields)) {
    const spec = draftFields[kind][key]!;
    if (spec.kind === 'rows') {
      const names = spec.row!;
      const items = value as Record<string, string | number | null>[];
      const data = items.map(item => Object.fromEntries([['_uuid', item.id], ...Object.entries(names).map(([key, field]) => [field.column, item[key]])]));
      if (key === 'sections') change.sections = data;
      if (key === 'lines') change.lines = data;
      continue;
    }
    const stored = value === null ? null : spec.kind === 'date' ? `${value}T12:00:00.000Z`
      : spec.kind === 'json' ? JSON.stringify(value) : typeof value === 'boolean' ? Number(value) : value as string | number;
    change.columns.push([spec.column, stored]);
  }
  return change;
}

export async function prepareFullDraft(payload: Payload, user: BuilderEditor, kind: Kind, doc: Record<string, unknown>,
  beforeLayout: PageLayout | ReturnType<typeof normalizeHuellaLayout>, published: boolean, input: Record<string, unknown>) {
  const schema = draftFields[kind], raw = input.fields ?? {};
  if (!isRecord(raw) || Object.keys(raw).some(key => !Object.hasOwn(schema, key))) {
    throw new CmsError(400, 'Usá los campos editables de esta página.', 'invalid_draft_field');
  }
  if (input.layout !== undefined && input.operations !== undefined) {
    throw new CmsError(400, 'Enviá el diseño completo o las operaciones de componentes.', 'invalid_layout');
  }
  const before = editableDocument(kind, doc);
  const fixed = kind === 'event' && doc.slug === huellaPilotSlug;
  let fields = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, valueFor(schema[key]!, value)]));
  let layout = input.layout !== undefined ? input.layout : input.operations !== undefined
    ? (fixed ? editHuellaLayout(normalizeHuellaLayout(beforeLayout), input.operations).layout : applyLayoutOperations(checkedLayout(beforeLayout), input.operations)) : undefined;
  if (fixed) {
    if (layout !== undefined && Object.hasOwn(fields, 'layoutSections')) {
      throw new CmsError(400, 'Editá el diseño de Huella Sonora una sola vez en la propuesta.', 'invalid_layout');
    }
    if (layout !== undefined) fields.layoutSections = layout;
    layout = undefined;
  }
  const merged: Record<string, unknown> = { ...doc, ...fields, ...(layout !== undefined ? { pageLayout: layout } : {}) };
  if (fields.cover != null) {
    const cover = await payload.findByID({ collection: 'media', id: fields.cover as number, user, overrideAccess: false, disableErrors: true });
    if (!cover) throw badField(schema.cover!.label);
    merged.cover = cover;
  }
  const validated = await validateEditorialSnapshot(kind, merged, published ? doc : null, false);
  if (fixed && Object.hasOwn(fields, 'layoutSections')) fields.layoutSections = validated.native;
  if (layout !== undefined) layout = validated.layout ?? undefined;
  fields = Object.fromEntries(Object.entries(fields).filter(([key, value]) => JSON.stringify(before[key]) !== JSON.stringify(value)));
  const design = layout as PageLayout | undefined;
  const changes = Object.entries(fields).map(([key, after]) => ({ field: key, label: schema[key]!.label, before: before[key], after }));
  const updateLayout = design !== undefined && (doc.pageLayout == null || JSON.stringify(beforeLayout) !== JSON.stringify(design));
  return { fields, ...(updateLayout ? { layout: design } : {}), changes };
}
