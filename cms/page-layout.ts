import { normalizePageNavigation, type PageNavigationSettings } from './page-layout-navigation.ts';

type Value = string | number | boolean;
type Field = { label: string; kind: 'text' | 'rich' | 'image' | 'link' | 'video' | 'select' | 'number' | 'flag';
  initial: Value; options?: readonly string[] };
const text = (label: string, initial = ''): Field => ({ label, kind: 'text', initial });
const rich = (label = 'Texto'): Field => ({ label, kind: 'rich', initial: '' });
const image = (label = 'Imagen'): Field => ({ label, kind: 'image', initial: '' });
const link = (label = 'Destino'): Field => ({ label, kind: 'link', initial: '' });
const choice = (label: string, initial: string, options: readonly string[]): Field => ({ label, kind: 'select', initial, options });
const flag = (label: string, initial = false): Field => ({ label, kind: 'flag', initial });
const number = (label: string, initial: number): Field => ({ label, kind: 'number', initial });
const surface = choice('Color', 'default', ['default', 'muted', 'inverse', 'gold', 'earth']);
const spacing = choice('Espaciado', 'md', ['sm', 'md', 'lg']);
const width = choice('Ancho', 'default', ['default', 'narrow', 'wide', 'full']);
const title = text('Título');
const alt = text('Texto alternativo');
const description = rich('Descripción');
const anchor = text('Ancla');
const amount = text('Importe');
const currency = choice('Moneda', 'ARS', ['ARS', 'USD']);
const catalogue = <T extends Record<string, {label: string; container?: true; internal?: true; fields: Record<string, Field>}>>(value: T) => value;

export const layoutCatalog = catalogue({
  section: { label: 'Sección', container: true, fields: { title, anchor, navLabel: text('Etiqueta del menú'),
    showInNav: flag('Mostrar en el menú'), tone: surface, width, spacing } },
  hero: { label: 'Portada', container: true, fields: { title, eyebrow: text('Antetítulo'), description,
    src: image('Fondo'), alt, layout: choice('Altura', 'screen', ['screen', 'compact']), tone: surface } },
  stack: { label: 'Pila', container: true, fields: { spacing } },
  grid: { label: 'Columnas', container: true, fields: { columns: choice('Columnas', '2', ['1','2','3','4']), spacing } },
  card: { label: 'Tarjeta', container: true, fields: { title, description, src: image(), alt, tone: surface,
    variant: choice('Variante', 'default', ['default','outlined','elevated']) } },
  sectionHeader: { label: 'Encabezado de sección', container: true, fields: { title, eyebrow: text('Antetítulo'), description,
    alignment: choice('Alineación', 'start', ['start','center']), layout: choice('Disposición', 'stack', ['stack','split']) } },
  heading: { label: 'Título', container: true, fields: { text: text('Título'), level: choice('Nivel', '2', ['1','2','3','4','5','6']) } },
  richText: { label: 'Texto enriquecido', container: true, fields: { text: rich() } },
  image: { label: 'Imagen', fields: { src: image(), alt, caption: text('Epígrafe'),
    crop: choice('Encuadre', 'original', ['original','landscape','square','portrait']) } },
  gallery: { label: 'Galería', container: true, fields: { title, layout: choice('Disposición', 'grid', ['grid','rail','mosaic']) } },
  video: { label: 'Video externo', fields: { url: { label: 'URL de YouTube, Vimeo o MP4', kind: 'video', initial: '' },
    title, poster: image('Imagen de portada'), caption: text('Epígrafe') } },
  button: { label: 'Botón', container: true, fields: { label: text('Texto del botón', 'Consultar'), href: link(),
    variant: choice('Estilo', 'primary', ['primary','secondary','accent','ghost']), size: choice('Tamaño','md',['sm','md','lg']),
    shape: choice('Forma','pill',['pill','rounded']) } },
  badge: { label: 'Etiqueta', fields: { label: text('Etiqueta'), tone: choice('Variante','neutral',['neutral','accent','success','outline']) } },
  tabs: { label: 'Pestañas', container: true, fields: { title, orientation: choice('Orientación','horizontal',['horizontal','vertical']) } },
  panel: { label: 'Panel / pregunta', container: true, fields: { label: text('Nombre o pregunta'), open: flag('Expandido') } },
  faq: { label: 'Preguntas frecuentes', container: true, fields: { title: text('Título', 'Preguntas frecuentes'), single: flag('Abrir una pregunta a la vez', true) } },
  list: { label: 'Lista', container: true, fields: { ordered: flag('Numerada'), title } },
  listItem: { label: 'Elemento de lista', container: true, fields: { text: rich(), icon: text('Ícono') } },
  itinerary: { label: 'Agenda / Itinerario', container: true, fields: { title: text('Título','Programa'), layout: choice('Disposición','stack',['stack','tabs']) } },
  day: { label: 'Día / actividad', container: true, fields: { label: text('Día u horario'), title, description, src: image(), alt } },
  profile: { label: 'Artista / Facilitador', container: true, fields: { name: text('Nombre'), role: text('Rol'), description, src: image('Retrato'), alt, href: link('Perfil') } },
  testimonial: { label: 'Testimonio', container: true, fields: { author: text('Autor'), quote: rich('Testimonio'), src: image('Retrato'), alt,
    video: { label:'Video',kind:'video',initial:'' } } },
  prices: { label: 'Precios / Formas de pago', container: true, fields: { title: text('Título','Inversión'), source: choice('Origen','manual',['manual','reservas']), showPaymentPlans: flag('Mostrar planes de pago', true),
    bookingUrl: link('Oferta Reservas'), placement: choice('Servicios y pagos','individual',['individual','below','summary']), description } },
  offer: { label: 'Opción de precio', container: true, fields: { title, currency, amount, regular: text('Precio regular'), deposit: text('Seña'),
    balance: text('Saldo'), installments: text('Cuotas'), expiry: text('Vencimiento de la oferta'), quota: number('Cupo anunciado',0),
    unit: text('Unidad','por persona'), includes: rich('Incluye'), excludes: rich('No incluye'), description,
    featured: flag('Destacada') } },
  validity: { label: 'Vigencia comercial', fields: { title: text('Título','Vigencia'), text: rich('Vigencia y condiciones') } },
  place: { label: 'Lugar', container: true, fields: { title: text('Lugar','Pueblo Mágico'), description, href: link('Cómo llegar') } },
  facts: { label: 'Datos clave', container: true, fields: { title } },
  fact: { label: 'Dato', fields: { label: text('Etiqueta'), value: text('Valor') } },
  notice: { label: 'Aviso', container: true, fields: { title, description, tone: surface } },
  // Imported typography, icons and semantic wrappers retain their preset appearance.
  reference: { label: 'Detalle de plantilla', container: true, internal: true, fields: {} },
  fragment: { label: 'Texto en línea', internal: true, fields: { text: rich() } },
  decoration: { label: 'Ícono / detalle visual', internal: true, fields: {} },
});

export type LayoutType = keyof typeof layoutCatalog;
export type LayoutNode = { id: string; type: LayoutType; appearance?: number; props: Record<string, Value>; children?: LayoutNode[] };
const layoutThemes = [
  'magico', 'festival', 'huella', 'retreat', 'colibri', 'brote', 'familion', 'despertar', 'ciclo-vital-femenino',
  'achala-viva', 'vuelo-del-condor', 'gondorbows', 'inti-raymi', 'pachamama-fest', 'killa-raymi', 'alma-de-lobo', 'sunset-y-rio',
] as const;
export type PageLayout = { version: 1; theme: (typeof layoutThemes)[number]; sections: LayoutNode[]; navigation?: PageNavigationSettings };
const themes = new Set<string>(layoutThemes);
const own = (obj: object, key: string) => Object.hasOwn(obj, key);
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const localMedia = /^\/(?:uploads\/|assets\/|payload-dev\/(?:admin\/constructor-medios\/|api\/(?:media\/file\/|v1\/published\/cover\/))|[^/]+\.(?:avif|gif|jpe?g|png|webp|svg)$)/i;

export function layoutLink(value: string) {
  if (!value || /[\x00-\x20\x7f\\]/u.test(value)) return '';
  if (/^#[\p{L}\p{N}-]+$/u.test(value) || (value.startsWith('/') && !value.startsWith('//'))) return value;
  try { return new URL(value).protocol === 'https:' && !new URL(value).username && !new URL(value).password ? value : ''; }
  catch { return ''; }
}

const referenceMedia = new Map([
  ['https://images.unsplash.com', /^\/photo-[\w-]+$/u],
  ['https://soma-consciente.com', /^\/media\/team\/[\w-]+\.(?:avif|jpe?g|png|webp)$/iu],
]);
export const referenceImageOrigins = [...referenceMedia.keys()];

export function layoutImage(value: string) {
  if (!layoutLink(value)) return '';
  if (localMedia.test(value) && !value.split('/').some(part => part === '.' || part === '..')
    && !/%(?:00|2e|2f|5c|25)/i.test(value)) return value;
  if (!value.startsWith('https://')) return '';
  const url = new URL(value);
  return referenceMedia.get(url.origin)?.test(url.pathname) && !url.hash ? value : '';
}

export function layoutVideo(value: string): { url: string; file: boolean } | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    const segments = url.pathname.split('/').filter(Boolean);
    if (['youtu.be','www.youtube.com','youtube.com','www.youtube-nocookie.com','m.youtube.com'].includes(url.hostname)) {
      const id = url.hostname === 'youtu.be' ? segments[0] : url.searchParams.get('v') || (['embed','shorts'].includes(segments[0]) ? segments[1] : '');
      return id && /^[\w-]{11}$/.test(id) ? { url: 'https://www.youtube-nocookie.com/embed/' + id, file: false } : null;
    }
    if (['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(url.hostname)) {
      const id = segments.at(-1);
      return id && /^\d{5,12}$/.test(id) ? { url: 'https://player.vimeo.com/video/' + id, file: false } : null;
    }
    return /\.mp4$/i.test(url.pathname) ? { url: url.href, file: true } : null;
  } catch { return null; }
}

export function normalizeLayout(value: unknown, appearanceCount: number): PageLayout {
  if (!record(value) || value.version !== 1 || typeof value.theme !== 'string' || !themes.has(value.theme) ||
    !Array.isArray(value.sections) || value.sections.length > 48) throw new Error('La página necesita una lista de secciones válida.');
  const ids = new Set<string>();
  const anchors = new Set<string>();
  function parse(input: unknown, level: number, root = false): LayoutNode {
    if (!record(input) || typeof input.id !== 'string' || !/^[\w-]{1,64}$/.test(input.id) || ids.has(input.id)
      || ids.size >= 1800 || level > 18 || typeof input.type !== 'string' || !own(layoutCatalog, input.type)) {
      throw new Error('Encontramos un componente duplicado, desconocido o demasiado anidado.');
    }
    const id = input.id;
    const type = input.type as LayoutType;
    if (root && type !== 'section') throw new Error('Los componentes principales de la página deben ser secciones.');
    ids.add(id);
    const definition = layoutCatalog[type];
    const props: Record<string, Value> = {};
    const submitted = input.props ?? {};
    if (!record(submitted) || Object.keys(submitted).some(key => !own(definition.fields, key))) throw new Error('Un componente tiene propiedades desconocidas.');
    for (const [key, val] of Object.entries(submitted)) {
      const field = (definition.fields as Record<string, Field>)[key]!;
      if (field.kind === 'flag' ? typeof val !== 'boolean' : field.kind === 'number' ? typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0 || val > 1_000_000
        : typeof val !== 'string' || val.length > (field.kind === 'rich' ? 6000 : 1024) ||
          !!(field.options && !field.options.includes(val)) ||
          !!(val && ((field.kind === 'link' && !layoutLink(val)) || (field.kind === 'image' && !layoutImage(val)) || (field.kind === 'video' && !layoutVideo(val))))) {
        throw new Error('Revisá «' + field.label + '» en ' + definition.label + '.');
      }
      props[key] = val as Value;
    }
    if (typeof props.anchor === 'string' && props.anchor) {
      if (!/^[\p{L}\p{N}-]+$/u.test(props.anchor) || anchors.has(props.anchor)) throw new Error('Elegí un ancla única para cada sección.');
      anchors.add(props.anchor);
    }
    let appearance: number | undefined;
    if (input.appearance !== undefined) {
      if (typeof input.appearance !== 'number' || !Number.isInteger(input.appearance)
        || input.appearance < 0 || input.appearance >= appearanceCount) throw new Error('El estilo de referencia no existe.');
      appearance = input.appearance;
    }
    if (('internal' in definition) && type !== 'fragment' && appearance === undefined) throw new Error('El detalle de plantilla necesita un estilo de referencia.');
    const children = input.children ?? [];
    if (!Array.isArray(children) || children.length > 180 || (children.length && !('container' in definition))) {
      throw new Error('Este componente no admite esa lista de elementos.');
    }
    return { id, type, props, ...(appearance !== undefined ? { appearance } : {}),
      ...(children.length ? { children: children.map(child => parse(child, level + 1)) } : {}) };
  }
  const navigation = normalizePageNavigation(value.navigation);
  return { version: 1, theme: value.theme as PageLayout['theme'], sections: value.sections.map(node => parse(node, 0, true)),
    ...(navigation ? { navigation } : {}) };
}
