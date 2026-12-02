import type { EventContent } from './content.ts';
import type { Photo } from './event-layout.ts';

// Keep existing links readable when no dynamic copy was issued for their draft.
const uploads = '/uploads/events/brangio-cordoiuzin/';
export const eventPreviewMedia: ReadonlyMap<string, string> = new Map([
  // Brangio Cordoiuzin cover selected by the editor.
  ['https://images.unsplash.com/photo-1548678756-aa5ed92c4796?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D', uploads + 'portada.jpg'],
  // Brooke Cagle · https://unsplash.com/photos/-uHVRvDr7pg
  ['https://images.unsplash.com/photo-1543269865-cbf427effbad?auto=format&fit=crop&w=1400&q=82', uploads + 'intercambio-cafe.jpg'],
  // Priscilla Du Preez · https://unsplash.com/photos/W3SEyZODn8U
  ['https://images.unsplash.com/photo-1528605248644-14dd04022da1?auto=format&fit=crop&w=1400&q=82', uploads + 'conversacion-mesa.jpg'],
  // Kelly Sikkema · https://unsplash.com/photos/e0djo08-Ev8
  ['https://images.unsplash.com/photo-1645821522738-551e9d46d1e6?auto=format&fit=crop&crop=center&w=420&h=420&q=82', uploads + 'facilitacion-cuaderno.jpg'],
]);

export function mapEventImages(event: EventContent, map: (source: string, field: string) => string): EventContent {
  const photo = (image: Photo | null, path: string) => {
    if (!image) return null;
    const src = map(image.src, path + '.src');
    return src ? { ...image, src } : null;
  };
  const items = <T extends { image: Photo | null }>(rows: T[], path: string) =>
    rows.map((row, i) => ({ ...row, image: photo(row.image, path + '.items.' + i + '.image') }));
  return {
    ...event,
    image: map(event.image, 'image'),
    sections: event.sections.map((section, i) => {
      const path = 'sections.' + i;
      if (!('type' in section)) return { ...section, image: map(section.image, path + '.image') };
      switch (section.type) {
        case 'text':
        case 'cta': return { ...section, image: photo(section.image, path + '.image') };
        case 'gallery': return { ...section, items: section.items.map((image, j) => photo(image, path + '.items.' + j))
          .filter(image => image !== null) };
        case 'list': return { ...section, items: items(section.items, path) };
        case 'team': return { ...section, items: items(section.items, path) };
        case 'testimonials': return { ...section, items: items(section.items, path) };
        case 'composition': return { ...section, blocks: section.blocks.map((part, j) =>
          part.type === 'image' || part.type === 'card'
            ? { ...part, image: photo(part.image, path + '.blocks.' + j + '.image') } : part) };
        default: return section;
      }
    }),
  };
}
