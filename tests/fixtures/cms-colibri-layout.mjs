const photo = (file, alt, caption) => ({ src: '/uploads/events/colibri/' + file, alt, caption });
export const eventModel = {
  title: 'Colibrí · prueba de composición',
  intro: 'Contenido de prueba del CMS. No es una convocatoria.',
  start: '2099-11-27', end: '2099-11-29',
  location: 'Pueblo Mágico · Los Gigantes',
  image: '/uploads/events/colibri/hero-colibri-wide.webp',
  alt: 'Paisaje serrano de Los Gigantes',
  showInAgenda: false,
  hero: {
    subtitle: 'Encuentro en las sierras',
    description: 'Una invitación a hacer una pausa.',
    tagsAbove: ['Los Gigantes'], tagsBelow: ['Tres jornadas'],
    actions: [{ label: 'Ver la propuesta', href: '#programa' }, { label: 'Ver valores', href: '#inversion' }],
  },
  sections: [
    { id: 'programa', type: 'text', title: 'La propuesta', navLabel: 'Propuesta', body: 'Un espacio para **caminar juntos**.\n\n<img src=x onerror=alert(1)>', imagePosition: 'left',
      image: photo('salon-piedra.jpg', 'Salón de piedra', 'El lugar del encuentro') },
    { id: 'incluye', type: 'list', title: 'Lo que incluye', layout: 'icons', items: [{ title: 'Alojamiento', icon: 'bed' }, { title: 'Caminata', icon: 'mountain' }] },
    { id: 'inversion', type: 'pricing', title: 'Valores', items: [
      { title: 'Primera opción', amountMinor: 123400, highlighted: true, currency: 'ARS', badge: 'Valor sugerido',
        colors: { background: 'clay', accent: 'terracotta', button: 'forest' }, features: ['Comidas incluidas', 'Tres jornadas'],
        action: { label: 'Preguntar', href: '#preguntas' } },
      { title: 'Otra modalidad', amountMinor: null },
    ] },
    { id: 'equipo', type: 'team', title: 'Quiénes acompañan', layout: 'centered-third',
      items: [{ name: 'Equipo de prueba', role: 'Facilitación', text: 'Descripción de ejemplo.', background: 'white' }] },
    { id: 'voces', type: 'testimonials', title: 'Testimonios', items: [{ name: 'Testimonio de ejemplo', text: 'Una cita ilustrativa.' }] },
    { id: 'preguntas', type: 'faq', title: 'Preguntas frecuentes', items: [{ question: '¿Qué llevo?', answer: 'Ropa cómoda y abrigo.', icon: 'backpack' }] },
    { id: 'lugar', type: 'gallery', title: 'El lugar', layout: 'rail', items: [photo('pueblo-magico-aereo.jpg', 'Vista aérea de Pueblo Mágico'), photo('salon-piedra.jpg', 'Salón de piedra')] },
    { id: 'sumate', type: 'cta', title: 'Sumate', showInNav: false, image: photo('encuentro-hombres.jpg', 'Encuentro en el paisaje serrano'), actions: [{ label: 'Volver a la propuesta', href: '#programa' }] },
  ],
};
