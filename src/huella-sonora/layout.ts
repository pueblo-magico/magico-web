import translations from './copy.json' with { type: 'json' };
import { normalizePageNavigation, type PageNavigationSettings } from '../../cms/page-layout-navigation.ts';

export const huellaPublicPath = '/retiros/huella-sonora';
export const huellaPilotSlug = 'payload-dev-rehearsal-01-huella-sonora';
export const huellaCopy = translations;

export const huellaSections = {
  hero: ['Portada', ''], sense: ['La experiencia', 'experiencia'], explore: ['Qué vas a explorar', 'aprender'],
  takeaways: ['Qué te llevás', ''], program: ['Programa', 'programa'], feel: ['Galería', ''],
  facilitator: ['Facilitador', 'facilitador'], place: ['El lugar', 'lugar'], stay: ['Estadía', 'estadia'],
  audience: ['Para quién', ''], investment: ['Inversión', 'inversion'], faq: ['Preguntas frecuentes', 'preguntas'], closing: ['Cierre', ''],
} as const;
export type HuellaSection = keyof typeof huellaSections;
export const huellaSectionOrder = Object.keys(huellaSections) as HuellaSection[];

type Photo = { src: string; w: number; h: number };
const photo = (src: string, w: number, h: number): Photo => ({ src, w, h });
const mountain = photo('/uploads/reforestacion/montana-hero.webp', 2048, 988);
const hall = photo('/uploads/yoga_salon.webp', 1920, 1280);
const photosBySlot = {
  hero: [photo('/exe.jpeg', 1248, 1248)], sense: [mountain], closing: [mountain],
  facilitator: [photo('/exefoto10.jpeg', 900, 1200)],
  explore: [photo('/exe4.jpeg', 857, 1280), photo('/exe3.jpeg', 853, 1280), photo('/exe6.jpeg', 853, 1280), photo('/exe5.jpeg', 1280, 853)],
  stay: [photo('/uploads/domos.webp', 1200, 800), photo('/uploads/propuestas/jesus-cordoba-gastronomia-v2.webp', 1200, 800), hall,
    photo('/uploads/bienestar-balance.webp', 1920, 1280)],
  feel: [1,2,3,4,5,6].map(n => photo(`/exefoto${n}.jpeg`, 1200, 900)),
  place: [photo('/uploads/campoentero.webp', 1920, 1080), mountain, photo('/uploads/sunset-rio-rio-real.webp', 1024, 1536), hall,
    photo('/uploads/refu.webp', 549, 366), photo('/uploads/domos_2.jpg', 1200, 800)],
} as const;
export const huellaImages = [...new Map(Object.values(photosBySlot).flatMap(items => [...items]).map(asset => [asset.src, asset])).values()];
const photoPaths = new Map(huellaImages.map(asset => [asset.src, asset]));
const titleFor = (field: string) => ({ title: 'Título', subtitle: 'Subtítulo', text: 'Texto', src: 'Imagen', imageAlt: 'Texto alternativo',
  q: 'Pregunta', a: 'Respuesta', href: 'Enlace', label: 'Etiqueta', practices: 'Prácticas', heading: 'Encabezado',
  kicker: 'Antetítulo', intro: 'Introducción', cta: 'Texto del botón' } as Record<string,string>)[field] ?? field;

type Field = { kind: 'text' | 'lines' | 'image' | 'link'; initial: string; label: string };
export type HuellaNode = { id: string; type: 'section' | 'card' | 'item'; props: Record<string,string>; children?: HuellaNode[] };
export type HuellaLayout = { version: 1; template: 'huella-sonora'; sections: HuellaNode[]; navigation?: PageNavigationSettings };
type Block = { id: string; type: HuellaNode['type']; group: string; title: string; fields: Record<string, Field>; children: Block[] };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function block(id: string, group: string, label: string, data: Record<string,unknown>, type: Block['type'], image?: Photo): Block {
  const children: Block[] = [];
  const fields: Record<string, Field> = {};
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string') fields[key] = { kind: key === 'href' ? 'link' : 'text', initial: value, label: titleFor(key) };
    else if (Array.isArray(value) && value.every(item => typeof item === 'string')) {
      fields[key] = { kind: 'lines', initial: value.join('\n'), label: titleFor(key) };
    } else if (Array.isArray(value) && value.every(record)) {
      const photos = id === 'explore' ? photosBySlot.explore : id === 'stay' ? photosBySlot.stay : [];
      value.forEach((item, i) => children.push(block(`${id}-${key}-${i+1}`, key, `${titleFor(key)} ${i+1}`, item,
        id === 'explore' || id === 'stay' ? 'card' : 'item', photos[i])));
    }
  }
  if (image) fields.src = { kind: 'image', initial: image.src, label: 'Imagen' };
  return { id, group, type, title: label, fields, children };
}

const roots = huellaSectionOrder.map(id => block(id, id, huellaSections[id][0], translations.es[id], 'section',
  id === 'hero' || id === 'sense' || id === 'facilitator' || id === 'closing' ? photosBySlot[id][0] : undefined));
export const huellaBlocks: Record<string, Block> = {};
function indexBlocks(items: Block[]) {
  for (const item of items) { huellaBlocks[item.id] = item; indexBlocks(item.children); }
}
indexBlocks(roots);

export function initialHuellaLayout(): HuellaLayout {
  const create = ({ id, type, fields, children }: Block): HuellaNode => ({ id, type,
    props: Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.initial])),
    ...(children.length ? { children: children.map(create) } : {}),
  });
  return { version: 1, template: 'huella-sonora', sections: roots.map(create) };
}

export const isHuellaLayout = (value: unknown) => record(value) && value.template === 'huella-sonora';
function safeLink(value: string) {
  if (/[\x00-\x20\x7f\\]/u.test(value) || value.startsWith('//')) return false;
  if (/^[#/]/u.test(value)) return true;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; }
  catch { return false; }
}

export function normalizeHuellaLayout(input: unknown): HuellaLayout {
  const invalid = () => new Error('Revisá los campos y las secciones de Huella Sonora.');
  if (!record(input) || input.version !== 1 || !isHuellaLayout(input)) throw invalid();
  function read(items: unknown, expected: Block[]): HuellaNode[] {
    if (!Array.isArray(items) || items.length !== expected.length) throw invalid();
    const byId = new Map(expected.map(item => [item.id, item]));
    return items.map(item => {
      const schema = record(item) && typeof item.id === 'string' ? byId.get(item.id) : undefined;
      if (!schema || !record(item) || item.type !== schema.type || !record(item.props) ||
        Object.keys(item.props).length !== Object.keys(schema.fields).length) throw invalid();
      byId.delete(schema.id);
      const props: Record<string,string> = {};
      for (const [key, field] of Object.entries(schema.fields)) {
        const value = item.props[key];
        if (typeof value !== 'string' || value.length > 6_000 || (field.kind === 'image' && !photoPaths.has(value)) ||
          (field.kind === 'link' && !safeLink(value))) throw new Error(`Revisá ${field.label.toLowerCase()} en ${schema.title}.`);
        props[key] = value;
      }
      const children = read(item.children ?? [], schema.children);
      return { id: schema.id, type: schema.type, props, ...(children.length ? { children } : {}) };
    });
  }
  const navigation = normalizePageNavigation(input.navigation);
  return { version: 1, template: 'huella-sonora', sections: read(input.sections, roots), ...(navigation ? { navigation } : {}) };
}

export function huellaView(layout?: HuellaLayout, language: 'es' | 'en' = 'es') {
  const nodes = layout?.sections ?? initialHuellaLayout().sections;
  const source = translations[layout ? 'es' : language];
  function copy(node: HuellaNode): Record<string,unknown> {
    const schema = huellaBlocks[node.id];
    const result = Object.fromEntries(Object.entries(node.props).filter(([key]) => key !== 'src').map(([key,value]) =>
      [key, schema.fields[key].kind === 'lines' ? value.split('\n').filter(Boolean) : value]));
    for (const child of node.children ?? []) {
      const key = huellaBlocks[child.id].group;
      ((result[key] ??= []) as unknown[]).push(copy(child));
    }
    return result;
  }
  const props = layout ? { ...source, ...Object.fromEntries(nodes.map(node => [node.id, copy(node)])) } as typeof source : source;
  const media = (section: keyof typeof photosBySlot) => {
    const node = nodes.find(item => item.id === section);
    if (node?.props.src) return [photoPaths.get(node.props.src)!];
    const children = node?.children?.filter(child => child.props.src);
    return children?.length ? children.map(child => photoPaths.get(child.props.src)!) : photosBySlot[section];
  };
  const order = nodes.map(node => node.id as HuellaSection);
  const navigation = { ...props.nav, pageTitle: props.hero.title, sections: order.flatMap(id => {
    const item = props.nav.sections.find(section => section.id === huellaSections[id][1]);
    return item ? [item] : [];
  }) };
  return { copy: props, media, order, navigation };
}

export function editHuellaLayout(input: unknown, changes: unknown) {
  const layout = normalizeHuellaLayout(input);
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > 30) throw new Error('Prepará entre 1 y 30 cambios.');
  function find(nodes: HuellaNode[], id: unknown, parent: string | null): { nodes: HuellaNode[]; index: number; parent: string | null } | undefined {
    for (const [index, node] of nodes.entries()) {
      if (node.id === id) return { nodes, index, parent };
      const found = node.children && find(node.children, id, node.id);
      if (found) return found;
    }
  }
  const summaries = changes.map(change => {
    if (!record(change)) throw new Error('Revisá el cambio propuesto.');
    const target = find(layout.sections, change.id, null);
    if (!target) throw new Error('Elegí un componente de Huella Sonora.');
    const node = target.nodes[target.index];
    const schema = huellaBlocks[node.id];
    if (change.op === 'set' && typeof change.property === 'string' && Object.hasOwn(schema.fields, change.property) && typeof change.value === 'string') {
      node.props[change.property] = change.value;
      return { label: `${schema.title} · ${schema.fields[change.property].label}`, after: change.value.slice(0, 180) };
    }
    if (change.op === 'move' && (change.parent ?? null) === target.parent && typeof change.index === 'number' &&
      Number.isInteger(change.index) && change.index >= 0 && change.index < target.nodes.length) {
      target.nodes.splice(target.index, 1);
      target.nodes.splice(change.index, 0, node);
      return { label: `Mover ${schema.title} a la posición ${change.index + 1}` };
    }
    throw new Error('Podés cambiar los campos o reordenar componentes dentro de su sección.');
  });
  return { layout: normalizeHuellaLayout(layout), changes: summaries };
}
