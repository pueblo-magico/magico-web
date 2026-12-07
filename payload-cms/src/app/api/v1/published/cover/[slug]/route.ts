import { mediaRecord, rehearsalSlug } from '@/content';
import { publishedExperiences } from '@/published';
import { authConfig, matchesOrigin, persistence, privateHeaders } from '@/runtime';

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const notFound = () => new Response(null, { status: 404, headers: privateHeaders });
  if (!rehearsalSlug(slug) || !matchesOrigin(request, authConfig().appBaseUrl)) return notFound();
  const { docs } = await publishedExperiences({ slug: { equals: slug } }, 1);
  const cover = mediaRecord(docs[0]?.cover);
  if (!cover || !/^[^/\\]+\.(?:jpe?g|png|webp|avif)$/i.test(cover.filename)
    || !['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(cover.mimeType ?? '')) return notFound();
  const file = await (await persistence()).R2.get(cover.filename);
  if (!file) return notFound();
  return new Response(file.body as unknown as ReadableStream, { headers: {
    ...privateHeaders, 'Content-Type': cover.mimeType!, 'Content-Length': String(file.size), 'X-Content-Type-Options': 'nosniff',
  } });
}
