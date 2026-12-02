import { CalendarDays, ClipboardList, Globe, MapPin, Megaphone, PenLine, Sparkles, Users, BedDouble,
  ChefHat, Check, HeartHandshake, ShieldCheck } from 'lucide-react';

export const cardIcons = {
  globe: 'Página web', megaphone: 'Difusión', pen: 'Redacción y diseño',
  clipboard: 'Inscripciones', calendar: 'Calendario', sparkles: 'Producción',
  users: 'Personas', bed: 'Alojamiento', food: 'Alimentación', check: 'Incluido',
  handshake: 'Colaboración', shield: 'Privacidad', pin: 'Lugar',
} as const;
export type CardIcon = keyof typeof cardIcons;
export const cardIconNames = ['none', ...Object.keys(cardIcons) as CardIcon[]] as const;

export const cardIconComponents = { globe: Globe, megaphone: Megaphone, pen: PenLine, clipboard: ClipboardList,
  calendar: CalendarDays, sparkles: Sparkles, users: Users, bed: BedDouble, food: ChefHat, check: Check,
  handshake: HeartHandshake, shield: ShieldCheck, pin: MapPin };

export function inferServiceIcon(title: string): CardIcon {
  const words = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/landing|sitio|pagina|\bweb\b/.test(words)) return 'globe';
  if (/difusion|marketing|estrategia|comunicacion|convocatoria/.test(words)) return 'megaphone';
  if (/copy|diseno|piezas|redaccion|visual/.test(words)) return 'pen';
  if (/inscripci|registro|formularios/.test(words)) return 'clipboard';
  if (/coordina|agenda|cronograma|logistica/.test(words)) return 'calendar';
  return 'sparkles';
}
