import { calendarCardPreview, escape, page } from './html.ts';
import type { EventContent } from './content.ts';
import { eventPreviewMedia, mapEventImages } from './event-preview-media.ts';
import { privateHeaders, type Env } from './store.ts';
import { fetchReservasEventOffer, linkedReservasPricing } from './reservas-event-pricing.ts';

const HEAD = '<meta name="robots" content="noindex,nofollow,noarchive,nosnippet" data-cms-event-head>';
const BODY = '<!-- CMS_EVENT_BODY -->';
const DATA = '<!-- CMS_EVENT_DATA -->';
const safeJson = (data: unknown) => JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,
  c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

export async function eventDocument(content: EventContent, env: Env, requestUrl: string,
    preview: boolean | 'shared' = false, copies?: ReadonlyMap<string, string>) {
  const url = new URL(requestUrl);
  const event = preview === 'shared' ? mapEventImages(content, source => {
    if (!source) return '';
    try {
      const image = new URL(source, url);
      return image.origin === url.origin ? source : copies?.get(image.href) ?? eventPreviewMedia.get(image.href) ?? '';
    } catch { return ''; }
  }) : content;
  if (event.calendarOnly) return calendarCardPreview(event);
  const canonical = !preview && url.origin === env.CMS_PUBLIC_ORIGIN ? url.origin + url.pathname.replace(/\/$/, '') : undefined;
  const description = event.intro.slice(0, 155);
  // Tests without a Pages asset binding and pre-build fixtures can still exercise the route.
  if (!env.ASSETS) return page(event, { canonical, description, shareImage: event.image });
  const linked = linkedReservasPricing(event);
  const [response, reservasOffer] = await Promise.all([
    env.ASSETS.fetch(new URL('/cms-event', url)),
    linked ? fetchReservasEventOffer(linked.bookingUrl, env.RESERVAS_PUBLIC_ORIGIN) : undefined,
  ]);
  if (!response.ok) throw new Error('Missing CMS event entry');
  const source = await response.text();
  const template = preview === 'shared'
    ? source.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<link\b[^>]*(?:rel="modulepreload"|href="https?:\/\/)[^>]*>/gi, '')
      // Shared previews have an opaque sandbox origin. Load site styles as regular stylesheet links.
      .replace(/<link\b[^>]*\brel="stylesheet"[^>]*>/gi, link => link.replace(/\s+crossorigin(?:="[^"]*")?(?=\s|>)/gi, ''))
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
  const renderedBody = renderEventPage(event, preview ? '/eventos/vista-previa' : url.pathname, reservasOffer, Boolean(preview));
  // A bare fragment in srcdoc resolves against the outer preview URL.
  const body = preview === 'shared' ? renderedBody.replaceAll(' href="#', ' href="about:srcdoc#') : renderedBody;
  const payload = preview === 'shared' ? '' : '<script type="application/json" id="cms-event-data">' +
    safeJson({ event, preview: Boolean(preview), reservasOffer }) + '</script>';
  const headers = new Headers(canonical ? { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } : privateHeaders);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('X-Frame-Options', 'DENY');
  if (preview && reservasOffer?.opciones_precio.some(option => option.cupos_disponibles > 0)) {
    headers.set('X-CMS-Preview-Booking-Links', '1');
  }
  headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' https: data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  return new Response(template.replace(HEAD, () => head).replace(BODY, () => body).replace(DATA, () => payload), { headers });
}
