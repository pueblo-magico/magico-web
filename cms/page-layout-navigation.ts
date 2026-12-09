export const navigationChoices = [{ value: 'public', label: 'Pública' }, { value: 'custom', label: 'Personalizada' }] as const;
export type NavigationStyle = typeof navigationChoices[number]['value'];
export type PageNavigationSettings = Partial<Record<'header' | 'footer', NavigationStyle>>;

export function normalizePageNavigation(value: unknown): PageNavigationSettings | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Elegí un encabezado y un pie de página válidos.');
  const fields = Object.entries(value);
  if (fields.some(([key, choice]) => (key !== 'header' && key !== 'footer') || (choice !== 'public' && choice !== 'custom')))
    throw new Error('Elegí navegación pública o personalizada.');
  return fields.length ? Object.fromEntries(fields) : undefined;
}

export function defaultPageNavigation(kind: 'event' | 'proposal'): NavigationStyle {
  return kind === 'proposal' ? 'custom' : 'public';
}
