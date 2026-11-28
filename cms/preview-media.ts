import { CmsError, type EventContent } from './content.ts';
import { mapEventImages } from './event-preview-media.ts';
import { downloadPreviewImage } from './preview-image-import.ts';
import { hash, previewImageSigner, type Entry, type Env } from './store.ts';

export type PreviewMediaBucket = {
  head(key: string): Promise<unknown>;
  list(options: { prefix: string }): Promise<{ objects: { key: string }[] }>;
  put(key: string, bytes: Uint8Array, options: {
    onlyIf: { etagDoesNotMatch: string };
    httpMetadata: { contentType: string };
  }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
};

const versionPrefix = (entry: Entry) => 'event-preview/' + entry.id + '/' + entry.version + '/';
export const previewImageKey = (entry: Entry, digest: string) => versionPrefix(entry) + digest;

function externalImages(content: EventContent, origin: string) {
  const fieldsBySource = new Map<string, string[]>();
  mapEventImages(content, (source, field) => {
    if (!source) return source;
    const url = new URL(source, origin);
    if (url.origin !== origin) {
      const fields = fieldsBySource.get(url.href) ?? [];
      fields.push(field);
      fieldsBySource.set(url.href, fields);
    }
    return source;
  });
  return fieldsBySource;
}

export async function preparePreviewMedia(bucket: PreviewMediaBucket, entry: Entry, content: EventContent, origin: string) {
  for (const [source, fields] of externalImages(content, origin)) {
    const key = previewImageKey(entry, await hash(source));
    if (await bucket.head(key)) continue;
    const image = await downloadPreviewImage(source).catch(() => {
      const message = 'No pudimos importar la imagen. Usá una imagen pública HTTPS (JPEG, PNG, WebP, GIF o AVIF) de hasta 5 MB.';
      throw new CmsError(422, message, 'image_import_failed', Object.fromEntries(fields.map(field => [field, message])));
    });
    await bucket.put(key, image.bytes, { onlyIf: { etagDoesNotMatch: '*' }, httpMetadata: { contentType: image.contentType } });
  }
}

export async function previewMediaUrls(env: Env, entry: Entry, content: EventContent, origin: string, expires: number) {
  const sources = externalImages(content, origin);
  if (!env.CMS_PREVIEW_MEDIA || !sources.size) return undefined;
  const { objects } = await env.CMS_PREVIEW_MEDIA.list({ prefix: versionPrefix(entry) });
  const stored = new Set(objects.map(object => object.key));
  const sign = await previewImageSigner(env, entry, origin, expires);
  const copies = new Map<string, string>();
  for (const source of sources.keys()) {
    const digest = await hash(source);
    if (stored.has(previewImageKey(entry, digest))) copies.set(source, await sign(digest));
  }
  return copies;
}
