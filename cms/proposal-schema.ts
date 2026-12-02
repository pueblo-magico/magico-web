import { PROPOSAL_PALETTES, PROPOSAL_PRESETS, PROPOSAL_PRICE_MODES, PROPOSAL_SECTION_TYPES, PROPOSAL_SERVICES_LAYOUTS, PROPOSAL_TEXT_ALIGNS } from './proposal-layout.ts';
import { ICON_NAMES, LIST_LAYOUTS } from './event-layout.ts';
import { compositionProperties } from './builder-draft-schema.ts';
import { RETREAT_LAYOUT } from './retreat-template.ts';

const text = (maxLength: number) => ({ type: 'string', maxLength });
const enumOf = (values: readonly string[]) => ({ type: 'string', enum: values });
const list = (items: object, maxItems: number) => ({ type: 'array', items, maxItems });
const obj = (properties: object, required: string[] = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
const nullable = (value: object) => ({ anyOf: [value, { type: 'null' }] });
const integer = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });
const boolean = { type: 'boolean' };
const date = { anyOf: [{ type: 'string', format: 'date' }, { const: '' }] };
const id = (n: number) => ({ ...text(n), pattern: '^(?:[a-z][a-z0-9]*(?:-[a-z0-9]+)*)?$' });
const localImage = { ...text(500), pattern: '^(?:/uploads/.*)?$' };
const photo = obj({ src: localImage, alt: text(180), caption: text(180) });
const props = { id: id(64), title: text(110), subtitle: text(160), body: text(3600), navLabel: text(48), showInNav: boolean };
const blockProps = {
  text: { image: nullable(photo), imagePosition: enumOf(['left', 'right', 'stacked']),
    textAlign: { ...enumOf(PROPOSAL_TEXT_ALIGNS), description: 'Alineación del título, subtítulo y texto de este bloque. Usá center para centrar una sección de vigencia.' } },
  list: { layout: enumOf(LIST_LAYOUTS), items: list(obj({ title: text(120), text: text(800), icon: enumOf(['', ...ICON_NAMES]), image: nullable(photo) }), 20) },
  gallery: { layout: enumOf(['grid', 'rail']), items: list(photo, 16) },
  faq: { items: list(obj({ question: text(180), answer: text(2400) }), 18) },
  team: { items: list(obj({ name: text(110), role: text(100), text: text(1000), image: nullable(photo), link: text(500) }), 15) },
  composition: compositionProperties(true),
};
const block = { oneOf: PROPOSAL_SECTION_TYPES.map(type => obj({ type: { const: type }, ...props, ...blockProps[type] }, ['type'])) };
const amount = nullable(integer(0, 1_000_000_000));
const option = obj({
  id: id(40), title: text(110), duration: text(130), description: text(1800), recommended: boolean,
  pricing: obj({ mode: enumOf(PROPOSAL_PRICE_MODES), amountMinor: amount, quantity: nullable(integer(1, 10000)), advanceMinor: amount }),
  scope: obj({ included: list(text(280), 16), excluded: list(text(280), 16), optional: list(text(280), 16) }),
  highlights: list(text(280), 16),
  itinerary: list(obj({ title: text(110), text: text(1600), purpose: text(160) }), 16),
});

export const proposalContract = {
  revision: 7,
  cardIcons,
  presets: PROPOSAL_PRESETS,
  draftSchema: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'Mágico Web CMS · Presupuesto compuesto',
    description: 'Estructura del borrador. La acción validate verifica además vigencia y reglas comerciales.',
    ...obj({
      kind: { const: 'proposal' }, title: text(110), intro: text(1800), image: localImage, alt: text(180),
      client: text(180), dates: text(180), guests: text(100), validThrough: date,
      currency: enumOf(['ARS', 'USD']), terms: text(3200), includes: text(3200),
      lines: list(obj({ label: text(160), quantity: integer(1, 10000), amountMinor: amount }), 40),
      sections: list(obj({ title: text(95), text: text(3200), image: localImage, alt: text(180) }), 10),
      composer: obj({
        preset: enumOf(Object.keys(PROPOSAL_PRESETS)), status: enumOf(['preliminary', 'firm']),
        heroTitle: text(110), heroNote: text(300), palette: enumOf(PROPOSAL_PALETTES),
        retreatLayout: { const: RETREAT_LAYOUT,
          description: 'Identifica el diseño del constructor para Retiro Estándar y Premium. La plantilla lo asigna al crear. Conservá este valor al editar.' },
        servicesLayout: { ...enumOf(PROPOSAL_SERVICES_LAYOUTS),
          description: 'Dónde mostrar Incluye y No incluye. per_offer los muestra dentro de cada opción. below_offers agrupa ambos debajo de las tarjetas y distingue las diferencias por opción.' },
        linkExpiresOn: date, options: list(option, 6), blocks: list(block, 10),
        contact: nullable(obj({ label: text(70), href: text(500) })),
      }),
    }, ['composer']),
  },
};
import { cardIcons } from './card-icons.ts';
