import { escape } from './escape.ts';
import { isRichText, richTextMarkup } from '../public/cms-rich-text.v1.js';
import { layoutCatalog, layoutImage, layoutLink, layoutVideo, referenceImageOrigins, type LayoutNode, type PageLayout } from './page-layout.ts';
import { layoutAppearances, layoutRecipes } from './page-layout-references.ts';
import { defaultPageNavigation } from './page-layout-navigation.ts';
import { fetchReservasEventOffer, type ReservasEventOffer } from './reservas-event-pricing.ts';

const tags = new Set('section div article aside header footer main nav p span h1 h2 h3 h4 h5 h6 ol ul li a img figure figcaption details summary strong em small br hr blockquote cite time sup sub dl dt dd'.split(' '));
const labels = { deposit: 'Seña', balance: 'Saldo', installments: 'Cuotas', expiry: 'Vigencia', includes: 'Incluye', excludes: 'No incluye' } as const;
const amount = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });
const fmt = (value: number) => escape(amount.format(value / 100));
const attr = (key: string, value?: string) => value ? ` ${key}="${escape(value)}"` : '';
const csp = "default-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: " + referenceImageOrigins.join(' ') + "; media-src https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
export const layoutHeaders = {
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet', 'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': csp,
};

function video(url: string, title: string, poster?: string, classes = 'pm-layout-video') {
  const media = layoutVideo(url);
  if (!media) return '';
  return media.file
    ? `<video${attr('class', classes)} controls preload="none"${attr('src', media.url)}${attr('poster', layoutImage(poster ?? ''))}></video>`
    : `<iframe${attr('class', classes)} loading="lazy" allowfullscreen allow="fullscreen; encrypted-media; picture-in-picture"${attr('src', media.url)}${attr('title', title || 'Video')}></iframe>`;
}

function reservasPlans(option: ReservasEventOffer['opciones_precio'][number]) {
  const plans = option.planes_pago_por_cupo ?? [];
  return plans.length ? `<ul>${plans.map(plan => `<li>${escape(plan.nombre)} · ${fmt(plan.total_centavos)}${plan.montos_centavos.length > 1
    ? ` · ${plan.montos_centavos.map(fmt).join(' + ')}` : ''}</li>`).join('')}</ul>` : '';
}

function reservasPricing(offer: ReservasEventOffer | null, placement: string, bookingUrl: string, showPlans: boolean) {
  if (!offer) return `<p>No pudimos consultar los precios en Reservas en este momento.</p>${layoutLink(bookingUrl)
    ? `<p><a${attr('href', layoutLink(bookingUrl))}>Abrir inscripción</a></p>` : ''}`;
  const options = offer.opciones_precio;
  return `<div class="pm-layout-grid" style="--columns:3">${options.map(option => `<article class="pm-layout-card"><h3>${escape(option.nombre)}</h3>
    <p>${fmt(option.precio_centavos)}</p>${option.descripcion.map(block => block.tipo === 'parrafo' ? `<p>${escape(block.texto)}</p>`
    : `<${block.tipo === 'lista' ? 'ul' : 'ol'}>${block.items.map(item => `<li>${escape(item)}</li>`).join('')}</${block.tipo === 'lista' ? 'ul' : 'ol'}>`).join('')}
    ${showPlans && placement === 'individual' ? reservasPlans(option) : ''}<a class="pm-layout-button"${attr('href', option.checkout_url)}>Inscribirme</a></article>`).join('')}</div>`
    + (showPlans && placement !== 'individual' && options.some(option => option.planes_pago_por_cupo?.length)
      ? `<h3>Formas de pago</h3>${options.map(option => `<h4>${escape(option.nombre)}</h4>${reservasPlans(option)}`).join('')}` : '');
}

type Offers = ReadonlyMap<string, ReservasEventOffer | null>;
function renderNode(node: LayoutNode, offers: Offers, parent?: LayoutNode): string {
  const fields = layoutCatalog[node.type].fields as Record<string, { initial: unknown } | undefined>;
  const p = (key: string) => String(node.props[key] ?? fields[key]?.initial ?? '');
  const t = (key: string) => escape(p(key));
  const title = t('title');
  const desc = t('description');
  const split = (key: string) => p(key).split('\n').map(item => item.trim()).filter(Boolean);
  const rich = (key: string, inline = false) => isRichText(p(key)) ? richTextMarkup(p(key), inline) : t(key);
  const body = (key: string) => !p(key) ? '' : isRichText(p(key))
    ? `<div class="pm-layout-text">${rich(key)}</div>` : `<p class="pm-layout-text">${t(key)}</p>`;
  const small = (key: string) => p(key) ? `<small>${t(key)}</small>` : '';
  const heading = (html = title) => html ? `<h2>${html}</h2>` : '';
  const image = (key = 'src') => layoutImage(p(key)) ? `<img loading="lazy"${attr('src', layoutImage(p(key)))} alt="${t('alt')}">` : '';
  const renderChildren = () => (node.children ?? []).map(child => renderNode(child, offers, node)).join('');
  const cls = `pm-layout-${node.type}`;
  const toggle = (state: string) => attr('class', cls + ' ' + state);
  const details = (key: string) => p(key) ? `<dl><dt>${escape(labels[key as keyof typeof labels])}</dt><dd>${t(key)}</dd></dl>` : '';
  const list = (key: 'includes' | 'excludes') => !p(key) ? '' : `<h4>${labels[key]}</h4>` + (isRichText(p(key))
    ? `<div class="pm-layout-text">${rich(key)}</div>` : `<ul>${split(key).map(item => `<li>${escape(item)}</li>`).join('')}</ul>`);
  if (node.type === 'fragment') return rich('text', true);
  if (node.appearance !== undefined) {
    const preset = layoutAppearances[node.appearance];
    if (node.type === 'decoration') return preset.svg ?? '';
    if (node.type === 'video') return video(p('url'), p('title'), p('poster'), preset.classes || undefined);
    const tag = node.type === 'heading' ? `h${p('level') || '2'}` : preset.tag && tags.has(preset.tag) ? preset.tag : 'div';
    const applies = (...keys: string[]) => keys.some(key => Object.hasOwn(node.props, key));
    let classes = preset.classes ?? '';
    let style = preset.style ?? '';
    if (applies('tone', 'width', 'spacing') && (node.type === 'section' || node.type === 'card')) {
      classes += ` ${cls} pm-surface-${p('tone') || 'default'} pm-width-${p('width') || 'default'} pm-space-${p('spacing') || 'md'}`;
    }
    if (node.type === 'grid' && applies('columns', 'spacing')) {
      classes += ` ${cls} pm-gap-${p('spacing')}`;
      style += `;grid-template-columns:repeat(${Number(p('columns'))},minmax(0,1fr))`;
    }
    if (node.type === 'button' && applies('variant', 'size', 'shape')) classes += ` ${cls} pm-button-${p('variant')} pm-button-${p('size')} pm-button-${p('shape')}`;
    const attributes = attr('class', classes.trim()) + attr('style', style) + attr('id', p('anchor') || preset.anchor)
      + (tag === 'details' && preset.open ? ' open' : '');
    if (tag === 'img') {
      if (!layoutImage(p('src'))) return '';
      const markup = `<img${attributes}${attr('src', layoutImage(p('src')))} alt="${t('alt')}">`;
      return applies('caption', 'crop') ? `<figure${toggle('pm-crop-' + p('crop'))}>${markup}${p('caption') ? `<figcaption>${t('caption')}</figcaption>` : ''}</figure>` : markup;
    }
    if (tag === 'br' || tag === 'hr') return `<${tag}${attributes}>`;
    const text = node.type === 'button' ? t('label') : rich('text', tag === 'p' || tag === 'span' || tag.startsWith('h'));
    const href = tag === 'a' ? attr('href', layoutLink(p('href'))) : '';
    const lead = node.type === 'section' || node.type === 'card' ? heading() + body('description') : '';
    return `<${tag}${attributes}${href}>${lead}${text || renderChildren()}${text ? (node.children ?? []).filter(child => child.type === 'decoration').map(child => renderNode(child, offers, node)).join('') : ''}</${tag}>`;
  }
  switch (node.type) {
    case 'section': return `<section${toggle(`pm-surface-${p('tone')} pm-width-${p('width')} pm-space-${p('spacing')}`)}${attr('id', p('anchor'))}>${heading()}${renderChildren()}</section>`;
    case 'hero': return `<div${toggle(`pm-hero-${p('layout')} pm-surface-${p('tone')}`)}>${image()}<div>${small('eyebrow')}<h1>${title}</h1>${body('description')}${renderChildren()}</div></div>`;
    case 'stack': return `<div${toggle(`pm-gap-${p('spacing')}`)}>${renderChildren()}</div>`;
    case 'grid': return `<div${toggle(`pm-gap-${p('spacing')}`)} style="--columns:${Number(p('columns')) || 2}">${renderChildren()}</div>`;
    case 'card': return `<article${toggle(`pm-surface-${p('tone')} pm-card-${p('variant')}`)}>${image()}${heading()}${body('description')}${renderChildren()}</article>`;
    case 'sectionHeader': return `<header${toggle(`pm-align-${p('alignment')} pm-header-${p('layout')}`)}>${small('eyebrow')}${heading()}${body('description')}${renderChildren()}</header>`;
    case 'heading': return `<h${p('level') || '2'}>${t('text') || renderChildren()}</h${p('level') || '2'}>`;
    case 'richText': return `<div class="${cls}">${body('text')}${renderChildren()}</div>`;
    case 'image': return `<figure${toggle('pm-crop-' + p('crop'))}>${image()}${p('caption') ? `<figcaption>${t('caption')}</figcaption>` : ''}</figure>`;
    case 'gallery': return `${heading()}<div${toggle('pm-gallery-' + p('layout'))}>${renderChildren()}</div>`;
    case 'video': return `<figure class="${cls}">${video(p('url'), p('title'), p('poster'))}${p('caption') ? `<figcaption>${t('caption')}</figcaption>` : ''}</figure>`;
    case 'button': return layoutLink(p('href')) ? `<a${toggle(`pm-button-${p('variant')} pm-button-${p('size')} pm-button-${p('shape')}`)}${attr('href', layoutLink(p('href')))}>${t('label')}${renderChildren()}</a>` : '';
    case 'badge': return `<span${toggle('pm-badge-' + p('tone'))}>${t('label')}</span>`;
    case 'tabs':
    case 'itinerary': {
      if (node.type === 'itinerary' && p('layout') !== 'tabs') return `<div class="${cls}">${heading()}${renderChildren()}</div>`;
      const children = node.children ?? [];
      const panels = children.filter(child => child.type === 'panel' || child.type === 'day');
      const other = children.filter(child => !panels.includes(child)).map(child => renderNode(child, offers, node)).join('');
      return `<div${toggle(`pm-tabs-${p('orientation')}`)} data-layout-tabs>${heading()}<div role="tablist">${panels.map((tab, i) =>
        `<button type="button" role="tab" id="tab-${escape(tab.id)}" aria-controls="panel-${escape(tab.id)}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${escape(String(tab.props.label || tab.props.title || `Opción ${i + 1}`))}</button>`).join('')}</div>${panels.map((tab, i) =>
        `<div role="tabpanel" id="panel-${escape(tab.id)}" aria-labelledby="tab-${escape(tab.id)}"${i ? ' hidden' : ''}>${renderNode(tab, offers, node)}</div>`).join('')}${other}</div>`;
    }
    case 'panel': return parent?.type === 'tabs' ? renderChildren() : `<details class="${cls}"${node.props.open ? ' open' : ''}${parent?.type === 'faq' && parent.props.single ? attr('name', parent.id) : ''}><summary>${t('label')}</summary>${renderChildren()}</details>`;
    case 'faq': return `<div class="${cls}">${heading()}${renderChildren()}</div>`;
    case 'list': { const tag = node.props.ordered ? 'ol' : 'ul'; return `${heading()}<${tag} class="${cls}">${renderChildren()}</${tag}>`; }
    case 'listItem': return `<li class="${cls}">${small('icon')}${rich('text', true)}${renderChildren()}</li>`;
    case 'day': return `<article class="${cls}">${image()}${small('label')}${heading()}${body('description')}${renderChildren()}</article>`;
    case 'profile': return `<article class="pm-layout-card">${image()}${heading(t('name'))}${small('role')}${body('description')}${renderChildren()}${layoutLink(p('href')) ? `<a${attr('href', p('href'))}>Ver perfil</a>` : ''}</article>`;
    case 'testimonial': return `<figure class="${cls}">${image()}<blockquote>${rich('quote')}</blockquote><figcaption>${t('author')}</figcaption>${video(p('video'), p('author'))}${renderChildren()}</figure>`;
    case 'prices': {
      const shared = p('placement') !== 'individual' && p('source') !== 'reservas' ? (node.children ?? []).filter(item => item.type === 'offer').map(item => {
        const synthetic = { ...item, props: { ...item.props, title: '', currency: '', amount: '', unit: '', description: '' }, children: [] };
        return `<div><h4>${escape(String(item.props.title ?? ''))}</h4>${renderNode(synthetic, offers)}</div>`;
      }).join('') : '';
      return `<div class="${cls}">${heading()}${body('description')}${p('source') === 'reservas'
        ? reservasPricing(offers.get(p('bookingUrl')) ?? null, p('placement'), p('bookingUrl'), node.props.showPaymentPlans !== false) : renderChildren()}${shared ? `<div><h3>Servicios y condiciones</h3>${shared}</div>` : ''}</div>`;
    }
    case 'offer': {
      const showTerms = parent?.type !== 'prices' || parent.props.placement === 'individual';
      return `<article${toggle(`pm-layout-card${node.props.featured ? ' pm-featured' : ''}`)}>${heading()}${p('amount') ? `<p class="pm-layout-amount">${t('currency')} ${t('amount')} ${small('unit')}</p>` : ''}${small('regular')}${desc ? body('description') : ''}
        ${showTerms ? details('deposit') + details('balance') + details('installments') + details('expiry') + list('includes') + list('excludes') : ''}${renderChildren()}</article>`;
    }
    case 'validity': return `<aside class="${cls}">${heading()}${body('text')}</aside>`;
    case 'place': return `<div class="${cls}">${heading()}${body('description')}${renderChildren()}${layoutLink(p('href')) ? `<a${attr('href', p('href'))}>Cómo llegar</a>` : ''}</div>`;
    case 'facts': return `<div class="${cls}">${heading()}${renderChildren()}</div>`;
    case 'fact': return `<div class="pm-layout-card">${small('label')}<p>${t('value')}</p></div>`;
    case 'notice': return `<aside${toggle('pm-surface-' + p('tone'))}>${heading()}${body('description')}${renderChildren()}</aside>`;
    default: return '';
  }
}

export async function readPageLayoutShell(assets: { fetch(input: URL): Promise<Response> } | undefined, origin: URL) {
  const response = await assets?.fetch(new URL('/cms-layout-shell', origin)).catch(() => undefined);
  return response?.ok ? response.text() : undefined;
}

export async function pageLayoutPreview(layout: PageLayout, title: string, reservasOrigin?: string, publishedPath?: string,
  chrome?: { kind: 'event' | 'proposal'; shell?: string }) {
  const urls = new Set<string>();
  function visit(nodes: LayoutNode[]) {
    for (const node of nodes) {
      if (node.type === 'prices' && node.props.source === 'reservas' && typeof node.props.bookingUrl === 'string' && urls.size < 4) urls.add(node.props.bookingUrl);
      visit(node.children ?? []);
    }
  }
  visit(layout.sections);
  const offers = new Map(await Promise.all([...urls].map(async url => [url, await fetchReservasEventOffer(url, reservasOrigin)] as const)));
  const shell = layoutRecipes.find(recipe => recipe.theme === layout.theme)?.shell;
  const nav = layout.sections.filter(section => section.props.showInNav && section.props.anchor);
  const fallback = defaultPageNavigation(chrome?.kind ?? 'proposal');
  const publicHeader = (layout.navigation?.header ?? fallback) === 'public';
  const publicFooter = (layout.navigation?.footer ?? fallback) === 'public';
  const logo = '<a href="/"><img src="/uploads/pueblo_magico_logo_marron.svg" alt="Pueblo Mágico"></a>';
  const sections = nav.length ? `<nav class="pm-layout-site-header" aria-label="Secciones">${nav.map(section =>
    `<a data-layout-section-link${attr('href', '#' + section.props.anchor)}>${escape(String(section.props.navLabel || section.props.title || section.props.anchor))}</a>`).join('')}</nav>` : '';
  const header = publicHeader
    ? `<div data-layout-public-header="${escape(title)}"><header class="pm-layout-site-header">${logo}
        <nav aria-label="Sitio web"><a href="/">Inicio</a><a href="/agenda">Agenda</a><a href="/ubicacion">Ubicación</a></nav></header>${sections}</div>`
    : `<header class="pm-layout-site-header" data-navigation="custom">${logo}<span>Pueblo Mágico · Los Gigantes</span></header>${sections}`;
  const compactFooter = `<footer class="pm-layout-site-footer">${logo}<span>Pueblo Mágico · Los Gigantes, Córdoba</span></footer>`;
  const footer = publicFooter ? `<div data-layout-public-footer>${compactFooter}</div>` : compactFooter;
  const meta = `<meta name="robots" content="noindex,nofollow"><title>${escape(title)}${publishedPath ? '' : ' · Vista previa'}</title>
    ${publishedPath ? `<link rel="canonical"${attr('href', publishedPath)}>` : ''}
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gilda+Display&family=Jost:wght@400;500;600;700;800&display=swap">
    <link rel="stylesheet" href="/cms-layout-reference.v1.css"><link rel="stylesheet" href="/cms-layout.v1.css"><script defer src="/cms-layout-preview.v1.js"></script>`;
  const markup = `${header}${publishedPath ? '' : '<div class="pm-layout-preview-toolbar"><a href="/payload-dev/admin/constructor">Volver al constructor</a></div>'}
    <div${attr('class', shell?.outer)}><main${attr('class', shell?.main)}>${layout.sections.map(node => renderNode(node, offers)).join('')}</main></div>${footer}`;
  const template = chrome?.shell;
  const html = (publicHeader || publicFooter) && template?.includes('<!-- CMS_LAYOUT_BODY -->') && template.includes('</head>')
    ? template.replace('</head>', () => meta + '</head>').replace('<!-- CMS_LAYOUT_BODY -->', () => markup)
    : `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      ${meta}</head><body class="pm-builder-preview">${markup}</body></html>`;
  return new Response(html, { headers: layoutHeaders });
}
