import { quoteBody } from './proposal-page.ts';
import { cordobaDay, dateLabel, eventDateLabel, totalMinor, type Content, type Section } from './content.ts';
import { privateHeaders } from './store.ts';
import { safeEventLink, type Action, type EventSection, type Photo } from './event-layout.ts';
import { escape } from './escape.ts';
import { sharedEditorApi, sharedEditorPath } from './payload-shared-paths.ts';

export { escape };

export const draftPreviewPolicy = "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'";
const editorFrameAncestors = [
  'https://magico-staff-portal-dev.dev-pueblomagico.workers.dev',
  'https://admin.experienciamagico.com',
].join(' ');
type Options = { script?: 'editor' | 'proposal' | 'draft-preview'; canonical?: string; description?: string; shareImage?: string;
  previewFrame?: boolean; blockFraming?: boolean };
export function html(title: string, markup: string, options: Options = {}, status = 200) {
  const { script, canonical, description, shareImage } = options;
  const nonce = script === 'draft-preview' ? crypto.randomUUID() : undefined;
  const tags = canonical ? [
    '<link rel="canonical" href="' + escape(canonical) + '">',
    '<meta name="description" content="' + escape(description || '') + '">',
    '<meta property="og:type" content="website">',
    '<meta property="og:url" content="' + escape(canonical) + '">',
    '<meta property="og:title" content="' + escape(title) + '">',
    '<meta property="og:description" content="' + escape(description || '') + '">',
    shareImage ? '<meta property="og:image" content="' + escape(new URL(shareImage, canonical).href) + '">' : '',
  ].join('') : '<meta name="robots" content="noindex,nofollow,noarchive,nosnippet"><meta name="referrer" content="no-referrer">';
  const proposalFonts = script === 'proposal' || markup.includes('class="av360') || markup.includes('class="retreat-template');
  const security = "default-src 'none'; img-src 'self' https: data:; style-src 'self'" +
    (script === 'editor' ? " 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com" :
      proposalFonts ? "; font-src 'self'" : '') + "; script-src " +
    (script ? "'self'" : "'none'") + "; connect-src 'self'; frame-src 'self'; base-uri 'none'; object-src 'none'; " +
    "form-action 'self'; frame-ancestors " + (script === 'editor' && !options.blockFraming ? editorFrameAncestors : "'none'");
  const headers = new Headers(canonical ? { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } : privateHeaders);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Content-Security-Policy', nonce
    ? draftPreviewPolicy + "; script-src 'nonce-" + nonce + "'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'"
    : security);
  headers.set('X-Frame-Options', 'DENY');
  return new Response('<!doctype html><html lang="es-AR"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' + tags +
    '<title>' + escape(title) + '</title><link rel="icon" href="/favicon.svg">' +
    '<link rel="stylesheet" href="/cms-content.v1.css?v=12">' +
    (proposalFonts ? '<link rel="stylesheet" href="/aula-verde.v1.css?v=2"><link rel="stylesheet" href="/cms-retreat.v1.css">' : '') +
    (script ? '<script type="module"' + (nonce ? ' nonce="' + nonce + '"' : '') + ' src="/cms-' + script +
      '.v1.js?v=' + (script === 'editor' ? '25' : '8') + '"></script>' : '') +
    '</head><body>' + markup + '</body></html>', { status, headers });
}

function image(src: string, alt: string, hero = false) {
  return src ? '<img class="' + (hero ? 'cover' : 'section-image') + '" src="' + escape(src) + '" alt="' + escape(alt) +
    '" referrerpolicy="no-referrer"' + (hero ? ' fetchpriority="high"' : ' loading="lazy"') + '>' : '';
}
function section(s: Section) {
  return '<section class="page-section"><h2>' + escape(s.title) + '</h2>' +
    (s.text ? '<p class="multiline">' + escape(s.text) + '</p>' : '') + image(s.image, s.alt) + '</section>';
}
function composition(s: Extract<EventSection, { type: 'composition' }>) {
  const photo = (value: Photo | null) => value ? image(value.src, value.alt) : '';
  const buttons = (actions: Action[]) => actions.map(action => {
    const href = safeEventLink(action.href);
    return href && action.label ? '<a class="button" rel="noreferrer" href="' + escape(href) + '">' + escape(action.label) + '</a>' : '';
  }).join(' ');
  const text = (value: string) => value ? '<p class="multiline">' + escape(value) + '</p>' : '';
  return '<div class="cms-composition cms-composition-' + s.layout + '">' + s.blocks.map(part => {
    switch (part.type) {
      case 'heading': return '<h3>' + escape(part.title) + '</h3>';
      case 'text': return text(part.text);
      case 'image': return photo(part.image);
      case 'button': return '<div>' + buttons([part.action]) + '</div>';
      case 'card': return '<article class="quote-card">' + photo(part.image) + '<h3>' + escape(part.title) + '</h3>' +
        text(part.text) + buttons(part.actions) + '</article>';
    }
  }).join('') + '</div>';
}
const shellTop = '<header class="brandbar"><a href="/">Pueblo Mágico</a><span>Los Gigantes · Córdoba</span></header>';
const shellEnd = '<footer class="brandbar"><a href="/">Pueblo Mágico</a><span>Los Gigantes · Córdoba</span></footer>';
function pageParts(data: Content, previewFrame?: boolean) {
  if (data.kind === 'proposal' && data.composer) return quoteBody(data, escape, dateLabel, cordobaDay(), previewFrame);
  const event = data.kind === 'event';
  const eyebrow = event ? 'Experiencias · Pueblo Mágico' : 'Propuesta personalizada · Pueblo Mágico';
  const title = escape(data.title || 'Vista previa sin título');
  const p = (value: string) => '<p class="multiline">' + escape(value) + '</p>';
  let content = '<div class="hero"><p class="eyebrow">' + eyebrow + '</p><h1>' + title + '</h1>';
  if (event) {
    content += '<p class="facts">' + [eventDateLabel(data), data.location].filter(Boolean).map(escape).join(' · ') + '</p>';
  } else {
    content += '<p class="facts">' + [data.client, data.dates, data.guests].filter(Boolean).map(escape).join(' · ') + '</p>';
    if (data.validThrough) content += '<p class="facts">Válida hasta el ' + escape(dateLabel(data.validThrough)) + ' inclusive</p>';
  }
  content += p(data.intro) + (event && data.ctaUrl && data.ctaLabel
    ? '<a class="button" rel="noreferrer" href="' + escape(data.ctaUrl) + '">' + escape(data.ctaLabel) + '</a>' : '') +
    '</div>' + image(data.image, data.alt, true);
  if (!event) {
    if (data.includes) content += '<section class="page-section"><h2>Qué incluye</h2>' + p(data.includes) + '</section>';
    const money = (n: number) => data.currency + ' ' + new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2 }).format(n / 100);
    if (data.lines.length) {
      content += '<section class="page-section"><h2>Inversión</h2><div class="table-wrap"><table><thead><tr><th scope="col">Concepto</th><th scope="col">Cantidad</th><th scope="col">Unitario</th><th scope="col">Subtotal</th></tr></thead><tbody>' +
        data.lines.map(l => '<tr><th scope="row">' + escape(l.label) + '</th><td>' + l.quantity + '</td><td>' +
          money(l.amountMinor) + '</td><td>' + money(l.amountMinor * l.quantity) + '</td></tr>').join('') +
        '</tbody><tfoot><tr><th scope="row" colspan="3">Total</th><td>' + money(totalMinor(data)) + '</td></tr></tfoot></table></div></section>';
    }
  }
  content += data.sections.map(s => 'type' in s
    ? '<section id="' + escape(s.id) + '" class="page-section"><h2>' + escape(s.title) + '</h2>' + p(s.body) +
      (s.type === 'composition' ? composition(s) : '') + '</section>'
    : section(s)).join('');
  if (!event && data.terms) content += '<section class="page-section"><h2>Condiciones</h2>' + p(data.terms) + '</section>';
  return content;
}
export function page(data: Content, options: Options = {}) {
  const title = (data.title || (data.kind === 'proposal' ? 'Propuesta personalizada' : 'Evento')) + ' · Pueblo Mágico';
  return html(title, shellTop + '<main id="cms-page">' + pageParts(data, options.previewFrame) + '</main>' + shellEnd, options);
}
export function proposalShell(withPassword = false) {
  const gate = withPassword ? '<div class="hero"><h1>Ingresá para ver el presupuesto</h1>' +
    '<form id="cms-proposal-login" method="post"><label>Usuario<input name="username" autocomplete="username" maxlength="100" required></label>' +
    '<label>Contraseña<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label>' +
    '<button type="submit">Abrir presupuesto</button></form><p role="status" id="cms-proposal-status"></p></div>'
    : '<div class="hero"><p role="status" id="cms-proposal-status">Abriendo la propuesta…</p></div>';
  return html('Propuesta personalizada · Pueblo Mágico', shellTop +
    '<main id="cms-page">' + gate + '<noscript>Activá JavaScript para abrir este enlace.</noscript></main>' + shellEnd, { script: 'proposal' });
}
export function notFound(message = 'Esta página no está disponible.', status = 404) {
  return html('Pueblo Mágico', shellTop + '<main><div class="hero"><h1>' + escape(message) +
    '</h1><a href="/">Volver al inicio</a></div></main>', {}, status);
}
export function draftPreviewShell() {
  return html('Vista previa privada · Pueblo Mágico',
    '<main id="cms-draft-preview"><p class="notice" role="status">Abriendo la vista previa…</p>' +
    '<noscript>Activá JavaScript para abrir este enlace.</noscript></main>', { script: 'draft-preview' });
}
export function editorShell(magicoAuth = false, shared?: { canPublish: boolean }) {
  const heading = shared ? 'Contenido compartido' : 'Contenido';
  const navigation = shared ? '<p><a href="/payload-dev/admin">Volver a Payload</a></p>' : '';
  const config = shared
    ? ' data-auth="payload" data-api="' + sharedEditorApi + '" data-editor-path="' + sharedEditorPath +
      '" data-can-publish="' + shared.canPublish + '"'
    : magicoAuth ? ' data-auth="magico"' : '';
  return html(heading + ' · Pueblo Mágico', shellTop +
    '<main class="editor">' + navigation + '<h1>' + heading + '</h1><p id="cms-feedback" role="status" aria-live="polite"></p>' +
    '<div id="cms-editor"' + config +
    '><p>Cargando el editor…</p><noscript>Activá JavaScript para usar el editor.</noscript></div></main>',
    { script: 'editor', blockFraming: Boolean(shared) });
}
