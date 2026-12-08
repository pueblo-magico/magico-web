import type { LayoutNode, PageLayout } from '../../cms/page-layout.ts';
import { payloadPath } from './paths.ts';

const mediaPrefix = payloadPath('/api/media/file/');
export const safeLayoutFilename = (filename: string) => /^[\w.-]+\.(?:jpe?g|png|webp|avif|gif)$/i.test(filename);

function mediaFields(layout: PageLayout, visit: (node: LayoutNode, field: 'src' | 'poster', filename: string) => void) {
  function scan(nodes: LayoutNode[]) {
    for (const node of nodes) {
      for (const field of ['src', 'poster'] as const) {
        const value = node.props[field];
        if (typeof value !== 'string' || !value.startsWith(mediaPrefix)) continue;
        const filename = value.slice(mediaPrefix.length);
        if (safeLayoutFilename(filename)) visit(node, field, filename);
      }
      scan(node.children ?? []);
    }
  }
  scan(layout.sections);
}

export function publicLayoutMedia(layout: PageLayout, slug: string) {
  mediaFields(layout, (node, field, filename) => {
    node.props[field] = payloadPath('/api/v1/published/cover/' + slug) + '?archivo=' + encodeURIComponent(filename);
  });
  return layout;
}

export function referencesLayoutMedia(layout: PageLayout, filename: string) {
  let referenced = false;
  mediaFields(layout, (_node, _field, candidate) => { referenced ||= candidate === filename; });
  return referenced;
}
