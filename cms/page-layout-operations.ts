import { CmsError } from './content.ts';
import { layoutCatalog, normalizeLayout, type LayoutNode, type PageLayout } from './page-layout.ts';
import { layoutAppearances } from './page-layout-references.ts';

const invalid = (message: string) => new CmsError(400, message, 'invalid_layout');
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

export function checkedLayout(value: unknown): PageLayout {
  try { return normalizeLayout(value, layoutAppearances.length); }
  catch (error) { throw invalid((error as Error).message); }
}

function locate(nodes: LayoutNode[], id: unknown): { node: LayoutNode; nodes: LayoutNode[]; index: number } | undefined {
  for (const [index, node] of nodes.entries()) {
    if (node.id === id) return { node, nodes, index };
    const match = node.children && locate(node.children, id);
    if (match) return match;
  }
}

function container(layout: PageLayout, id: unknown) {
  if (id === null || id === undefined) return layout.sections;
  const found = locate(layout.sections, id);
  if (!found || !('container' in layoutCatalog[found.node.type])) throw invalid('Elegí una sección o un componente que admita contenido.');
  return found.node.children ??= [];
}

function insert(nodes: LayoutNode[], node: LayoutNode, index: unknown) {
  if (index === undefined) nodes.push(node);
  else if (typeof index === 'number' && Number.isSafeInteger(index) && index >= 0 && index <= nodes.length) nodes.splice(index, 0, node);
  else throw invalid('Revisá la posición del componente.');
}

function newBlock(value: unknown, level = 0): LayoutNode {
  if (!record(value) || level > 18 || 'appearance' in value || !Object.hasOwn(layoutCatalog, String(value.type))
    || 'internal' in layoutCatalog[value.type as keyof typeof layoutCatalog] || (value.children !== undefined && !Array.isArray(value.children))) {
    throw invalid('Elegí componentes del catálogo para la nueva sección.');
  }
  return { id: value.id ?? crypto.randomUUID(), type: value.type, props: value.props ?? {},
    ...(Array.isArray(value.children) ? { children: value.children.map(child => newBlock(child, level + 1)) } : {}) } as LayoutNode;
}

export function applyLayoutOperations(original: PageLayout, operations: unknown) {
  if (!Array.isArray(operations) || operations.length < 1 || operations.length > 30) throw invalid('Prepará entre 1 y 30 cambios por vez.');
  let layout = checkedLayout(original);
  for (const change of operations) {
    if (!record(change)) throw invalid('Revisá los cambios del borrador.');
    if (change.op === 'add') {
      const target = container(layout, change.parent);
      insert(target, newBlock(change.block), change.index);
    } else {
      const source = locate(layout.sections, change.id);
      if (!source) throw invalid('Ese componente no está en el borrador actual.');
      const { node, index, nodes } = source;
      if (change.op === 'set' && typeof change.property === 'string' && Object.hasOwn(layoutCatalog[node.type].fields, change.property)) {
        node.props[change.property] = change.value as LayoutNode['props'][string];
      } else if (change.op === 'remove') nodes.splice(index, 1);
      else if (change.op === 'move') {
        if (node.id === change.parent || locate(node.children ?? [], change.parent)) throw invalid('Un componente no puede moverse dentro de sí mismo.');
        const target = container(layout, change.parent);
        nodes.splice(index, 1);
        insert(target, node, change.index);
      } else throw invalid('La operación o la propiedad no existe en el catálogo.');
    }
    layout = checkedLayout(layout);
  }
  return layout;
}

export function summarizeChanges(before: PageLayout, after: PageLayout, operations: unknown) {
  return (operations as Record<string, unknown>[]).slice(0, 6).map(change => {
    if (change.op === 'add') {
      const type = (change.block as Record<string, unknown>).type as keyof typeof layoutCatalog;
      return { label: 'Agregar ' + layoutCatalog[type].label };
    }
    const previous = locate(before.sections, change.id)?.node;
    const next = locate(after.sections, change.id)?.node;
    const definition = previous ? layoutCatalog[previous.type] : next ? layoutCatalog[next.type] : undefined;
    if (change.op === 'set' && typeof change.property === 'string' && definition) {
      const field = (definition.fields as Record<string, { label: string }>)[change.property];
      return { label: `${definition.label} · ${field.label}`, after: String(next?.props[change.property] ?? '').slice(0, 180) };
    }
    return { label: (change.op === 'move' ? 'Mover ' : 'Quitar ') + (definition?.label ?? 'componente') };
  });
}
