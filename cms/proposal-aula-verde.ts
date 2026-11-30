import type { ProposalContent } from './content.ts';
import { optionTotals } from './proposal-layout.ts';
import { ArrowDown, ArrowRight, BookOpen, Check, Compass, Home, Leaf, MapPin, Mountain, Plus, Users, Utensils, type LucideIcon } from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const icon = (Icon: LucideIcon, size = 20) => renderToStaticMarkup(createElement(Icon, { size, 'aria-hidden': true }));

type Format = {
  esc: (value: string) => string;
  anchor: (id: string) => string;
  rate: (cents: number) => string;
  block: (block: NonNullable<ProposalContent['composer']>['blocks'][number]) => string;
  validity: string;
  contact: string;
};

export function aulaVerdeProposal(data: ProposalContent, { esc, anchor, rate, block, validity, contact }: Format) {
  const quote = data.composer!;
  const client = esc(data.client);
  const dates = esc(data.dates);
  const school = quote.preset === 'aula-verde-school';
  const options = quote.options.map((option, index) => ({
    ...option, letter: String.fromCharCode(65 + index), target: 'jornadas-' + (index + 1),
  }));
  const included = (options[0]?.scope.included ?? []).filter(item => options.every(option => option.scope.included.includes(item)));
  const itineraries = options.filter(option => option.itinerary.length);
  const blocks = quote.blocks;
  const logo = '<img src="/uploads/pueblo_magico_logo_marron.svg" width="112" height="58" alt="Pueblo Mágico">';
  const link = (id: string, title: string, style = '', mark = '') => '<a href="' + anchor(id) + '"' +
    (style ? ' class="' + style + '"' : '') + '>' + esc(title) + mark + '</a>';
  const button = (title: string, option?: typeof options[number]) => {
    if (!contact) return '';
    const href = new URL(contact);
    if (option && href.hostname === 'wa.me') {
      const message = href.searchParams.get('text') || 'Hola, quiero consultar por ' + data.title + '.';
      href.searchParams.set('text', message + ' Programa ' + option.letter + ' (' + option.duration + ').');
    }
    return '<a class="av-button" target="_blank" rel="noopener noreferrer" href="' +
      esc(href.href) + '">' + esc(title) + icon(ArrowRight, 18) + '</a>';
  };
  const image = (src: string, alt: string) => src.startsWith('/uploads/')
    ? '<img src="' + esc(src) + '" alt="' + esc(alt) + '" referrerpolicy="no-referrer">' : '';
  const paragraph = (text: string, style = '') => text ? '<p' + (style ? ' class="' + style + '"' : '') + '>' + esc(text) + '</p>' : '';
  const list = (items: readonly string[]) => items.length ? '<ul>' + items.map(item => '<li>' + icon(Check, 17) + esc(item) + '</li>').join('') + '</ul>' : '';
  const experience = blocks.find(section => section.id === 'experiencia' && section.type === 'list');
  const place = blocks.find(section => section.id === 'lugar' && section.type === 'text');
  const organization = blocks.find(section => section.id === 'organizacion' && section.type === 'list');
  const activities = blocks.filter(section => section !== experience && section !== place && section !== organization);
  const nav = [
    ...(experience ? [['experiencia', 'La experiencia']] : []),
    ...(options.length ? [['programas', 'Programas']] : []),
    ...(place ? [['lugar', 'El lugar']] : []),
    ...activities.filter(section => section.id && section.showInNav).map(section => [section.id, section.navLabel || section.title]),
    ...(options.length ? [['inversion', 'Tarifas']] : []),
  ];
  const heroImage = image(data.image, data.alt);
  const programPrice = (option: typeof options[number]) => option.pricing.amountMinor === null
    ? '<p class="av-price">A confirmar</p>'
    : '<p class="av-price"><small>' + esc(data.currency) + '</small> ' + rate(option.pricing.amountMinor) + '</p>' +
      (option.pricing.mode === 'per_person' ? '<span>por estudiante · neto para agencia</span>' : '<span>por grupo</span>');
  const programTerms = (option: typeof options[number]) => {
    const { balanceMinor } = optionTotals(option.pricing);
    const distinct = option.scope.included.filter(item => !included.includes(item));
    const scope = [
      ['Incluye en este programa', distinct],
      ['No incluye', option.scope.excluded],
      ['Opcionales', option.scope.optional],
    ] as const;
    return (balanceMinor === null ? '' : paragraph('Seña a cuenta: ' + data.currency + ' ' + rate(option.pricing.advanceMinor!) +
      ' · Saldo: ' + data.currency + ' ' + rate(balanceMinor), 'av-small')) +
      scope.map(([title, items]) => items.length ? '<div class="av-rate-scope"><h4>' + title + '</h4>' +
        '<ul>' + items.map(item => '<li>' + esc(item) + '</li>').join('') + '</ul></div>' : '').join('');
  };
  return '<div class="av360' + (school ? ' av-school' : '') + (quote.palette ? ' av-palette-' + esc(quote.palette) : '') + '"><header class="av-header">' +
    '<a href="' + anchor('inicio') + '" aria-label="Pueblo Mágico, inicio de la propuesta">' + logo + '</a>' +
    '<nav aria-label="Secciones de la propuesta">' + nav.map(([id, title]) => link(id, title)).join('') + '</nav>' +
    (contact ? link('contacto', 'Conversemos', 'av-outline', icon(ArrowRight, 15)) : '') + '</header>' +
    '<section id="inicio" class="av-hero' + (heroImage ? '' : ' av-no-photo') + '"><div class="av-hero-copy"><p class="av-eyebrow">Pueblo Mágico' +
    (client ? ' × ' + client : '') + (dates ? ' · ' + dates : '') + '</p><h1>' +
    (quote.heroTitle ? esc(quote.heroTitle) : school ? 'Aula Verde' : 'Aprender afuera.<br><em>Descubrir más.</em>') + '</h1>' +
    paragraph(data.intro, 'av-lead') + paragraph(quote.heroNote || (school ? 'Campamentos educativos · Sierras de Córdoba' :
      'Una propuesta de campamentos educativos inmersivos en las Sierras Grandes de Córdoba.'), 'av-hero-note') +
    (options.length ? link('programas', 'Conocé los programas', 'av-button', icon(ArrowRight, 18)) + link('inversion', 'Ver propuesta para la agencia', 'av-text-link', icon(ArrowDown, 15)) : '') +
    '</div>' + (heroImage ? '<figure>' + heroImage + '<figcaption>El territorio también enseña.</figcaption></figure>' : '') +
    '</section><div class="av-facts"><span>' + icon(MapPin) + 'Los Gigantes, Córdoba</span>' +
    (options.length ? '<span>' + icon(Mountain) + esc([...new Set(options.map(option => option.duration).filter(Boolean))].join(' / ')) + '</span>' : '') +
    (data.guests ? '<span>' + icon(Users) + esc(data.guests) + '</span>' : '') + '</div>' +
    (experience?.type === 'list' ? '<section id="experiencia" class="av-section"><div class="av-section-heading"><div><p class="av-eyebrow">Aprendizaje que se vive</p><h2>' +
      esc(experience.title) + '</h2></div>' + paragraph(experience.body) + '</div><div class="av-pillars">' +
      experience.items.map((item, i) => '<article>' + icon([Compass, Users, BookOpen, Leaf][i % 4], 34) +
        '<h3>' + esc(item.title) + '</h3>' + paragraph(item.text) + '</article>').join('') + '</div></section>' : '') +
    (options.length ? '<section id="programas" class="av-section av-programs"><p class="av-eyebrow">Un propósito compartido</p><h2>' +
      (options.length > 1 ? 'Dos formas de vivir Aula Verde.' : 'El programa de Aula Verde.') + '</h2><div class="av-program-grid">' +
      options.map(option => '<article><span class="av-eyebrow">Programa ' + option.letter + '</span><h3>' + esc(option.title) + '</h3>' +
        paragraph(option.duration, 'av-duration') + paragraph(option.description) + list(option.highlights ?? option.scope.included) +
        (option.itinerary.length ? link('itinerario', 'Ver itinerarios', 'av-text-link', icon(ArrowRight, 17)) : '') + '</article>').join('') +
      '</div></section>' : '') +
    (itineraries.length ? '<section id="itinerario" class="av-itinerary"><div class="av-section"><div class="av-section-heading"><div>' +
      '<p class="av-eyebrow">El recorrido, día por día</p><h2>Así se vive la experiencia.</h2></div></div>' +
      '<fieldset class="av-itinerary-programs"><legend class="av-visually-hidden">Elegir programa</legend>' +
      itineraries.map((option, i) => '<input type="radio" class="av-visually-hidden" name="itinerario-programa" id="elegir-' +
        option.target + '" aria-controls="' + option.target + '"' + (i === 0 ? ' checked' : '') + '>' +
        '<label for="elegir-' + option.target + '">Programa ' + option.letter + (option.duration ? ' · ' + esc(option.duration) : '') +
        '</label><div class="av-days" id="' + option.target + '">' + option.itinerary.map((day, index) =>
        '<article><span class="av-day-number">' + String(index + 1).padStart(2, '0') + '</span><h3>' + esc(day.title) + '</h3>' +
        paragraph(day.text) + (day.purpose ? '<span class="av-purpose">' + esc(day.purpose) + '</span>' : '') +
        '</article>').join('') + '</div>').join('') + '</fieldset></div></section>' : '') +
    (place?.type === 'text' ? '<section class="av-place" id="lugar">' + (place.image ? image(place.image.src, place.image.alt) : '') +
      '<div>' + (place.textAlign === 'center' ? '<div class="quote-text-centered">' : '<div>') +
      '<p class="av-eyebrow">Pueblo Mágico · Los Gigantes</p><h2>' + esc(place.title) + '</h2>' + paragraph(place.body) + '</div>' +
      '<ul><li>' + icon(Home) + 'Alojamiento grupal</li><li>' + icon(Utensils) + 'Comidas compartidas</li><li>' +
      icon(Mountain) + 'Espacios para aprender y encontrarse</li></ul></div></section>' : '') +
    (organization?.type === 'list' ? '<section id="organizacion" class="av-section"><p class="av-eyebrow">Una experiencia preparada en conjunto</p><h2>' +
      esc(organization.title) + '</h2><div class="av-process">' + organization.items.map((item, i) =>
        '<article><span class="av-eyebrow">' + String(i + 1).padStart(2, '0') + '</span><h3>' + esc(item.title) + '</h3>' +
        paragraph(item.text) + '</article>').join('') + '</div>' + (organization.body ? '<details><summary>Cómo nos organizamos con ' +
          client + ' y el colegio' + icon(Plus, 19) + '</summary><div class="av-responsibilities">' + paragraph(organization.body, 'multiline') + '</div></details>' : '') + '</section>' : '') +
    activities.map(block).join('') +
    (options.length ? '<section class="av-rates" id="inversion"><div class="av-section"><p class="av-eyebrow">Propuesta comercial para ' +
      client + '</p><h2>Tarifas netas para la agencia.</h2>' + paragraph(data.guests, 'av-rates-intro') +
      '<div class="av-rate-grid">' + options.map(option => '<article><span class="av-eyebrow">Programa ' + option.letter + ' · ' +
        esc(option.duration) + '</span>' + programPrice(option) + programTerms(option) +
        button('Consultar Programa ' + option.letter, option) + '</article>').join('') + '</div>' +
      paragraph(included.length ? 'Incluye ' + included.join(', ') + '.' : '') +
      paragraph(data.terms, 'multiline') + paragraph(data.validThrough ? validity : '', 'av-small') + '</div></section>' : '') +
    (contact ? '<section class="av-contact" id="contacto"><p class="av-eyebrow">Una primera escuela, un proyecto compartido</p>' +
      '<h2>Diseñemos la próxima<br>experiencia juntos.</h2>' +
      '<p>Elegimos el formato, acordamos los objetivos del grupo y coordinamos fechas, programa y logística.</p>' +
      button(quote.contact!.label) + '</section>' : '') +
    '<footer class="av-footer">' + logo + '<span>Los Gigantes, Córdoba, Argentina</span><span>Aula Verde' +
    (client ? ' × ' + client : '') + (dates ? ' · ' + dates : '') + '</span></footer></div>';
}
