import { APIError, ValidationError, type CollectionBeforeChangeHook, type CollectionBeforeOperationHook, type CollectionConfig, type Field } from 'payload';
import { CmsError } from '../../cms/content.ts';
import { bookingFor, verifyBookingOnPublish } from '../../cms/reservas-editorial.ts';
import { canPublish, canUseBuilder, editContent, readContent } from './access.ts';
import { eventContent, proposalContent, rehearsalSlug } from './content.ts';
import { payloadPath } from './paths.ts';
import { canPublishBuilderPages, rehearsalPrefix } from './runtime.ts';
import { huellaPilotSlug, isHuellaLayout, normalizeHuellaLayout } from '../../src/huella-sonora/layout.ts';
import { normalizeLayout } from '../../cms/page-layout.ts';
import { layoutAppearances } from '../../cms/page-layout-references.ts';

const dateField = (name: string, label: string): Field => ({ name, label, type: 'date', admin: { date: { pickerAppearance: 'dayOnly' } } });

const commonFields: Field[] = [
  { name: 'title', label: 'Título', type: 'text', required: true, maxLength: 110 },
  { name: 'slug', label: 'Ruta', type: 'text', required: true, unique: true, admin: { description: `Usá el prefijo ${rehearsalPrefix}.` },
    validate: (value: unknown) => rehearsalSlug(value) || `Ingresá una ruta válida que empiece con ${rehearsalPrefix}.` },
  { name: 'legacyId', label: 'ID del CMS anterior', type: 'text', unique: true,
    admin: { position: 'sidebar', description: 'Opcional. Conserva el identificador original al importar.' } },
  { name: 'intro', label: 'Introducción', type: 'textarea', maxLength: 1800 },
  { name: 'cover', label: 'Portada de la biblioteca', type: 'upload', relationTo: 'media' },
  { name: 'image', label: 'Enlace de portada', type: 'text', maxLength: 2048 },
  { name: 'alt', label: 'Descripción de portada', type: 'text', maxLength: 180 },
  { name: 'pageLayout', label: 'Diseño del constructor', type: 'json', admin: { hidden: true }, access: {
    create: ({ req }) => req.context?.nativeBuilderCreate === true, update: () => false,
  } },
  { name: 'builderOperation', type: 'text', admin: { hidden: true }, access: {
    read: () => false, create: ({ req }) => req.context?.nativeBuilderCreate === true, update: () => false,
  } },
  { name: 'sections', label: 'Secciones de contenido', type: 'array', maxRows: 10, fields: [
    { name: 'title', label: 'Título', type: 'text', maxLength: 95 },
    { name: 'text', label: 'Texto', type: 'textarea', maxLength: 3200 },
    { name: 'image', label: 'Enlace de imagen', type: 'text', maxLength: 2048 },
    { name: 'alt', label: 'Descripción de imagen', type: 'text', maxLength: 180 },
  ] },
];

const guardPublication: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  const options = args as { draft?: boolean; data?: { _status?: string }; unpublishAllLocales?: boolean };
  if (['create', 'update', 'updateByID'].includes(operation)
    && (options.draft !== true || options.data?._status === 'published' || options.unpublishAllLocales) && !canPublish(req.user)) {
    throw new APIError('Tu cuenta puede guardar borradores. Pedí a una persona con permiso de publicación que confirme el cambio.', 403);
  }
  if (operation === 'restoreVersion' && !canPublish(req.user)) throw new APIError('No tenés permiso para restaurar versiones.', 403);
  return args;
};

function validateContent(collection: 'experiences' | 'proposals', kind: 'event' | 'proposal'): CollectionBeforeChangeHook {
  return async ({ data, originalDoc, req }) => {
    const candidate = { ...originalDoc, ...data };
    if (!rehearsalSlug(candidate.slug)) throw new APIError(`La ruta debe usar el prefijo ${rehearsalPrefix}.`, 400);
    // Payload supplies the latest version as originalDoc, which can be a draft over a public page.
    const persisted = originalDoc?.id == null ? null : await req.payload.findByID({
      collection, id: originalDoc.id, draft: false, depth: 0, overrideAccess: true, disableErrors: true, req,
    });
    const published = persisted?._status === 'published' ? persisted : null;
    if (published && candidate.slug !== published.slug) {
      throw new APIError('Retirá la publicación antes de cambiar la ruta.', 409);
    }
    if (kind === 'event' && candidate.cover && typeof candidate.cover !== 'object') {
      candidate.cover = await req.payload.findByID({ collection: 'media', id: candidate.cover, depth: 0, overrideAccess: false, user: req.user });
    }
    const publishing = data._status === 'published';
    try {
      const layout = candidate.pageLayout == null ? null : normalizeLayout(candidate.pageLayout, layoutAppearances.length);
      const huella = kind === 'event' && candidate.slug === huellaPilotSlug;
      if (publishing && (layout || huella) && (!canPublish(req.user) || !canPublishBuilderPages())) {
        throw new APIError('Se necesita permiso de publicación en el piloto DEV.', 403);
      }
      if (layout) {
        if (candidate.slug === huellaPilotSlug) throw new APIError('Huella Sonora usa su propio diseño en Payload.', 400);
        if (publishing && !layout.sections.some(section => section.children?.length || section.props.title)) {
          throw new APIError('Agregá contenido al diseño antes de publicar.', 400);
        }
        if (Object.hasOwn(data, 'pageLayout') || publishing) data.pageLayout = layout;
      }
      if (kind === 'event') {
        if (huella) {
          const native = normalizeHuellaLayout(candidate.layoutSections);
          if (publishing && !native.sections.find(section => section.id === 'hero')?.props.title?.trim()) {
            throw new APIError('Escribí el título de la portada antes de publicar.', 400);
          }
          data.layoutSections = native;
        } else if (isHuellaLayout(candidate.layoutSections)) throw new APIError('Este diseño corresponde al borrador de prueba de Huella Sonora.', 400);
        // Huella supplies its own calls to action. Calendar metadata applies to the standard event renderer.
        const content = eventContent(huella ? { ...candidate, category: 'landing' } : candidate,
          { publishing: publishing && (!layout || (candidate.category !== 'landing' && candidate.showInAgenda !== false)) });
        const env = { RESERVAS_PUBLIC_ORIGIN: process.env.RESERVAS_PUBLIC_ORIGIN };
        if (publishing) await verifyBookingOnPublish(content, env, published ? eventContent({ ...published }) : undefined);
        else bookingFor(content, env);
      } else proposalContent(candidate, publishing && !layout);
    } catch (error) {
      if (error instanceof APIError) throw error;
      if (error instanceof CmsError && error.fields) {
        throw new ValidationError({ req, errors: Object.entries(error.fields).map(([path, message]) => ({
          path: kind === 'event' && candidate.layoutSections != null ? path.replace(/^sections(?=\.)/, 'layoutSections') : path, message,
        })) });
      }
      throw new APIError(error instanceof Error ? error.message : 'Revisá los datos del contenido.', 400);
    }
    return { ...data, ...(req.context?.nativeBuilderCreate === true ? {} : { builderOperation: null }), lastEditedBy: req.user?.id };
  };
}

function editorialCollection(slug: 'experiences' | 'proposals', kind: 'event' | 'proposal', fields: Field[]): CollectionConfig {
  const label = kind === 'event' ? 'Eventos y retiros' : 'Presupuestos';
  return {
    slug, labels: { singular: kind === 'event' ? 'Experiencia' : 'Presupuesto', plural: label },
    admin: { useAsTitle: 'title', defaultColumns: ['title', 'slug', '_status', 'updatedAt'],
      components: { views: { edit: { design: {
        Component: '/BuilderTab', path: '/diseno',
        tab: { href: '/diseno', label: 'Diseño', order: 200, condition: ({ req }) => canUseBuilder(req.user) },
      } } } },
      preview: doc => doc.id == null ? null : payloadPath(`/vista-previa/${slug}/${encodeURIComponent(String(doc.id))}`) },
    access: { read: readContent, readVersions: readContent, create: editContent, update: editContent,
      delete: ({ req }) => canPublish(req.user) },
    versions: { drafts: true, maxPerDoc: 25 },
    hooks: { beforeOperation: [guardPublication], beforeChange: [validateContent(slug, kind)] },
    fields: [...commonFields, ...fields,
      { name: 'nativePageBuilder', type: 'ui', admin: { disableListColumn: true, components: { Field: '/NativeBuilderField' } } },
      { name: 'lastEditedBy', label: 'Última edición', type: 'relationship', relationTo: 'users', admin: { readOnly: true } },
    ],
  };
}

export const Experiences = editorialCollection('experiences', 'event', [
  { name: 'category', label: 'Tipo', type: 'select', defaultValue: 'event', required: true, options: [
    { label: 'Evento', value: 'event' }, { label: 'Retiro', value: 'retreat' }, { label: 'Landing', value: 'landing' },
  ] },
  dateField('start', 'Fecha de inicio'), dateField('end', 'Fecha de fin'),
  { name: 'location', label: 'Lugar', type: 'text', maxLength: 220 },
  { name: 'showInAgenda', label: 'Mostrar en la agenda', type: 'checkbox', defaultValue: true },
  { name: 'ctaLabel', label: 'Texto del botón de inscripción', type: 'text', maxLength: 64 },
  { name: 'ctaUrl', label: 'Enlace de inscripción', type: 'text', maxLength: 500 },
  { name: 'hero', label: 'Portada avanzada (JSON)', type: 'json', admin: { description: 'Opcional. Conserva la configuración de portadas importadas.' } },
  { name: 'layoutSections', label: 'Diseño de página', type: 'json', admin: { components: { Field: '/NativeBuilderField#AdvancedEventLayoutField' },
    description: 'Diseño editorial de la página.' } },
]);

export const Proposals = editorialCollection('proposals', 'proposal', [
  { name: 'client', label: 'Cliente o grupo', type: 'text', maxLength: 180 },
  { name: 'dates', label: 'Fechas del encuentro', type: 'text', maxLength: 180 },
  { name: 'guests', label: 'Participantes', type: 'text', maxLength: 100 },
  dateField('validThrough', 'Vigencia'),
  { name: 'currency', label: 'Moneda', type: 'select', defaultValue: 'ARS', options: ['ARS', 'USD'] },
  { name: 'lines', label: 'Ítems', type: 'array', maxRows: 40, fields: [
    { name: 'label', label: 'Concepto', type: 'text', maxLength: 160 },
    { name: 'quantity', label: 'Cantidad', type: 'number', min: 1, defaultValue: 1 },
    { name: 'amountMinor', label: 'Importe en centavos', type: 'number', min: 0 },
  ] },
  { name: 'includes', label: 'Servicios incluidos', type: 'textarea', maxLength: 3200 },
  { name: 'terms', label: 'Condiciones', type: 'textarea', maxLength: 3200 },
  { name: 'composer', label: 'Composición avanzada (JSON)', type: 'json', admin: { description: 'Opcional. Conserva las plantillas y los bloques de los presupuestos importados.' } },
]);

export const Media: CollectionConfig = {
  slug: 'media', labels: { singular: 'Imagen', plural: 'Biblioteca de imágenes' },
  access: { read: readContent, create: editContent, update: () => false, delete: () => false },
  upload: { mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'] },
  fields: [{ name: 'alt', label: 'Descripción de la imagen', type: 'text', required: true, maxLength: 180 }],
};
