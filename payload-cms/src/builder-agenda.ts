import { cordobaDay, normalize, type EventContent } from '../../cms/content.ts';
import type { Experience } from './payload-types.ts';
import { invalid, isRecord } from './staff-proof.ts';

export const agendaColumns = {
  category: 'category', showInAgenda: 'show_in_agenda', start: 'start', end: 'end',
  location: 'location', intro: 'intro', image: 'image', alt: 'alt', ctaLabel: 'cta_label', ctaUrl: 'cta_url',
} as const;

export function agendaDetails(doc: Experience) {
  return { category: doc.category, showInAgenda: doc.showInAgenda === true,
    start: doc.start?.slice(0, 10) ?? '', end: doc.end?.slice(0, 10) ?? '',
    location: doc.location ?? '', intro: doc.intro ?? '', image: doc.image ?? '', alt: doc.alt ?? '',
    ctaLabel: doc.ctaLabel ?? '', ctaUrl: doc.ctaUrl ?? '', hasLibraryCover: Boolean(doc.cover) };
}

export type AgendaPatch = Partial<Omit<ReturnType<typeof agendaDetails>, 'hasLibraryCover'>>;

export function agendaAmend(doc: Experience, input: unknown) {
  if (!isRecord(input) || !Object.keys(input).length || Object.keys(input).some(key => !Object.hasOwn(agendaColumns, key))) throw invalid();
  for (const [key, value] of Object.entries(input)) {
    if (key === 'showInAgenda' ? typeof value !== 'boolean' : typeof value !== 'string') throw invalid();
  }
  if (input.category !== undefined && !['event', 'retreat', 'landing'].includes(String(input.category))) throw invalid();
  const before = agendaDetails(doc);
  const merged = { ...before, ...input };
  const fields = normalize('event', { ...merged, title: doc.title }, false) as EventContent;
  if (merged.category === 'landing' && merged.showInAgenda) {
    return { requiresCategory: true as const };
  }
  if (merged.showInAgenda && (!fields.start || (fields.end || fields.start) < cordobaDay())) {
    return { requiresSchedule: true as const };
  }
  const validated = { ...fields, category: merged.category as Experience['category'] };
  const patch: AgendaPatch = Object.fromEntries(Object.keys(agendaColumns)
    .filter(key => Object.hasOwn(input, key) && validated[key as keyof AgendaPatch] !== before[key as keyof AgendaPatch])
    .map(key => [key, validated[key as keyof AgendaPatch]]));
  return { patch };
}
