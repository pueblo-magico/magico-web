export type CalendarEventCard = {
  showInMainEvents?: boolean;
  startDate?: string;
  endDate?: string;
};

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const EVENT_TIME_ZONE = 'America/Argentina/Cordoba';
const calendarMonth = {
  es: new Intl.DateTimeFormat('es-AR', { month: 'long', timeZone: 'UTC' }),
  en: new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }),
};

function readCalendarDate(value: string) {
  if (!DATE_KEY_PATTERN.test(value)) return null;
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return { date, day: date.getUTCDate(), month: date.getUTCMonth(), year: date.getUTCFullYear() };
}

export function formatCalendarEventDates(start: string, end: string, language: 'es' | 'en' = 'es') {
  const first = readCalendarDate(start);
  if (!first) return '';
  const last = end > start ? readCalendarDate(end) : null;
  const month = (value: typeof first) => calendarMonth[language].format(value.date);
  const label = (value: typeof first, days: string, showYear: boolean) => language === 'en'
    ? month(value) + ' ' + days + (showYear ? ', ' + value.year : '')
    : days + ' ' + month(value) + (showYear ? ' ' + value.year : '');
  if (!last) return label(first, String(first.day), true);
  if (first.month === last.month && first.year === last.year) {
    return label(first, first.day + '–' + last.day, true);
  }
  return label(first, String(first.day), first.year !== last.year) + ' – ' + label(last, String(last.day), true);
}

export const getEventCalendarDateKey = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: EVENT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));

  return `${values.year}-${values.month}-${values.day}`;
};

export const shouldShowUpcomingEvent = (
  card: CalendarEventCard,
  today = getEventCalendarDateKey(),
) => {
  const finalDate = card.endDate || card.startDate;
  if (!finalDate || !DATE_KEY_PATTERN.test(finalDate)) return true;

  return finalDate >= today;
};

export const shouldShowMainCalendarEvent = (
  card: CalendarEventCard,
  today = getEventCalendarDateKey(),
) => card.showInMainEvents !== false && shouldShowUpcomingEvent(card, today);

