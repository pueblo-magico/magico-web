// Locally hosted copies of approved public editorial photos. Shared drafts
// never fetch an arbitrary external URL, even on the server.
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
