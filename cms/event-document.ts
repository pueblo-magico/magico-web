import { escape, page } from './html.ts';
import type { EventContent } from './content.ts';
import type { Photo } from './event-layout.ts';
import { eventPreviewMedia } from './event-preview-media.ts';
import { privateHeaders, type Env } from './store.ts';

const HEAD = '<meta name="robots" content="noindex,nofollow,noarchive,nosnippet" data-cms-event-head>';
const BODY = '<!-- CMS_EVENT_BODY -->';
const DATA = '<!-- CMS_EVENT_DATA -->';
const safeJson = (data: unknown) => JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,
  c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

function withLocalMedia(event: EventContent, origin: string): EventContent {
  const local = (source: string) => {
    if (!source) return '';
    try {
      const url = new URL(source, origin);
      return url.origin === origin ? source : eventPreviewMedia.get(url.href) ?? '';
    } catch { return ''; }
  };
  const photo = (image: Photo | null) => {
    if (!image) return null;
    const src = local(image.src);
    return src ? { ...image, src } : null;
  };
  const items = <T extends { image: Photo | null }>(rows: T[]) =>
    rows.map(row => ({ ...row, image: photo(row.image) }));
  return {
    ...event,
    image: local(event.image),
    sections: event.sections.map(section => {
      if (!('type' in section)) return { ...section, image: local(section.image) };
      switch (section.type) {
        case 'text':
        case 'cta': return { ...section, image: photo(section.image) };
        case 'gallery': return { ...section, items: section.items.map(photo).filter(image => image !== null) };
        case 'list': return { ...section, items: items(section.items) };
        case 'team': return { ...section, items: items(section.items) };
        case 'testimonials': return { ...section, items: items(section.items) };
        default: return section;
      }
    }),
  };
}

export async function eventDocument(content: EventContent, env: Env, requestUrl: string, preview: boolean | 'shared' = false) {
  const url = new URL(requestUrl);
  const event = preview === 'shared' ? withLocalMedia(content, url.origin) : content;
  const canonical = !preview && url.origin === env.CMS_PUBLIC_ORIGIN ? url.origin + url.pathname.replace(/\/$/, '') : undefined;
  const description = event.intro.slice(0, 155);
  // Tests without a Pages asset binding and pre-build fixtures can still exercise the route.
  if (!env.ASSETS) return page(event, { canonical, description, shareImage: event.image });
  const response = await env.ASSETS.fetch(new URL('/cms-event', url));
  if (!response.ok) throw new Error('Missing CMS event entry');
  const source = await response.text();
  const template = preview === 'shared'
    ? source.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<link\b[^>]*(?:rel="modulepreload"|href="https?:\/\/)[^>]*>/gi, '')
    : source;
  if (!template.includes(HEAD) || !template.includes(BODY) || !template.includes(DATA)) throw new Error('Invalid CMS event entry');

  const title = event.title + ' · Pueblo Mágico';
  let head = '<title>' + escape(title) + '</title><meta name="description" content="' + escape(description) + '">';
  if (canonical) {
    head += '<link rel="canonical" href="' + escape(canonical) + '">' +
      '<meta property="og:type" content="website"><meta property="og:url" content="' + escape(canonical) +
      '"><meta property="og:title" content="' + escape(title) + '"><meta property="og:description" content="' + escape(description) + '">';
    if (event.image) head += '<meta property="og:image" content="' + escape(new URL(event.image, url).href) + '">';
  } else {
    head += '<meta name="robots" content="noindex,nofollow,noarchive,nosnippet"><meta name="referrer" content="no-referrer">';
  }
  const { renderEventPage } = await import('../src/cms-events/server.tsx');
  const body = renderEventPage(event, preview ? '/eventos/vista-previa' : url.pathname);
  const payload = preview === 'shared' ? '' : '<script type="application/json" id="cms-event-data">' + safeJson({ event, preview: Boolean(preview) }) + '</script>';
  const headers = new Headers(canonical ? { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } : privateHeaders);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' https: data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  return new Response(template.replace(HEAD, () => head).replace(BODY, () => body).replace(DATA, () => payload), { headers });
}
