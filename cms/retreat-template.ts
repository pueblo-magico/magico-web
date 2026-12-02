import { WA_MAGICO } from '../src/data/config.ts';

const image = (file: string, alt: string) => ({ src: '/uploads/' + file, alt });
const card = (title: string, text: string) => ({ type: 'card' as const, title, text });
const contact = 'https://wa.me/' + WA_MAGICO;

export const RETREAT_LAYOUT = 'mountain-retreat' as const;

export const retreatDefaultSections = [
  {
    id: 'experiencia', type: 'text', title: 'Todo resuelto para poder estar presentes.',
    subtitle: 'El espíritu de la experiencia',
    body: 'Esta propuesta está pensada para personas que buscan ir un paso más allá: integrar lo vivido, fortalecer vínculos y habitar la montaña desde un lugar más consciente.\n\nNos ocupamos del alojamiento, la alimentación, los espacios, la coordinación y el cuidado del grupo, para que vos y tu equipo puedan enfocarse en disfrutar, compartir y facilitar una experiencia significativa.\n\n> Naturaleza, profundidad y comunidad, con cada detalle cuidado.',
  },
  {
    id: 'formato', type: 'text', title: '2 noches / 3 días · All inclusive',
    subtitle: 'Formato propuesto',
    body: 'Una estadía integral para compartir y facilitar en la montaña.',
  },
  {
    id: 'alimentacion', type: 'text', title: 'Alimentación incluida',
    body: '- 2 desayunos\n- 2 almuerzos\n- 2 cenas\n- Brunch permanente\n\nCocina casera, abundante y equilibrada, adaptada al retiro. Contemplamos restricciones alimentarias informadas previamente.',
  },
  {
    id: 'alojamiento', type: 'gallery', title: 'La montaña también forma parte del retiro.',
    subtitle: 'Alojamiento y espacios', layout: 'grid',
    body: 'El grupo se aloja en habitaciones compartidas del eco-refugio premium y domos geodésicos compartidos, con confort, calidez y contacto directo con el paisaje.\n\n- Habitaciones compartidas en el eco-refugio premium y domos geodésicos\n- Ropa blanca, toallas y biocosmética en todos los baños\n- Uso completo del predio y los espacios comunes\n- Coordinación general y equipo anfitrión durante toda la experiencia\n- Todas las actividades y dinámicas acordadas dentro de la propuesta\n- Seguro de responsabilidad civil y accidentes personales',
    items: [
      image('refu.webp', 'Eco-refugio de Pueblo Mágico'),
      image('domos_2.jpg', 'Domos geodésicos'),
      image('469280911_444096748740233_2818770490495002077_n.webp', 'Espacio para prácticas grupales'),
    ],
  },
  {
    id: 'produccion', type: 'composition', title: 'Vos hacé lo que más te gusta. Nosotros nos encargamos del resto.',
    subtitle: 'Producción completa de la experiencia',
    body: 'Además de recibir al grupo en Pueblo Mágico, podemos acompañar la experiencia de punta a punta: desde cómo se presenta y comunica hasta la coordinación previa y la producción durante el encuentro.',
    layout: 'three-columns', blocks: [
      card('Landing personalizada', 'Diseñamos y publicamos una página clara y atractiva para presentar la experiencia y convertir el interés en consultas.'),
      card('Estrategia y difusión', 'Ordenamos el mensaje, los momentos de comunicación y la convocatoria para acompañar el lanzamiento.'),
      card('Copy y piezas visuales', 'Preparamos los textos y materiales necesarios para comunicar la propuesta en los canales acordados.'),
      card('Gestión de inscripciones', 'Acompañamos las consultas, el seguimiento y la información práctica previa al encuentro.'),
      card('Coordinación pre-evento', 'Articulamos cronograma, necesidades del grupo, equipo, espacios y detalles de hospitalidad.'),
      card('Producción integral', 'Sostenemos la operación de la experiencia para que vos puedas concentrarte en facilitar y compartir tu propuesta.'),
    ],
  },
  {
    id: 'consulta-produccion', type: 'text', title: 'Presupuesto de producción',
    body: 'Si querés conocer más sobre estos servicios, pedinos un presupuesto separado. El alcance se define en conjunto según el formato, los canales y las necesidades de la experiencia.',
  },
  {
    id: 'experiencias-adicionales', type: 'list', title: 'Sumemos lo que resuene con el propósito del grupo.',
    subtitle: 'Experiencias adicionales', layout: 'icons',
    body: 'Trabajamos con una red de facilitadores y facilitadoras. Estas experiencias se cotizan por separado según formato, grupo y disponibilidad.',
    items: [
      { title: 'Yoga y consciencia corporal', icon: 'heart' },
      { title: 'Armonizaciones sonoras', icon: 'heart' },
      { title: 'Constelaciones familiares', icon: 'users' },
      { title: 'Trekking guiado', icon: 'mountain' },
      { title: 'Ceremonia de Temazcal', icon: 'fire' },
      { title: 'Otras ceremonias ancestrales', icon: 'leaf' },
    ],
  },
  {
    id: 'cierre', type: 'text', title: 'Conversemos y terminemos de co-diseñar la experiencia.',
    body: 'Podemos ajustar actividades, dinámicas y detalles según el propósito del encuentro. La fecha se reserva una vez acordadas las condiciones y acreditada la seña.',
    image: image('img_6948.webp', 'Paisaje de montaña en Pueblo Mágico'),
  },
] as const;

export const retreatDefaultDraft = {
  image: '/uploads/dji_0074.webp',
  alt: 'Vista aérea de Pueblo Mágico en Los Gigantes',
  intro: 'Queremos que puedas enfocarte en lo esencial: facilitar, compartir y vivir un encuentro all inclusive de 2 noches y 3 días que integra naturaleza, aventura y profundidad. Nosotros nos ocupamos del resto.',
  guests: '15 a 30 personas',
  composer: {
    preset: 'retreat-default',
    retreatLayout: RETREAT_LAYOUT,
    heroNote: 'Tu propuesta integral en la montaña',
    contact: { label: 'Conversar sobre la propuesta', href: contact },
    options: [{
      id: 'retiro-all-inclusive', title: 'Inversión por persona', duration: '2 noches / 3 días',
      description: 'Alojamiento + pensión completa + experiencia integral',
      pricing: { mode: 'per_person', amountMinor: null },
    }],
    blocks: retreatDefaultSections,
  },
} as const;

export const retreatPremiumSections = [
  { id: 'experiencia', type: 'list', layout: 'icons', subtitle: 'La experiencia',
    title: 'Mucho más que un lugar. Un aliado para crear experiencias extraordinarias.',
    body: 'Una propuesta personalizada de hospitalidad, infraestructura y producción integral.',
    items: ['Retiro privado de 2 o 3 noches', 'Entre 12 y 16 participantes', 'Equipo organizador de hasta 6 personas',
      'Reserva exclusiva de Pueblo Mágico', 'Gastronomía consciente premium', 'Equipo de hospitalidad reforzado',
      'Experiencias especiales', 'Coordinación logística y preparación anticipada'].map(title => ({ title, icon: 'check' })) },
  { id: 'alojamiento', type: 'gallery', layout: 'grid', subtitle: 'Alojamiento y espacios',
    title: 'Un santuario natural reservado exclusivamente para ustedes.',
    body: 'Eco-refugio de montaña y domos geodésicos, salón panorámico, áreas naturales para prácticas grupales, fogón, río y senderos. La distribución de las plazas se acuerda con el equipo.',
    items: [image('refu.webp', 'Eco-refugio de Pueblo Mágico'), image('domos_2.jpg', 'Domos geodésicos en la montaña'),
      image('events/colibri/salon-piedra.jpg', 'Salón panorámico de piedra'), image('img_6948.webp', 'Paisaje y senderos de montaña')] },
  { id: 'espacios', type: 'composition', title: 'Espacios e instalaciones', layout: 'three-columns',
    blocks: [card('Alojamiento', 'Eco-refugio de montaña con habitaciones compartidas y domos geodésicos.'),
      card('Espacios para actividades', 'Salón panorámico, fogón, áreas de práctica, río y senderos.'),
      card('Servicios e instalaciones', 'Cocina equipada, comedor, duchas con agua caliente, energía solar y WiFi en áreas comunes.')] },
  { id: 'gastronomia', type: 'text', subtitle: 'Gastronomía consciente', title: 'Cocina cuidada, equilibrada y flexible.',
    imagePosition: 'left', image: image('propuestas/jesus-cordoba-gastronomia-v2.webp', 'Mesa de gastronomía consciente en la montaña'),
    body: '- Desayunos completos\n- Almuerzos nutritivos y abundantes\n- Meriendas\n- Cenas especialmente preparadas\n- Agua potable e infusiones durante las jornadas\n- Alternativas vegetarianas y adaptación a requerimientos informados\n- Horarios y menú coordinados con el equipo facilitador' },
  { id: 'hospitalidad', type: 'text', subtitle: 'Hospitalidad reforzada', title: 'Un equipo dedicado a cuidar cada detalle.',
    body: '- Coordinación previa con el equipo organizador\n- Planificación de espacios y servicios\n- Atención gastronómica\n- Limpieza y mantenimiento de instalaciones\n- Acompañamiento logístico durante las actividades' },
  { id: 'experiencias-adicionales', type: 'composition', layout: 'three-columns', subtitle: 'Experiencias especiales',
    title: 'Infraestructura y logística para experiencias de alto impacto.',
    body: 'La disponibilidad y el alcance de estas experiencias se confirman con el equipo.',
    blocks: [
      { ...card('Temazcal', 'Ceremonia a coordinar con el equipo responsable.'), image: image('Ciclo%20Femenino/Temazcal.jpeg', 'Temazcal en Pueblo Mágico') },
      { ...card('Inmersión en hielo', 'Disponibilidad y logística a coordinar según el grupo.'), image: image('sunset-rio-ice-bath.webp', 'Experiencia de inmersión en hielo') },
      { ...card('Caminata sobre fuego', 'Sujeta a condiciones ambientales, permisos y protocolos técnicos.'), image: image('propuestas/jesus-cordoba-firewalk-v2.webp', 'Imagen ilustrativa de la experiencia') },
    ] },
  { id: 'comodidades', type: 'composition', title: 'Queremos que se sientan en casa.', subtitle: 'Comodidades y detalles', layout: 'two-columns',
    blocks: [card('Confort en la montaña', 'Espacios de descanso, ropa blanca y agua caliente.'),
      card('Conectividad', 'WiFi en áreas comunes y servicios adaptados al entorno de montaña.')] },
  { id: 'equipo', type: 'text', subtitle: 'Equipo facilitador',
    title: 'Los grandes procesos de transformación necesitan entornos que acompañen su profundidad.',
    image: image('campoentero.webp', 'Pueblo Mágico en el paisaje de las Sierras Grandes') },
  { id: 'cierre', type: 'text', title: 'Coordinemos los detalles y avancemos con la reserva de fechas.',
    body: 'Conversemos sobre el formato, las fechas y las necesidades del equipo para terminar de definir la propuesta.' },
] as const;

export const retreatPremiumDraft = {
  image: '/uploads/dji_0074.webp', alt: 'Vista panorámica de Pueblo Mágico y las Sierras Grandes',
  intro: 'Una propuesta personalizada de hospitalidad, infraestructura y producción integral.',
  guests: '12 a 16 participantes · hasta 6 integrantes del equipo organizador',
  terms: 'Valores expresados en pesos argentinos. El alcance de los servicios especiales, la disponibilidad, los pagos y las condiciones de reserva se acuerdan con el equipo.',
  composer: {
    preset: 'retreat-premium', retreatLayout: RETREAT_LAYOUT,
    heroTitle: 'Un territorio extraordinario para una experiencia transformadora.',
    heroNote: 'Propuesta de experiencia exclusiva',
    contact: { label: 'Coordinar detalles', href: contact },
    options: [
      { id: 'dos-noches', title: 'Experiencia de 2 noches', duration: '2 noches', pricing: { mode: 'group', amountMinor: null } },
      { id: 'tres-noches', title: 'Experiencia de 3 noches', duration: '3 noches', pricing: { mode: 'group', amountMinor: null } },
    ],
    blocks: retreatPremiumSections,
  },
} as const;
