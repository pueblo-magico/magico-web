import type { ProposalContent } from './content.ts';
import { optionTotals, type ProposalSection } from './proposal-layout.ts';
import { serviceList, serviceLists, servicesBelowOffers } from './proposal-services.ts';
import { iconMarkup } from './card-icon-markup.ts';
import type { CardIcon } from './card-icons.ts';
import { WA_MAGICO } from '../src/data/config.ts';

type Render = {
  esc: (text: string) => string;
  rich: (text: string) => string;
  section: (block: ProposalSection, options?: { headingIcon?: CardIcon; detailsFirst?: boolean; serviceIcons?: boolean }) => string;
  validity: string;
  contact: string;
  previewFrame: boolean;
};

const brandLogo = '<img src="/uploads/pueblo_magico_logo_marron.svg" width="112" height="58" alt="Pueblo Mágico">';

export function retreatProposal(data: ProposalContent, { esc, rich, section, validity, contact, previewFrame }: Render) {
  const quote = data.composer!;
  const premium = quote.preset === 'retreat-premium';
  const standardWhatsApp = 'https://wa.me/' + WA_MAGICO;
  const retreatContact = contact || (premium ? '' : standardWhatsApp);
  const hasFormat = !premium && quote.blocks.some(block => block.id === 'formato' && block.type === 'text');
  const meals = hasFormat ? quote.blocks.find(block => block.id === 'alimentacion') : undefined;
  const hasClosing = quote.blocks.some(block => block.id === 'cierre' && block.type === 'text');
  const servicesInCards = quote.servicesLayout !== 'below_offers';
  const anchor = (id: string) => (previewFrame ? 'about:srcdoc' : '') + '#' + id;
  const amount = (value: number) => esc(new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(value / 100));
  const paragraph = (text: string, cls = '') => text ? '<p' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(text) + '</p>' : '';
  const photo = (src: string, alt: string, cover = false) => src.startsWith('/uploads/')
    ? '<img src="' + esc(src) + '" alt="' + esc(alt) + '" referrerpolicy="no-referrer"' +
      (cover ? ' fetchpriority="high"' : ' loading="lazy"') + '>' : '';
  const contactButton = (label: string, production = false, secondary = false, destination = contact) => {
    if (!destination || !label) return '';
    const href = new URL(destination);
    if (href.origin === 'https://wa.me' && (production || !href.searchParams.has('text'))) {
      const name = data.client ? ' Soy ' + data.client + '.' : '';
      href.searchParams.set('text', production
        ? 'Hola Pueblo Mágico.' + name + ' Quiero solicitar un presupuesto separado para los servicios de producción.'
        : 'Hola Pueblo Mágico.' + name + ' Quiero conversar sobre la propuesta de retiro' + (data.dates ? ' de ' + data.dates : '') + '.');
    }
    return '<a class="retreat-button' + (secondary ? ' retreat-button-outline' : '') + '" href="' + esc(href.href) +
      '" target="_blank" rel="noopener noreferrer">' + esc(label) + '<span aria-hidden="true"> →</span></a>';
  };
  const optionCards = quote.options.map(option => {
    const { mode, amountMinor, quantity, advanceMinor } = option.pricing;
    const { totalMinor, balanceMinor } = optionTotals(option.pricing);
    const hasPrice = mode !== 'pending' && amountMinor !== null;
    const amountLabel = mode === 'per_person' ? 'por persona' : 'por grupo';
    return '<article class="retreat-rate' + (option.recommended ? ' retreat-rate-featured' : '') + '" id="opcion-' + esc(option.id) + '">' +
      paragraph(option.title, 'retreat-eyebrow') +
      (premium ? paragraph(option.duration, 'retreat-duration') : '') +
      '<div class="retreat-amount">' + (hasPrice
        ? '<strong>$ ' + amount(amountMinor) + '</strong><span>' + esc(data.currency) +
          (option.title.toLowerCase().includes(amountLabel) ? '' : ' · ' + amountLabel) + '</span>'
        : '<strong>A confirmar</strong>') + '</div>' +
      paragraph(option.description) +
      (mode === 'per_person' && totalMinor !== null ? paragraph('Total para ' + quantity + ': ' + data.currency + ' ' + amount(totalMinor)) : '') +
      (balanceMinor === null ? '' : paragraph('Seña: ' + data.currency + ' ' + amount(advanceMinor!) + ' · Saldo: ' + data.currency + ' ' + amount(balanceMinor))) +
      (servicesInCards ? serviceLists(option.scope, esc) : '') + serviceList('Opcionales', option.scope.optional, esc) +
      (option.highlights?.length ? serviceList('Actividades destacadas', option.highlights, esc) : '') +
      (option.itinerary.length ? '<details><summary>Ver itinerario</summary><ol>' + option.itinerary.map(day =>
        '<li><strong>' + esc(day.title) + '</strong>' + paragraph(day.text) + paragraph(day.purpose || '') + '</li>').join('') + '</ol></details>' : '') +
      (premium ? contactButton('Coordinar esta opción') : '') + '</article>';
  }).join('');
  const pricing = quote.options.length
    ? '<section id="inversion" class="retreat-section retreat-premium-pricing"><div class="retreat-inner">' +
      paragraph('Inversión', 'retreat-eyebrow') + '<h2>' + (premium ? 'Una propuesta integral, exclusiva y personalizada.' : 'Inversión') + '</h2>' +
      '<div class="retreat-rate-grid">' + optionCards + '</div>' +
      (!servicesInCards ? servicesBelowOffers(quote.options, esc) : '') +
      (premium && data.terms ? '<div class="retreat-terms" id="condiciones"><h3>Condiciones generales</h3>' + rich(data.terms) + '</div>' : '') +
      '</div></section>' : '';
  const heading = (block: ProposalSection) => paragraph(block.subtitle, 'retreat-eyebrow') + '<h2>' + esc(block.title) + '</h2>';
  const facts: { label: string; value: string; icon: CardIcon }[] = [
    { label: 'Grupo estimado', value: data.guests, icon: 'users' },
    { label: 'Fecha prevista', value: data.dates, icon: 'calendar' },
    { label: 'Duración', value: quote.options[0]?.duration || '', icon: 'bed' },
  ];
  const format = (block: Extract<ProposalSection, { type: 'text' }>) =>
    '<section id="formato" class="retreat-section retreat-format"><div class="retreat-inner">' +
    heading(block) + rich(block.body) + (block.image ? photo(block.image.src, block.image.alt) : '') +
    '<div class="retreat-format-grid"><div class="retreat-format-card">' +
    '<dl class="retreat-facts">' + facts.filter(({ value }) => value)
      .map(({ label, value, icon }) => '<div>' + iconMarkup(icon) + '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>').join('') +
    '</dl><div id="inversion">' + optionCards + '</div></div>' +
    (meals ? '<div class="retreat-meals">' + section(meals, { headingIcon: 'food', detailsFirst: true }) + '</div>' : '') + '</div>' +
    (!servicesInCards ? servicesBelowOffers(quote.options, esc) : '') + '</div></section>';
  const closing = (block: Extract<ProposalSection, { type: 'text' }>) => {
    const backdrop = block.image ? photo(block.image.src, block.image.alt) : '';
    return '<section id="cierre" class="retreat-section retreat-closing' + (backdrop ? ' retreat-closing-photo' : '') + '">' +
      backdrop + '<div class="retreat-inner">' +
      (!premium ? '<div class="retreat-closing-icon">' + iconMarkup('handshake', 25) + '</div>' : '') +
      paragraph(block.subtitle || (!premium && data.client ? data.client + ', esta propuesta fue pensada para tu grupo' : ''), 'retreat-eyebrow') +
      '<h2>' + esc(block.title) + '</h2>' + rich(block.body) +
      contactButton(premium ? 'Coordinar detalles de la propuesta' : 'Hablar con Pueblo Mágico', false, false, retreatContact) +
      '<div class="retreat-private-note">' + (!premium ? iconMarkup('shield', 19) : '') +
      paragraph('Propuesta personalizada y no indexada. ' + validity + '.') + '</div></div></section>';
  };
  let renderedPricing = false;
  const sections = quote.blocks.map(block => {
    if (block === meals) return '';
    if (hasFormat && block.id === 'formato' && block.type === 'text') return format(block);
    if (block.id === 'cierre' && block.type === 'text') return closing(block);
    const before = premium && block.id === 'equipo' && !renderedPricing ? pricing : '';
    if (before) renderedPricing = true;
    const production = !premium && block.id === 'consulta-produccion';
    const hasProductionButton = production && block.type === 'composition' && block.blocks.some(component =>
      (component.type === 'button' && component.action.href && component.action.label) ||
      (component.type === 'card' && component.actions.some(action => action.href && action.label)));
    return before + '<div class="retreat-section retreat-slot-' + esc(block.id) + '"><div class="retreat-inner">' +
      (production ? '<div class="retreat-production-cta">' : '') +
      section(block, !premium && block.id === 'produccion' ? { serviceIcons: true } : undefined) +
      (production && !hasProductionButton
        ? contactButton('Pedir presupuesto de producción', true, false,
          contact && new URL(contact).origin === 'https://wa.me' ? contact : standardWhatsApp) : '') +
      (production ? '</div>' : '') + '</div></div>';
  }).join('');
  const standardTitle = data.client ? esc(data.client) + ', esta experiencia <em>fue pensada para vos y tu grupo.</em>'
    : esc(data.title || 'Tu propuesta integral en la montaña');
  const premiumDefaultTitle = 'Un territorio extraordinario para una experiencia transformadora.';
  const title = quote.heroTitle === premiumDefaultTitle
    ? 'Un territorio extraordinario para una <em>experiencia transformadora.</em>'
    : quote.heroTitle ? esc(quote.heroTitle) : standardTitle;
  const home = previewFrame ? anchor('inicio') : '/';
  return '<div class="retreat-template' + (premium ? ' retreat-premium' : ' retreat-standard') +
    (quote.palette ? ' retreat-palette-' + esc(quote.palette) : '') + '">' +
    '<header class="retreat-header"><a href="' + home + '">' + brandLogo + '</a><span>Pueblo Mágico · Los Gigantes</span></header>' +
    '<div class="retreat-validity"><span>' + (!premium ? iconMarkup('calendar', 14) : '') + esc(validity) + '</span></div>' +
    '<section id="inicio" class="retreat-hero">' + photo(data.image, data.alt, true) +
    '<div class="retreat-inner"><p class="retreat-location retreat-location-place">' + iconMarkup('pin', 15) +
    (premium ? 'Sierras Grandes · Córdoba' : 'Pueblo Mágico · Los Gigantes') + '</p>' +
    (premium ? paragraph(data.dates, 'retreat-location') : '') +
    paragraph(quote.heroNote || '', 'retreat-eyebrow') +
    (premium && data.client ? paragraph('Pueblo Mágico × ' + data.client, 'retreat-client') : '') +
    '<h1>' + title + '</h1>' + paragraph(data.intro, 'retreat-lead') +
    '<div class="retreat-hero-actions">' +
    (premium && quote.options.length ? '<a class="retreat-button" href="' + anchor('inversion') + '">Conocer la propuesta <span aria-hidden="true">→</span></a>' : '') +
    contactButton(quote.contact?.label || (premium ? '' : 'Conversar sobre la propuesta'), false, premium,
      retreatContact) +
    (!premium ? '<div class="retreat-summary">' + [data.guests, data.dates, 'All inclusive'].filter(Boolean).map(value => '<span>' + esc(value) + '</span>').join('') + '</div>' : '') +
    '</div></div></section>' + sections +
    (hasFormat || renderedPricing ? '' : pricing) +
    (premium && !quote.options.length && data.terms ? '<section class="retreat-section" id="condiciones"><div class="retreat-inner"><h2>Condiciones generales</h2>' + rich(data.terms) + '</div></section>' : '') +
    (hasClosing ? '' : contactButton(quote.contact?.label || '')) +
    '<footer class="retreat-footer"><a href="' + home + '">' + brandLogo + '</a><p>Pueblo Mágico · Los Gigantes, Córdoba</p></footer></div>';
}
