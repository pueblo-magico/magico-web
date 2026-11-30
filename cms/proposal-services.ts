import type { QuoteOption } from './proposal-layout.ts';

type Services = Pick<QuoteOption['scope'], 'included' | 'excluded'>;
type Escape = (value: string) => string;

export function serviceList(label: string, items: string[], esc: Escape) {
  return items.length ? '<div class="quote-service-list"><h4>' + label + '</h4><ul>' +
    items.map(item => '<li>' + esc(item) + '</li>').join('') + '</ul></div>' : '';
}

export function serviceLists(scope: Services, esc: Escape) {
  const lists = serviceList('Incluye', [...new Set(scope.included)], esc) +
    serviceList('No incluye', [...new Set(scope.excluded)], esc);
  return lists ? '<div class="quote-service-lists">' + lists + '</div>' : '';
}

export function servicesBelowOffers(options: { title: string; scope: Services }[], esc: Escape) {
  const commonFor = (key: keyof Services) => (options[0]?.scope[key] ?? [])
    .filter(item => options.every(option => option.scope[key].includes(item)));
  const common = { included: commonFor('included'), excluded: commonFor('excluded') };
  const shared = serviceLists(common, esc);
  const differences = options.map(({ title, scope }) => {
    const details = serviceLists({
      included: scope.included.filter(item => !common.included.includes(item)),
      excluded: scope.excluded.filter(item => !common.excluded.includes(item)),
    }, esc);
    return details ? '<div class="quote-service-offer"><h3>' + esc(title) + '</h3>' + details + '</div>' : '';
  }).join('');
  if (!shared && !differences) return '';
  return '<div class="quote-services-below"><h3>Servicios</h3>' +
    (shared && differences ? '<p>En todas las opciones</p>' : '') + shared + differences + '</div>';
}
