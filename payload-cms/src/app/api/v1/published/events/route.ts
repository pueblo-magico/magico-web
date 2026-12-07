import { authConfig, installation, matchesOrigin, privateHeaders, rehearsalPrefix } from '@/runtime';
import { publishedEvent } from '@/content';
import { publishedExperiences } from '@/published';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const app = authConfig().appBaseUrl;
  if (!matchesOrigin(request, app) || url.searchParams.get('installation') !== installation
    || url.searchParams.get('prefix') !== rehearsalPrefix || url.searchParams.get('limit') !== '100') {
    return Response.json({ error: 'invalid_published_scope' }, { status: 400, headers: privateHeaders });
  }
  try {
    const { docs, total } = await publishedExperiences({ slug: { like: rehearsalPrefix } }, 100);
    if (total > 100) throw new Error('published_feed_limit_exceeded');
    const items = docs.map(doc => publishedEvent(doc, app.origin)).filter(item => item !== null);
    return Response.json({ version: 1, installation, next: null, items }, { headers: privateHeaders });
  } catch {
    return Response.json({ error: 'published_feed_unavailable' }, { status: 503, headers: privateHeaders });
  }
}
