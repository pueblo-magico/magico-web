import type { ProposalContent } from '../../cms/content.ts';
import { escape } from '../../cms/escape.ts';
import { optionTotals } from '../../cms/proposal-layout.ts';
import { renderProposalSection, renderProposalText } from '../../cms/proposal-markup.ts';
import { serviceList, serviceLists, servicesBelowOffers } from '../../cms/proposal-services.ts';
import { websiteOrigin } from './runtime.ts';

export function composedProposalPreview(data: ProposalContent) {
  const quote = data.composer;
  if (!quote) return '';

  const currency = new Intl.NumberFormat('es-AR', { style: 'currency', currency: data.currency, currencyDisplay: 'code' });
  const money = (amount: number) => currency.format(amount / 100);
  const line = (value: string) => value ? '<p>' + escape(value) + '</p>' : '';
  const blocks = quote.blocks.map(block => renderProposalSection(block, {
    esc: escape, rich: value => renderProposalText(value, escape), line,
    photo: photo => photo?.src.startsWith('/uploads/')
      ? '<figure><img src="' + escape(new URL(photo.src, websiteOrigin).href) + '" alt="' + escape(photo.alt) +
        '" loading="lazy">' + (photo.caption ? '<figcaption>' + escape(photo.caption) + '</figcaption>' : '') + '</figure>'
      : '',
  })).join('');

  const servicesInCards = quote.servicesLayout !== 'below_offers';
  const options = quote.options.map(option => {
    const { mode, amountMinor, quantity, advanceMinor } = option.pricing;
    const { totalMinor, balanceMinor } = optionTotals(option.pricing);
    const rate = mode === 'per_person' && amountMinor !== null
      ? line(money(amountMinor) + ' por persona' + (quantity === null ? '' : ' × ' + quantity + ' personas')) : '';
    const total = line(totalMinor === null ? 'Total a confirmar' : 'Total: ' + money(totalMinor));
    const advance = advanceMinor !== null ? line('Seña: ' + money(advanceMinor)) : '';
    const balance = balanceMinor !== null ? line('Saldo: ' + money(balanceMinor)) : '';
    const itinerary = option.itinerary.length ? '<h4>Itinerario</h4><ol>' + option.itinerary.map(day =>
      '<li><strong>' + escape(day.title) + '</strong>' + line(day.purpose ?? '') + line(day.text) + '</li>').join('') + '</ol>' : '';
    return '<article class="quote-card"><h3>' + escape(option.title) + '</h3>' +
      line(option.recommended ? 'Opción recomendada' : '') + line(option.duration) + line(option.description) +
      rate + total + advance + balance + serviceList('Destacados', option.highlights ?? [], escape) +
      (servicesInCards ? serviceLists(option.scope, escape) : '') + serviceList('Opcionales', option.scope.optional, escape) + itinerary + '</article>';
  }).join('');
  return blocks + (options ? '<section id="inversion"><h2>Inversión y opciones</h2><div class="quote-grid">' + options + '</div>' +
    (servicesInCards ? '' : servicesBelowOffers(quote.options, escape)) + '</section>' : '');
}
