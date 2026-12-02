export const pricingBackgrounds = {
  paper: { label: 'Blanco cálido', color: '#FDFBF7' },
  sand: { label: 'Arena', color: '#F4EFE6' },
  cream: { label: 'Crema dorada', color: '#FFFBEC' },
  clay: { label: 'Terracota clara', color: '#FAF3ED' },
  sage: { label: 'Salvia', color: '#DCEADF' },
} as const;

export const pricingAccents = {
  forest: { label: 'Verde foresta', color: '#005333', foreground: '#FFFFFF', ink: '#005333' },
  terracotta: { label: 'Terracota', color: '#8A351E', foreground: '#FFFFFF', ink: '#8A351E' },
  gold: { label: 'Oro cálido', color: '#D4AF37', foreground: '#2A1708', ink: '#684A0A' },
} as const;

export const teamLayouts = {
  'centered-third': 'Centradas · 1/3 en escritorio',
  'centered-two-thirds': 'Centradas · 2/3 en escritorio',
} as const;
export const teamCardBackgrounds = {
  white: { label: 'Blanco', color: '#FFFFFF' },
  ...pricingBackgrounds,
} as const;

export const faqIcons = {
  backpack: 'Mochila',
  help: 'Pregunta',
  messages: 'Conversación',
  clock: 'Horario',
  info: 'Información',
  mountain: 'Montaña',
  calendar: 'Calendario',
  pin: 'Lugar',
  bed: 'Alojamiento',
  food: 'Comidas',
  flame: 'Fuego',
  users: 'Personas',
  leaf: 'Naturaleza',
  heart: 'Corazón',
  check: 'Incluido',
} as const;

export type PricingColors = {
  background?: keyof typeof pricingBackgrounds;
  accent?: keyof typeof pricingAccents;
  button?: keyof typeof pricingAccents;
};

export const eventLayoutContract = {
  revision: 1,
  cardIcons,
  pricing: {
    sources: { manual: 'Tarjetas manuales', reservas: 'Desde Reservas' },
    reservas: {
      showPaymentPlans: { type: 'boolean', default: false, label: 'Mostrar planes de pago' },
      paymentPlansLayouts: { cards: 'En cada tarjeta', below: 'Detalle debajo de las tarjetas', summary: 'Resumen debajo de las tarjetas' },
    },
    backgrounds: pricingBackgrounds,
    accents: pricingAccents,
    defaultColors: {
      standard: { background: 'paper', accent: 'forest', button: 'forest' },
      highlighted: { background: 'cream', accent: 'terracotta', button: 'forest' },
    },
    limits: { features: 12, featureLength: 180, badgeLength: 48 },
  },
  team: {
    layouts: teamLayouts,
    backgrounds: teamCardBackgrounds,
    draftPaths: {
      layout: 'sections.<teamIndex>.layout',
      background: 'sections.<teamIndex>.items.<memberIndex>.background',
    },
  },
  faq: { icons: faqIcons },
} as const;
import { cardIcons } from './card-icons.ts';
