import { normalize, type EventContent } from './content.ts';
import { eventCalendarCard, type Env } from './store.ts';
import { getEventCalendarDateKey } from '../src/utils/eventCalendar.ts';

const installation = 'pueblo-magico';
const devSite = 'https://cms-dev-pilot.pueblo-magico-web-2pw.pages.dev';
const canonicalSite = 'https://experienciamagico.com';
export const rehearsalPrefix = 'payload-dev-rehearsal-01-';
const rehearsalSlug = /^payload-dev-rehearsal-01-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export function isPayloadRehearsalSlug(slug: unknown): slug is string {
  return typeof slug === 'string' && slug.length <= 64 && rehearsalSlug.test(slug);
}

export function payloadDevOrigin(request: Request, env: Env) {
  if (env.CMS_PAYLOAD_DEV_ENABLED !== 'true' || new URL(request.url).origin !== devSite) return;
  try {
    const origin = new URL(env.CMS_PAYLOAD_DEV_ORIGIN ?? '');
    if (origin.protocol === 'https:' && !origin.port && origin.origin === env.CMS_PAYLOAD_DEV_ORIGIN
      && origin.origin !== devSite && origin.hostname.endsWith('.dev-pueblomagico.workers.dev')) return origin.origin;
  } catch { /* Incomplete pilot configuration leaves the routes closed. */ }
}

type PublishedEvent = { id: string; slug: string; revision: number; canonicalUrl: string; content: EventContent };

// The provider must implement this published projection before the pilot can be enabled.
export async function readPayloadEvents(origin: string, fetcher: typeof fetch = fetch): Promise<PublishedEvent[]> {
  const url = new URL('/api/v1/published/events', origin);
  url.search = new URLSearchParams({ installation, prefix: rehearsalPrefix, limit: '100' }).toString();
  const response = await fetcher(url, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(4_000) });
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) throw new Error('payload_unavailable');
  const raw = await response.text();
  if (raw.length > 512_000) throw new Error('payload_invalid_feed');
  const feed: unknown = JSON.parse(raw);
  if (!record(feed) || feed.version !== 1 || feed.installation !== installation || feed.next !== null
    || !Array.isArray(feed.items) || feed.items.length > 100) throw new Error('payload_invalid_feed');
  const slugs = new Set<string>();
  const ids = new Set<string>();
  return feed.items.flatMap((item: unknown) => {
    if (!record(item) || item.kind !== 'event' || item.state !== 'published' || !isPayloadRehearsalSlug(item.slug)) return [];
    const { id, slug, revision, canonicalUrl, content } = item;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) || ids.has(id) || slugs.has(slug)
      || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1
      || canonicalUrl !== canonicalSite + '/eventos/' + slug || !record(content) || content.kind !== 'event'
      || typeof content.showInAgenda !== 'boolean' || !Array.isArray(content.sections)) throw new Error('payload_invalid_entry');
    const normalized = normalize('event', content, true) as EventContent;
    ids.add(id);
    slugs.add(slug);
    return [{ id, slug, revision, canonicalUrl, content: normalized }];
  });
}

export function payloadCalendarCards(events: PublishedEvent[], today = getEventCalendarDateKey()) {
  const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  return events.filter(({ content }) => content.showInAgenda && (content.end || content.start) >= today)
    .sort((a, b) => compare(a.content.start, b.content.start) || compare(a.slug, b.slug))
    .slice(0, 50).map(({ slug, content }) => ({
      ...eventCalendarCard(slug, content),
      link: '/payload-dev/eventos/' + slug,
    }));
}
