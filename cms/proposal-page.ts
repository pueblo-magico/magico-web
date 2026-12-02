import { aulaVerdeProposal } from './proposal-aula-verde.ts';
import { retreatProposal } from './proposal-retreat.ts';
import { iconMarkup } from './card-icon-markup.ts';
import { inferServiceIcon, type CardIcon } from './card-icons.ts';
import { marked, type Token } from 'marked';
import type { ProposalContent } from './content.ts';
import type { Photo } from './event-layout.ts';
import { safeEventLink } from './event-layout.ts';
import { serviceList, serviceLists, servicesBelowOffers } from './proposal-services.ts';
import { optionTotals, PROPOSAL_PRESETS, type ProposalSection } from './proposal-layout.ts';

export function quoteBody(data: ProposalContent, esc: (s: string) => string, date: (s: string) => string, today: string, previewFrame = false) {
  const quote = data.composer!;
  const aula = quote.preset.startsWith('aula-verde-');
  const summary = [data.client, data.dates, data.guests].filter(Boolean).map(esc).join(' · ');
  const money = (n: number) => esc(new Intl.NumberFormat('es-AR', { style: 'currency', currency: data.currency, currencyDisplay: 'code' }).format(n / 100));
  const line = (text: string, css = 'multiline') => text ? '<p class="' + css + '">' + esc(text) + '</p>' : '';
  const rich = (value: string) => {
    const walk = (tokens: Token[]): string => tokens.map(item => {
      const t = item as { type: string; tokens?: Token[]; text?: string; href?: string; ordered?: boolean; items?: { tokens: Token[] }[] };
      const children = () => t.tokens ? walk(t.tokens) : esc(t.text ?? '');
      const tags: Record<string, string> = { paragraph: 'p', strong: 'strong', em: 'em', del: 'del', blockquote: 'blockquote', codespan: 'code' };
      if (Object.hasOwn(tags, t.type)) return '<' + tags[t.type] + '>' + children() + '</' + tags[t.type] + '>';
      if (t.type === 'link') {
        const href = safeEventLink(t.href ?? '');
        return href ? '<a href="' + esc(href) + '" rel="noreferrer">' + children() + '</a>' : children();
      }
      if (t.type === 'list') {
        const tag = t.ordered ? 'ol' : 'ul';
        return '<' + tag + '>' + (t.items ?? []).map(x => '<li>' + walk(x.tokens) + '</li>').join('') + '</' + tag + '>';
      }
      if (t.type === 'br') return '<br>';
      if (['text', 'escape', 'image', 'heading'].includes(t.type)) return children();
      return '';
    }).join('');
    return value ? '<div class="quote-rich">' + walk(marked.lexer(value)) + '</div>' : '';
  };
  const photo = (p: Photo | null, cls = 'section-image') => p?.src.startsWith('/uploads/')
    ? '<figure><img class="' + cls + '" src="' + esc(p.src) + '" alt="' + esc(p.alt) + '" referrerpolicy="no-referrer" ' +
      (cls === 'cover' ? 'fetchpriority="high"' : 'loading="lazy"') + '>' + (p.caption ? '<figcaption>' + esc(p.caption) + '</figcaption>' : '') + '</figure>' : '';
  const section = (s: ProposalSection, options?: { headingIcon?: CardIcon; detailsFirst?: boolean; serviceIcons?: boolean }) => {
    let details = '';
    if (s.type === 'text') details = photo(s.image);
    if (s.type === 'gallery') details = '<div class="quote-grid quote-gallery-' + s.layout + '">' + s.items.map(x => photo(x)).join('') + '</div>';
    if (s.type === 'faq') details = s.items.map(x => '<details><summary>' + esc(x.question) + '</summary>' + rich(x.answer) + '</details>').join('');
    if (s.type === 'team') details = '<div class="quote-grid">' + s.items.map(x => {
      const link = safeEventLink(x.link);
      return '<article class="quote-card">' + photo(x.image) + '<h3>' + esc(x.name) + '</h3>' + line(x.role, 'facts') + rich(x.text) +
        (link ? '<a href="' + esc(link) + '" rel="noreferrer">Ver perfil</a>' : '') + '</article>';
    }).join('') + '</div>';
    if (s.type === 'composition') {
      const buttons = (actions: readonly { href: string; label: string }[]) => actions.map(({ href, label }) => {
        const url = safeEventLink(href);
        return url && label ? '<a class="button" href="' + esc(url) + '" rel="noreferrer">' + esc(label) + '</a>' : '';
      }).join(' ');
      details = '<div class="cms-composition cms-composition-' + s.layout + '">' + s.blocks.map(part => {
        switch (part.type) {
          case 'heading': return '<h3>' + esc(part.title) + '</h3>';
          case 'text': return rich(part.text);
          case 'image': return photo(part.image);
          case 'button': return '<div>' + buttons([part.action]) + '</div>';
          case 'card': {
            const icon = iconMarkup(part.icon ?? (options?.serviceIcons ? inferServiceIcon(part.title) : undefined));
            return '<article class="quote-card">' + photo(part.image) +
              (icon ? '<span class="quote-card-icon">' + icon + '</span>' : '') +
              '<h3>' + esc(part.title) + '</h3>' + rich(part.text) + buttons(part.actions) + '</article>';
          }
        }
      }).join('') + '</div>';
    }
    if (s.type === 'list') {
      const icons: Record<string, string> = { mountain: '⛰', calendar: '▦', pin: '⌖', bed: '◫', food: '♨', fire: '☀', users: '●', leaf: '❋', heart: '♥', check: '✓' };
      const tag = s.layout === 'numbered' ? 'ol' : 'ul';
      details = '<' + tag + ' class="' + (s.layout === 'numbered' ? 'quote-numbered' : 'quote-grid quote-list quote-list-' + s.layout) + '">' +
        s.items.map(x => '<li class="quote-card">' + (s.layout === 'icons' && Object.hasOwn(icons, x.icon) ? '<span aria-hidden="true">' + icons[x.icon] + '</span>' : '') + photo(x.image) + '<h3>' + esc(x.title) + '</h3>' + rich(x.text) + '</li>').join('') + '</' + tag + '>';
    }
    const intro = (s.type === 'text' && s.textAlign === 'center' ? '<div class="quote-text-centered">' : '<div>') +
      '<h2>' + (options?.headingIcon ? iconMarkup(options.headingIcon, 21) : '') + esc(s.title) + '</h2>' +
      line(s.subtitle, 'facts') + (options?.detailsFirst ? '' : rich(s.body)) + '</div>';
    const layout = s.type === 'text' && s.image?.src ? ' quote-image-' + s.imagePosition : '';
    return '<section class="page-section' + layout + '"' + (s.id ? ' id="' + esc(s.id) + '"' : '') + '>' + intro + details +
      (options?.detailsFirst ? rich(s.body) : '') + '</section>';
  };
  const nav = quote.blocks.filter(b => b.id && b.showInNav && (b.navLabel || b.title)).map(b => [b.id, b.navLabel || b.title]);
  if (quote.options.length) nav.push(['inversion', 'Inversión']);
  if (data.terms) nav.push(['condiciones', 'Condiciones']);
  if (quote.contact?.href) nav.push(['contacto', 'Contacto']);
  const expired = !!data.validThrough && data.validThrough < today;
  const validity = data.validThrough ? (expired ? 'Vigencia comercial vencida el ' : 'Vigencia comercial hasta el ') + date(data.validThrough)
    : 'Vigencia comercial a confirmar';
  const contact = quote.contact && /^https:\/\//i.test(quote.contact.href) ? safeEventLink(quote.contact.href) : '';
  if (quote.retreatLayout) {
    const retreatValidity = quote.preset === 'retreat-default' && data.validThrough && !expired
      ? 'Válida hasta el ' + date(data.validThrough) + ' inclusive' : validity;
    return retreatProposal(data, { esc, rich, section, validity: retreatValidity, contact, previewFrame });
  }
  const servicesInCards = quote.servicesLayout !== 'below_offers';

  const optionFacts = quote.options.map(option => ({ option, ...optionTotals(option.pricing) }));
  const anchor = (id: string) => (aula && previewFrame ? 'about:srcdoc' : '') + '#' + esc(id);
  const itinerary = (option: typeof quote.options[number]) => '<ol>' + option.itinerary.map(d =>
    '<li><strong>' + esc(d.title) + '</strong>' + line(d.text) + '</li>').join('') + '</ol>';
  const pricing = optionFacts.length ? '<section id="inversion" class="page-section"><h2>Inversión y opciones</h2>' +
    (optionFacts.length > 1 ? '<div class="table-wrap"><table><caption>Comparación de opciones</caption><thead><tr><th scope="col">Opción</th><th scope="col">Formato</th><th scope="col">Total cotizado</th></tr></thead><tbody>' +
      optionFacts.map(({ option, totalMinor }) => '<tr><th scope="row">' + (option.id ? '<a href="' + anchor('opcion-' + option.id) + '">' + esc(option.title) + '</a>' : esc(option.title)) +
        '</th><td>' + esc(option.duration || 'A coordinar') + '</td><td>' + (totalMinor === null ? 'A confirmar' : money(totalMinor)) + '</td></tr>').join('') + '</tbody></table></div>' : '') +
    '<div class="quote-grid">' + optionFacts.map(({ option: o, totalMinor, balanceMinor }) => {
      const { mode, amountMinor, quantity, advanceMinor } = o.pricing;
      const rate = mode === 'per_person' && amountMinor !== null ? line(money(amountMinor) + ' por persona' + (quantity === null ? '' : ' × ' + quantity + ' personas'), 'facts') : '';
      return '<article class="quote-card' + (o.recommended ? ' quote-recommended' : '') + '"' + (o.id ? ' id="opcion-' + esc(o.id) + '"' : '') + '>' +
        (o.recommended ? '<p class="eyebrow">Opción recomendada</p>' : '') + '<h3>' + esc(o.title) + '</h3>' + line(o.duration, 'facts') + line(o.description) +
        '<p class="quote-total"><strong>' + (totalMinor === null ? 'A confirmar' : money(totalMinor)) + '</strong>' +
        (totalMinor === null ? '' : aula && quote.status === 'preliminary' ? ' subtotal estimado' : ' total cotizado') + '</p>' + rate +
        (balanceMinor === null ? '' : line('Seña a cuenta: ' + money(advanceMinor!) + ' · Saldo: ' + money(balanceMinor), 'facts')) +
        (servicesInCards ? serviceLists(o.scope, esc) : '') + serviceList('Opcionales', o.scope.optional, esc) +
        (o.itinerary.length && !aula ? '<details><summary>Ver itinerario</summary>' + itinerary(o) + '</details>' : '') + '</article>';
    }).join('') + '</div>' + (servicesInCards ? '' : servicesBelowOffers(quote.options, esc)) + '</section>' : '';
  if (aula) return aulaVerdeProposal(data, { esc, anchor, rate: n => esc(new Intl.NumberFormat('es-AR').format(n / 100)), block: section, validity, contact });
  const retreat = quote.preset === 'retreat-default' || quote.preset === 'retreat-premium';
  const variant = retreat ? ' quote-' + quote.preset : '';
  const heroPhoto = photo(data.image ? { src: data.image, alt: data.alt, caption: '' } : null, 'cover');
  return '<div class="quote-page' + variant + (quote.palette ? ' quote-palette-' + esc(quote.palette) : '') +
    '"><div class="hero quote-hero' + (retreat && heroPhoto ? ' quote-hero-with-photo' : '') + '">' +
    (retreat ? heroPhoto : '') + '<div class="quote-hero-copy"><p class="eyebrow">' + esc(PROPOSAL_PRESETS[quote.preset]?.label ?? 'Propuesta personalizada') + ' · Pueblo Mágico</p><h1>' +
    esc(quote.heroTitle || data.title || 'Vista previa sin título') + '</h1>' + (summary ? '<p class="facts">' + summary + '</p>' : '') +
    line(quote.heroNote || '') +
    line(data.intro) + '<p class="quote-validity">' + (quote.status === 'preliminary' ? 'Propuesta preliminar · ' : '') + esc(validity) + '</p></div>' +
    '</div>' + (retreat ? '' : heroPhoto) +
    (nav.length ? '<nav class="quote-nav" aria-label="Secciones del presupuesto">' +
      nav.map(([id, label]) => '<a href="#' + esc(id) + '">' + esc(label) + '</a>').join('') + '</nav>' : '') +
    quote.blocks.map(block => section(block)).join('') + pricing +
    (data.terms ? '<section id="condiciones" class="page-section"><h2>Condiciones</h2>' + line(data.terms) + '</section>' : '') +
    (contact ? '<section id="contacto" class="page-section"><h2>Próximo paso</h2><a class="button" rel="noreferrer" href="' + esc(contact) + '">' + esc(quote.contact!.label) + '</a></section>' : '') +
    '</div>';
}
