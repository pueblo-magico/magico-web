import type { PageNavigationSettings } from '../../cms/page-layout-navigation.ts';
import { layoutBrowserApi } from '../../cms/payload-shared-paths.ts';

export type Value = string | number | boolean;
export type FieldSpec = { label: string; kind: string; initial: Value; options?: readonly string[] };
export type BlockSpec = { label: string; container?: boolean; internal?: boolean; fields: Record<string, FieldSpec> };
export type Node = { id: string; type: string; props: Record<string, Value>; children?: Node[]; appearance?: number };
export type Layout = { version: 1; sections: Node[]; theme?: string; template?: string; navigation?: PageNavigationSettings };
export type Entry = { id: string; revision: number; hasLayout: boolean; previewUrl: string; publishedUrl?: string | null; layout: Layout };
export type Catalog = {
  components: Record<string, BlockSpec>;
  recipes: { id: string; kind: 'event' | 'proposal'; title: string }[];
  huella: { fields: Record<string, { title: string; fields: Record<string, FieldSpec> }>; images: string[] };
};
export type Media = { src: string; name: string };

export class BuilderRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function builderRequest<T>(action: string, data: object = {}, options: { signal?: AbortSignal; file?: File } = {}) {
  const response = await fetch(layoutBrowserApi + action, {
    method: 'POST', credentials: 'same-origin', signal: options.signal,
    headers: { 'Content-Type': options.file ? 'application/octet-stream' : 'application/json' },
    body: options.file ?? JSON.stringify(data),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new BuilderRequestError(response.status, result?.message ?? 'No pudimos completar la operación.');
  return result as T;
}

type Row = { node: Node; parent: Node | null; branch: Node[]; index: number; depth: number };
export function layoutRows(nodes: Node[], parent: Node | null = null, depth = 0): Row[] {
  return nodes.flatMap((node, index) => [
    { node, parent, branch: nodes, index, depth },
    ...layoutRows(node.children ?? [], node, depth + 1),
  ]);
}
