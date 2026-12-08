import config from '@payload-config';
import { getPayload } from 'payload';
import { checkedLayout } from '../../../../../../../../cms/page-layout-operations.ts';
import { mediaRecord, rehearsalSlug } from '@/content';
import { referencesLayoutMedia, safeLayoutFilename } from '@/layout-media';
import { publishedExperiences } from '@/published';
import { authConfig, canPublishBuilderPages, matchesOrigin, persistence, privateHeaders } from '@/runtime';

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const notFound = () => new Response(null, { status: 404, headers: privateHeaders });
  if (!rehearsalSlug(slug) || !matchesOrigin(request, authConfig().appBaseUrl)) return notFound();
  const { docs } = await publishedExperiences({ slug: { equals: slug } }, 1);
  const filename = new URL(request.url).searchParams.get('archivo');
  let cover = mediaRecord(docs[0]?.cover);
  if (filename !== null) {
    if (!canPublishBuilderPages() || !safeLayoutFilename(filename) || !docs[0]?.pageLayout
      || !referencesLayoutMedia(checkedLayout(docs[0].pageLayout), filename)) return notFound();
    const payload = await getPayload({ config });
    const { docs: images } = await payload.find({ collection: 'media', overrideAccess: true, limit: 1, depth: 0,
      where: { filename: { equals: filename } } });
    cover = mediaRecord(images[0]);
  }
  if (!cover || !/^[^/\\]+\.(?:jpe?g|png|webp|avif|gif)$/i.test(cover.filename)
    || !['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'].includes(cover.mimeType ?? '')) return notFound();
  const file = await (await persistence()).R2.get(cover.filename);
  if (!file) return notFound();
  return new Response(file.body as unknown as ReadableStream, { headers: {
    ...privateHeaders, 'Content-Type': cover.mimeType!, 'Content-Length': String(file.size), 'X-Content-Type-Options': 'nosniff',
  } });
}
