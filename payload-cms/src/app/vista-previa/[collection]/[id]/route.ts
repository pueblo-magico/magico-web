import config from '@payload-config';
import { getPayload } from 'payload';
import { eventContent, mediaRecord, proposalContent } from '@/content';
import { composedProposalPreview } from '@/proposal-preview';
import { payloadPath } from '@/paths';
import { authConfig, matchesOrigin, privateHeaders, websiteOrigin } from '@/runtime';
import { escape } from '../../../../../../cms/escape.ts';

export async function GET(request: Request, context: { params: Promise<{ collection: string; id: string }> }) {
  const { collection, id } = await context.params;
  const notFound = () => new Response('Vista previa no disponible.', { status: 404, headers: privateHeaders });
  if (!matchesOrigin(request, authConfig().appBaseUrl)
    || !/^[1-9]\d{0,15}$/.test(id) || (collection !== 'experiences' && collection !== 'proposals')) return notFound();
  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers: request.headers });
  if (!user) return notFound();
  const doc = await payload.findByID({ collection, id, user, overrideAccess: false, draft: true, depth: 1, disableErrors: true });
  if (!doc) return notFound();

  const data = collection === 'experiences' ? eventContent({ ...doc }) : proposalContent({ ...doc });
  const cover = mediaRecord(doc.cover);
  const image = cover ? payloadPath('/api/media/file/' + encodeURIComponent(cover.filename))
    : data.image.startsWith('/uploads/') ? new URL(data.image, websiteOrigin).href : data.image;
  const info = data.kind === 'event'
    ? [data.start, data.end, data.location].filter(Boolean).join(' · ')
    : [data.client, data.dates, data.guests, data.validThrough].filter(Boolean).join(' · ');
  const sections = data.sections.map(section => '<section><h2>' + escape(section.title ?? '')
    + '</h2><p>' + escape(('text' in section ? section.text : 'body' in section ? section.body : '') ?? '') + '</p></section>').join('');
  const pricing = data.kind === 'proposal' && data.lines.length
    ? '<h2>Ítems</h2><ul>' + data.lines.map(line => '<li>' + escape(line.label) + ' · ' + line.quantity + ' × '
      + new Intl.NumberFormat('es-AR', { style: 'currency', currency: data.currency }).format(line.amountMinor / 100) + '</li>').join('') + '</ul>'
    : '';
  const notes = data.kind === 'proposal' ? '<p>' + escape(data.includes) + '</p><p>' + escape(data.terms) + '</p>' : '';
  const composition = data.kind === 'proposal' ? composedProposalPreview(data) : '';
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(data.title || 'Vista previa')}</title><style>body{font:1rem/1.6 system-ui;color:#154638;background:#faf8f2;max-width:54rem;margin:3rem auto;padding:0 1.25rem}img{max-width:100%;height:auto;border-radius:12px}p{white-space:pre-wrap}h1,h2{line-height:1.2}figure{margin:0}.quote-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:1rem}.quote-card{padding:1rem;background:white;border:1px solid #dadfd4;border-radius:12px}</style></head><body><main><p>Vista previa interna · ${doc._status === 'published' ? 'Publicada' : 'Borrador'}</p><h1>${escape(data.title)}</h1><p>${escape(info)}</p>${image ? `<img src="${escape(image)}" alt="${escape(data.alt || cover?.alt || '')}">` : ''}<p>${escape(data.intro)}</p>${sections}${pricing}${composition}${notes}</main></body></html>`, {
    headers: { ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; img-src 'self' https:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" },
  });
}
