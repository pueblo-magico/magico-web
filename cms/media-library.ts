import { CmsError } from './content.ts';
import type { Env } from './store.ts';

const searchable = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export async function listMedia(env: Env, input: Record<string, unknown>, requestUrl: string) {
  const { query = '', offset = 0, limit = 24 } = input;
  if (typeof query !== 'string' || query.length > 160 || typeof offset !== 'number' ||
    !Number.isSafeInteger(offset) || offset < 0 || typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 40) {
    throw new CmsError(400, 'Revisá la búsqueda y la paginación de imágenes.', 'invalid_input');
  }
  const response = await env.ASSETS?.fetch(new URL('/cms-media-index.json', requestUrl));
  if (!response?.ok) throw new CmsError(503, 'La biblioteca de imágenes no está disponible.', 'media_unavailable');
  const paths: string[] = await response.json();
  if (!Array.isArray(paths) || paths.some(path => typeof path !== 'string' || !path.startsWith('/uploads/'))) {
    throw new CmsError(503, 'La biblioteca de imágenes no está disponible.', 'media_unavailable');
  }
  const terms = searchable(query).split(' ').filter(Boolean);
  const images = paths.flatMap(src => {
    const segments = src.slice('/uploads/'.length).split('/').map(decodeURIComponent);
    const name = segments.pop()!;
    const folder = segments.join('/');
    const haystack = searchable(folder + ' ' + name);
    return terms.every(term => haystack.includes(term)) ? [{ src, name, folder }] : [];
  });
  return {
    images: images.slice(offset, offset + limit),
    total: images.length,
    nextOffset: offset + limit < images.length ? offset + limit : null,
  };
}
