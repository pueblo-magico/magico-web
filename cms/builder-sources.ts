import { FESTIVAL_OCTUBRE as festival } from '../src/data/festivalOctubre.ts';

const section = (id: string, type: string, title: string, content: Record<string, unknown>) =>
  ({ id, type, title, ...content });
const image = (src: string, alt: string) => ({ src, alt });

export const festivalBuilderSource = {
  kind: 'event',
  id: 'raiz-sonora-2026',
  label: 'Raíz Sonora · Festival 2026',
  url: festival.canonical,
  path: festival.route,
  draft: {
    title: festival.name,
    intro: festival.description,
    start: festival.startDate,
    end: festival.endDate,
    location: festival.location,
    showInAgenda: false,
    image: festival.images.hero,
    alt: 'Paisaje serrano de Pueblo Mágico',
    hero: {
      subtitle: festival.tagline,
      tagsAbove: ['Edición 2026'],
      actions: [{ label: 'Ver horarios', href: '#horarios' }, { label: 'Ver modalidades', href: '#entradas' }],
    },
    sections: [
      section('propuesta', 'text', 'La propuesta', { body: festival.description +
        ' La edición combinó música, AcroYoga y fogón. El 10 % de lo recaudado se destinó a restaurar el bosque nativo.' }),
      section('artistas', 'composition', 'Artistas', { layout: 'three-columns',
        blocks: festival.artists.map(artist => ({
          type: 'card', title: artist.name, text: artist.style + ' · ' + artist.setTime + '\n\n' + artist.bio,
          image: image(artist.image, artist.imageAlt),
          actions: 'sourceUrl' in artist ? [{ label: artist.sourceLabel, href: artist.sourceUrl }] : [],
        })) }),
      section('horarios', 'list', 'Horarios', { layout: 'numbered', items: [
        { title: 'Viernes 30/10', text: 'Llegada y bienvenida para quienes se alojaron desde el viernes.' },
        { title: 'Sábado 31/10 · 10:00', text: 'Apertura de puertas.' },
        ...festival.artists.map(artist => ({ title: artist.setTime + ' · ' + artist.name, text: artist.style })),
        { title: 'Domingo 01/11', text: 'Temazcal, yoga y caminatas para quienes extendieron su estadía.' },
      ] }),
      section('temazcal', 'text', 'Temazcal', {
        body: 'Ceremonia del domingo, opcional y con cupo limitado. Requería inscripción previa y tenía un valor adicional.',
        image: image('/uploads/temazcal.webp', 'Ceremonia de Temazcal en Pueblo Mágico'),
      }),
      section('lugar', 'text', 'El lugar', {
        body: 'Pueblo Mágico es un ecolodge de montaña en Los Gigantes, Córdoba, con río, senderos, camping y alojamiento.',
        image: image(festival.images.place, 'Vista aérea de Pueblo Mágico'),
      }),
      section('entradas', 'pricing', 'Entradas de la edición 2026', {
        body: 'Precios históricos por persona. Los valores publicados eran para efectivo o transferencia.',
        items: festival.accessOptions.map(option => ({
          title: option.title, amountMinor: Number(option.price.replace(/\D/g, '')) * 100, currency: 'ARS', unit: 'por persona',
          text: option.description + '\n\nTarjeta: ' + option.cardTotal + ' en tres cuotas de ' + option.installmentAmount +
            '.\n\n**No incluía:** ' + option.excludes.join(' · '),
          features: option.includes, highlighted: option.featured, action: null,
        })),
      }),
      section('galeria', 'gallery', 'Galería', { layout: 'rail', items: festival.images.gallery }),
      section('para-quien', 'text', 'Para quién era',
        { body: 'El encuentro estaba abierto a personas solas, parejas, grupos y familias. No hacía falta experiencia previa en AcroYoga.' }),
      section('equipo', 'team', 'Equipo', { body: 'Una coproducción de Kintu y Pueblo Mágico.',
        items: festival.team.map(member => ({ name: member.fullName, role: member.role, text: member.description,
          image: image(member.image, member.fullName), link: member.instagram })) }),
      section('preguntas', 'faq', 'Preguntas frecuentes', { items: [
        { question: '¿Dónde fue el festival?', answer: 'En Pueblo Mágico, Los Gigantes, Córdoba.' },
        { question: '¿Se podía asistir solamente el sábado?', answer: 'Sí. El Pase por el Día incluía la jornada central.' },
        { question: '¿Qué opciones de estadía había?', answer: 'Camping con carpa propia o habitación compartida, por una o dos noches. Las estadías incluían desayuno.' },
        { question: '¿Las comidas estaban incluidas?', answer: 'Las estadías incluían desayuno. El buffet y la barra se abonaban por separado.' },
        { question: '¿Hacía falta experiencia en AcroYoga?', answer: 'No. Era una actividad abierta a principiantes.' },
        { question: '¿El Temazcal requería inscripción aparte?', answer: 'Sí. Era opcional, con cupo limitado y un costo adicional.' },
      ] }),
    ],
  },
} as const;
