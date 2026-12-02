import { COMPOSITION_LAYOUTS, ICON_NAMES, LIST_LAYOUTS, SECTION_TYPES } from './event-layout.ts';
import { faqIcons, pricingAccents, pricingBackgrounds, teamCardBackgrounds, teamLayouts } from './event-layout-schema.ts';
import { MAX_RESERVAS_PRICE_OPTIONS, RESERVAS_OPTION_CODE } from './reservas-event-pricing.ts';

const text = (maxLength: number) => ({ type: 'string', maxLength });
const enumeration = (values: readonly string[]) => ({ type: 'string', enum: values });
const array = (items: object, maxItems: number) => ({ type: 'array', items, maxItems });
const object = (properties: object, required: string[] = []) =>
  ({ type: 'object', properties, additionalProperties: false, ...(required.length ? { required } : {}) });
const nullable = (item: object) => ({ anyOf: [item, { type: 'null' }] });
const boolean = { type: 'boolean' };
const img = (local: boolean) => ({ ...text(500), pattern: local ? '^(?:/uploads/|$)' : '^(?:[Hh][Tt][Tt][Pp][Ss]://|/uploads/|$)' });
const photo = (local: boolean) => object({ src: img(local), alt: text(180), caption: text(180) });
const action = object({ label: text(70), href: text(500) });
const actions = array(action, 2);
const colors = object({
  background: enumeration(Object.keys(pricingBackgrounds)),
  accent: enumeration(Object.keys(pricingAccents)),
  button: enumeration(Object.keys(pricingAccents)),
});
const date = { anyOf: [{ type: 'string', format: 'date' }, { const: '' }] };
const sectionBase = {
  id: { ...text(64), pattern: '^(?:[a-z][a-z0-9]*(?:-[a-z0-9]+)*)?$' },
  title: text(110), subtitle: text(160), body: text(3600), navLabel: text(48), showInNav: boolean,
};

export function compositionProperties(localImages: boolean) {
  const image = nullable(photo(localImages));
  const components = {
    heading: { title: text(120) },
    text: { text: text(1600) },
    image: { image },
    button: { action },
    card: { title: text(120), text: text(1600), image, actions, icon: {
      ...enumeration(cardIconNames),
      description: 'Omit for the template default. Use none to hide the icon, or select a named icon.',
    } },
  };
  return {
    layout: enumeration(COMPOSITION_LAYOUTS),
    blocks: array({ oneOf: Object.entries(components).map(([type, fields]) =>
      object({ type: { const: type }, ...fields }, ['type'])) }, 16),
  };
}

const eventPhoto = nullable(photo(false));
const sectionFields = {
  text: { image: eventPhoto, imagePosition: enumeration(['left', 'right', 'stacked']) },
  list: { layout: enumeration(LIST_LAYOUTS), items: array(object({
    title: text(120), text: text(800), icon: enumeration(['', ...ICON_NAMES]), image: eventPhoto,
  }), 20) },
  pricing: { source: enumeration(['manual', 'reservas']), items: array(object({
    title: text(100), amountMinor: nullable({ type: 'integer', minimum: 0, maximum: 1_000_000_000 }),
    currency: enumeration(['ARS', 'USD']), unit: text(80), text: text(1000), highlighted: boolean,
    action: nullable(action), colors, badge: text(48), features: array(text(180), 12),
  }), 8), bookingUrl: text(500), showPaymentPlans: boolean, paymentPlansLayout: enumeration(['cards', 'below', 'summary']),
    optionColors: { type: 'object', maxProperties: MAX_RESERVAS_PRICE_OPTIONS,
      propertyNames: { pattern: RESERVAS_OPTION_CODE.source }, additionalProperties: colors } },
  team: { layout: enumeration(Object.keys(teamLayouts)), items: array(object({
    name: text(110), role: text(100), text: text(1000), image: eventPhoto, link: text(500),
    background: enumeration(Object.keys(teamCardBackgrounds)),
  }), 15) },
  testimonials: { items: array(object({ name: text(120), text: text(1600), image: eventPhoto, videoId: text(11) }), 15) },
  faq: { items: array(object({ question: text(180), answer: text(2400), icon: enumeration(Object.keys(faqIcons)) }), 18) },
  gallery: { layout: enumeration(['grid', 'rail']), items: array(photo(false), 16) },
  cta: { image: eventPhoto, actions },
  composition: compositionProperties(false),
};
const sections = {
  oneOf: [
    ...SECTION_TYPES.map(type => object({ type: { const: type }, ...sectionBase, ...sectionFields[type] }, ['type'])),
    object({ title: text(95), text: text(3200), image: img(false), alt: text(180) }),
  ],
};
export const eventDraftSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Mágico Web CMS · Evento o landing',
  ...object({
    kind: { const: 'event' }, pageType: { const: 'landing' }, title: text(110), intro: text(1800),
    image: img(false), alt: text(180), start: date, end: date, location: text(220), showInAgenda: boolean,
    ctaLabel: text(64), ctaUrl: text(500),
    hero: object({ subtitle: text(160), description: text(1800), tagsAbove: array(text(48), 6), tagsBelow: array(text(48), 6), actions }),
    sections: array(sections, 16),
  }),
};
import { cardIconNames } from './card-icons.ts';
