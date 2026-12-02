const types = {
  text: 'Texto', list: 'Lista', pricing: 'Precios', team: 'Equipo', testimonials: 'Testimonios',
  faq: 'Preguntas frecuentes', gallery: 'Galería', cta: 'Invitación final', composition: 'Composición libre',
};
const icons = { '': 'Sin ícono', mountain: 'Montaña', calendar: 'Calendario', pin: 'Lugar',
  bed: 'Alojamiento', food: 'Comidas', fire: 'Fuego', users: 'Personas', leaf: 'Naturaleza', heart: 'Corazón', check: 'Incluido' };
const txt = (key, label) => [key, label];
const rich = (key, label) => [key, label, 'rich'];
const sel = (key, label, choices, fallback) => [key, label, choices, fallback];
const bool = (key, label, fallback = false) => [key, label, 'boolean', fallback];
const paletteLabels = (palette, fallback) =>
  ({ '': fallback, ...Object.fromEntries(Object.entries(palette).map(([id, swatch]) => [id, swatch.label])) });
const price = ['amountMinor', 'Precio (ej. 65000,50; vacío para Consultar)', 'price'];
const photoFields = [txt('src', 'Imagen (URL HTTPS o ruta /uploads/…)'), txt('alt', 'Descripción de la imagen'),
  txt('caption', 'Epígrafe (opcional)')];
const actionFields = [txt('label', 'Texto del botón'), txt('href', 'Destino del botón (HTTPS, ruta del sitio o #sección)')];

export function createEventFields(data, ui, config = {}) {
  const sectionTypes = config.sectionTypes ? Object.fromEntries(config.sectionTypes.map(key => [key, types[key]])) : types;
  const imageSpecs = config.localImages ? [txt('src', 'Imagen del sitio (/uploads/…)'), ...photoFields.slice(1)] : photoFields;
  const { el, inputField, button, note } = ui;
  const pricingSchema = config.layoutSchema?.pricing;
  const teamSchema = config.layoutSchema?.team;
  const questionIcons = config.layoutSchema?.faq?.icons;
  const cardIcons = config.cardIcons ?? config.layoutSchema?.cardIcons;
  const maxItems = { list: 20, pricing: 8, team: 15, testimonials: 15, faq: 18, gallery: 16 };
  const itemFields = {
    list: [txt('title', 'Título del elemento'), rich('text', 'Descripción del elemento'), sel('icon', 'Ícono', icons, ''),
      ['image', 'Imagen del elemento', 'photo']],
    pricing: [txt('title', 'Nombre de la opción'), price, sel('currency', 'Moneda', { ARS: 'ARS', USD: 'USD' }, 'ARS'),
      txt('unit', 'Unidad (ej. por persona)'), rich('text', 'Incluye o condiciones'), bool('highlighted', 'Destacar esta opción'),
      txt('badge', 'Etiqueta de la opción (opcional)'), ['action', 'Botón de la opción', 'action']],
    team: [txt('name', 'Nombre'), txt('role', 'Rol'), rich('text', 'Biografía'), ['image', 'Foto de la persona', 'photo'], txt('link', 'Enlace al perfil'),
      ...(teamSchema ? [sel('background', 'Fondo de la tarjeta del equipo', paletteLabels(teamSchema.backgrounds, 'Predeterminado'), '')] : [])],
    testimonials: [txt('name', 'Quién da el testimonio'), rich('text', 'Testimonio'), txt('videoId', 'Identificador de YouTube (11 caracteres)'),
      ['image', 'Foto del testimonio', 'photo']],
    faq: [txt('question', 'Pregunta'), rich('answer', 'Respuesta'),
      ...(questionIcons ? [sel('icon', 'Ícono de la pregunta', { '': 'Sin ícono', ...questionIcons }, '')] : [])],
    gallery: imageSpecs,
  };
  const block = (label, ...children) => el('fieldset', { className: 'panel event-editor-block' }, el('legend', {}, label), ...children);

  function simple([key, label, type, fallback], initial) {
    let control;
    let node;
    const value = initial ?? fallback ?? '';
    if (type === 'boolean') {
      control = el('input', { type: 'checkbox', checked: Boolean(value) });
      node = el('label', { className: 'check' }, control, label);
    } else if (type && typeof type === 'object') {
      control = el('select', {}, ...Object.entries(type).map(([v, label]) => el('option', { value: v, selected: v === value }, label)));
      node = el('label', {}, label, control);
    } else {
      const show = type === 'price' && typeof value === 'number' ? (value / 100).toFixed(2).replace('.', ',') : value;
      node = inputField('', label, show, type === 'rich' ? { long: true, placeholder: 'Formato: **negrita**, *itálica*, listas y enlaces Markdown.' }
        : type === 'price' ? { inputmode: 'decimal' } : key === 'src' ? { imagePicker: true, maxlength: 500 } : {});
      control = node.querySelector('input,textarea');
    }
    return { node, read(path) {
      control.dataset.cmsPath = path;
      if (type === 'boolean') return control.checked;
      const raw = control.value.trim();
      if (type !== 'price') return raw;
      if (!raw) return null;
      return /^\d{1,8}(?:[,.]\d{1,2})?$/.test(raw) ? Math.round(Number(raw.replace(',', '.')) * 100) : 'invalid';
    } };
  }

  function fields(defs, data = {}) {
    const parts = defs.map(spec => {
      const [key, title, type] = spec;
      if (type === 'photo' || type === 'action') {
        const inner = fields(type === 'photo' ? imageSpecs : actionFields, data[key] || {});
        return [key, { node: block(title, inner.node), read(path) {
          const val = inner.read(path);
          return Object.values(val).some(Boolean) ? val : null;
        } }];
      }
      return [key, simple(spec, data[key])];
    });
    return { node: el('div', { className: 'grid' }, ...parts.map(([, piece]) => piece.node)),
      read: path => Object.fromEntries(parts.map(([key, piece]) => [key, piece.read(path + '.' + key)])) };
  }
  function collection(label, addLabel, values, make, max, controls = []) {
    const rows = el('div', { className: 'collection-items' });
    const readers = new WeakMap();
    function add(data = {}) {
      if (rows.children.length >= max) { note('Se alcanzó el máximo de ' + max + '.', true); return; }
      const item = make(data);
      const row = el('div', { className: 'collection-row' }, item.node,
        el('div', { className: 'toolbar' },
          button('Subir', () => { if (row.previousElementSibling) rows.insertBefore(row, row.previousElementSibling); }),
          button('Bajar', () => { if (row.nextElementSibling) rows.insertBefore(row.nextElementSibling, row); }),
          button('Quitar', () => row.remove())));
      readers.set(row, item.read);
      rows.append(row);
      return row;
    }
    values.forEach(add);
    const append = button(addLabel, () => add()?.querySelector('input,textarea,select')?.focus());
    return { node: block(label, rows, ...controls, append), add, read(path) {
      append.dataset.cmsPath = path;
      return Array.from(rows.children, (row, i) => readers.get(row)(path + '.' + i));
    } };
  }

  function pricingCard(item) {
    const content = fields(itemFields.pricing, item);
    if (!pricingSchema) return content;
    const accents = paletteLabels(pricingSchema.accents, 'Automático');
    const colors = fields([
      sel('background', 'Fondo de la tarjeta', paletteLabels(pricingSchema.backgrounds, 'Automático'), ''),
      sel('accent', 'Color de acento', accents, ''),
      sel('button', 'Color del botón', accents, ''),
    ], item.colors);
    const features = collection('Lista de la opción', 'Agregar punto a la lista', item.features || [],
      value => simple(txt('', 'Texto del punto'), value), pricingSchema.limits.features);
    return { node: el('div', {}, content.node, block('Colores de marca', colors.node), features.node), read(path) {
      const selected = Object.fromEntries(Object.entries(colors.read(path + '.colors')).filter(([, value]) => value));
      return { ...content.read(path), colors: selected, features: features.read(path + '.features') };
    } };
  }

  function pricingSource(section, manual) {
    const source = simple(sel('source', 'Origen de los precios', pricingSchema.sources, 'manual'), section.source);
    const booking = simple(txt('bookingUrl', 'Enlace de inscripción'), section.bookingUrl);
    const paymentPlans = simple(bool('showPaymentPlans', pricingSchema.reservas?.showPaymentPlans?.label ?? 'Mostrar planes de pago'), section.showPaymentPlans);
    const planLayout = pricingSchema.reservas?.paymentPlansLayouts
      ? simple(sel('paymentPlansLayout', 'Ubicación de los planes de pago', pricingSchema.reservas.paymentPlansLayouts, 'cards'), section.paymentPlansLayout)
      : null;
    const select = source.node.querySelector('select');
    const url = booking.node.querySelector('input');
    const result = el('div', { role: 'status' });
    const check = button('Comprobar enlace', async () => {
      const checked = url.value.trim();
      result.textContent = 'Consultando Reservas…';
      check.disabled = true;
      try {
        const { offer } = await config.checkReservas(checked);
        if (url.value.trim() !== checked) return;
        const format = new Intl.NumberFormat('es-AR', {
          style: 'currency', currency: offer.moneda, currencyDisplay: 'code', minimumFractionDigits: 0, maximumFractionDigits: 2,
        });
        result.replaceChildren(
          el('p', {}, el('strong', {}, offer.nombre), ' · ' + offer.fecha_desde +
            (offer.fecha_desde === offer.fecha_hasta ? '' : ' a ' + offer.fecha_hasta)),
          offer.opciones_precio.length ? el('ul', {}, ...offer.opciones_precio.map(option => el('li', {},
            option.nombre + ' · ' + format.format(option.precio_centavos / 100) + ' por persona · ',
            option.cupos_disponibles > 0 ? el('a', { href: option.checkout_url, target: '_blank', rel: 'noopener noreferrer' },
              'Abrir en Reservas') : 'Agotado'))) : el('p', {}, 'Inscripción no disponible.'),
        );
      } catch (error) {
        if (url.value.trim() === checked) result.textContent = error.message;
      } finally { check.disabled = false; }
    });
    const linked = el('div', {}, booking.node, paymentPlans.node, ...(planLayout ? [planLayout.node] : []), check, result);
    const update = () => {
      const isLinked = select.value === 'reservas';
      linked.hidden = !isLinked;
      manual.node.hidden = isLinked;
    };
    select.addEventListener('change', update);
    url.addEventListener('input', () => { result.textContent = ''; });
    update();
    return { node: el('div', {}, source.node, linked, manual.node), read(path) {
      if (source.read(path + '.source') !== 'reservas') return { items: manual.read(path + '.items') };
      const bookingUrl = booking.read(path + '.bookingUrl');
      return { source: 'reservas', bookingUrl, showPaymentPlans: paymentPlans.read(path + '.showPaymentPlans'),
        ...(planLayout ? { paymentPlansLayout: planLayout.read(path + '.paymentPlansLayout') } : {}),
        ...(bookingUrl === section.bookingUrl && section.optionColors ? { optionColors: section.optionColors } : {}),
      };
    } };
  }

  const tags = (value, label) => collection(label, 'Agregar etiqueta', value || [],
    v => simple(['', 'Etiqueta'], typeof v === 'string' ? v : ''), 6);
  const buttons = (value, label) => collection(label, 'Agregar botón', value || [], a => fields(actionFields, a), 2);
  function composition(section) {
    const componentLabels = { heading: 'Título', text: 'Texto', image: 'Imagen', button: 'Botón', card: 'Tarjeta' };
    const picker = el('select', { 'aria-label': 'Tipo de componente' },
      ...Object.entries(componentLabels).map(([type, label]) => el('option', { value: type }, label)));
    const componentFields = {
      heading: [txt('title', 'Título')],
      text: [rich('text', 'Texto')],
      image: [['image', 'Imagen', 'photo']],
      button: [['action', 'Botón', 'action']],
      card: [txt('title', 'Título de tarjeta'), rich('text', 'Texto de tarjeta'),
        ...(cardIcons ? [sel('icon', 'Ícono de tarjeta', { '': 'Según la plantilla', none: 'Sin ícono', ...cardIcons }, '')] : []),
        ['image', 'Imagen de tarjeta', 'photo']],
    };
    return collection('Componentes', 'Agregar componente', section.blocks || [], value => {
      const type = value.type || picker.value;
      const controls = fields(componentFields[type], value);
      const actions = type === 'card' ? buttons(value.actions, 'Botones de tarjeta') : null;
      return { node: block(componentLabels[type], controls.node, actions?.node), read(path) {
        const model = controls.read(path);
        if (model.icon === '') delete model.icon;
        return { type, ...model, ...(actions ? { actions: actions.read(path + '.actions') } : {}) };
      } };
    }, 16, [el('label', {}, 'Tipo de componente', picker)]);
  }
  const baseHero = data.hero || { actions: data.pageType === 'landing' && !data.ctaLabel && !data.ctaUrl
    ? [] : [{ label: data.ctaLabel || '', href: data.ctaUrl || '' }] };
  const heroText = fields([txt('subtitle', 'Subtítulo del encabezado'), rich('description', 'Descripción del encabezado')], baseHero);
  // The hero description is rendered as prose, not Markdown.
  heroText.node.querySelector('textarea')?.removeAttribute('placeholder');
  const above = tags(baseHero.tagsAbove, 'Etiquetas arriba del título');
  const below = tags(baseHero.tagsBelow, 'Etiquetas debajo de la descripción');
  const heroButtons = buttons(baseHero.actions, 'Botones del encabezado');

  const used = new Set(data.sections?.filter(s => s.type).map(s => s.id) || []);
  const existing = (data.sections || []).map((s, i) => {
    if (s.type) return s;
    let id = 'seccion-' + (i + 1);
    while (used.has(id)) id += '-texto';
    used.add(id);
    return { id, type: 'text', title: s.title, body: s.text,
      image: s.image ? { src: s.image, alt: s.alt, caption: '' } : null, showInNav: true };
  });
  const picker = el('select', { 'aria-label': 'Tipo de sección' },
    ...Object.entries(sectionTypes).map(([v, label]) => el('option', { value: v }, label)));
  const sections = collection(config.label || 'Secciones del evento', 'Agregar sección', existing, value => {
    const enabled = value.type ? value : { type: picker.value, id: picker.value + '-' + crypto.randomUUID().slice(0, 8), showInNav: true };
    const { type } = enabled;
    const common = fields([txt('title', 'Título de sección'), txt('subtitle', 'Subtítulo de sección'),
      rich('body', 'Texto enriquecido de sección'), txt('id', 'Identificador de sección (para enlaces)'),
      txt('navLabel', 'Etiqueta corta para la navegación'), bool('showInNav', 'Mostrar en la navegación', true)], enabled);
    let extras;
    let nested;
    if (type === 'text') extras = fields([
      sel('imagePosition', 'Posición de la imagen', { left: 'Izquierda', right: 'Derecha', stacked: 'Debajo del texto' }, 'right'),
      ...(config.proposalTextAlign ? [sel('textAlign', 'Alineación del texto', { start: 'Izquierda', center: 'Centrada' }, 'start')] : []),
      ['image', 'Imagen de la sección', 'photo'],
    ], enabled);
    if (type === 'list') extras = fields([sel('layout', 'Diseño de la lista', {
      numbered: 'Numerada', cards: 'Tarjetas', icons: 'Tarjetas con íconos', logos: 'Grilla de logos',
    }, 'cards')], enabled);
    if (type === 'team' && teamSchema) extras = fields([
      sel('layout', 'Distribución de las tarjetas del equipo', { '': 'Automática', ...teamSchema.layouts }, ''),
    ], enabled);
    if (type === 'gallery') extras = fields([sel('layout', 'Diseño de la galería', { grid: 'Grilla', rail: 'Carrusel' }, 'grid')], enabled);
    if (type === 'composition') {
      extras = fields([sel('layout', 'Distribución', {
        stack: 'Una columna', 'two-columns': 'Dos columnas', 'three-columns': 'Tres columnas',
      }, 'stack')], enabled);
      nested = composition(enabled);
    } else if (type === 'cta') {
      extras = fields([['image', 'Imagen de fondo', 'photo']], enabled);
      nested = buttons(enabled.actions, 'Botones de esta sección');
    } else if (itemFields[type]) {
      nested = collection('Contenido de ' + types[type], type === 'gallery' ? 'Agregar imagen' : type === 'faq' ? 'Agregar pregunta' : 'Agregar elemento',
        enabled.items || [], type === 'pricing' ? pricingCard : item => fields(itemFields[type], item), maxItems[type]);
    }
    const source = type === 'pricing' && pricingSchema?.sources && config.checkReservas ? pricingSource(enabled, nested) : null;
    return { node: el('div', {}, el('p', { className: 'eyebrow' }, types[type]), common.node, extras?.node, source?.node ?? nested?.node), read(path) {
      const model = { type, ...common.read(path), ...extras?.read(path) };
      if (source) return { ...model, ...source.read(path) };
      const listField = type === 'cta' ? 'actions' : type === 'composition' ? 'blocks' : 'items';
      if (nested) model[listField] = nested.read(path + '.' + listField);
      return model;
    } };
  }, config.max ?? 16, [el('label', {}, 'Tipo de sección', picker)]);

  return {
    hero: block('Encabezado del evento', heroText.node, above.node, below.node, heroButtons.node),
    sections: sections.node,
    addSection: sections.add,
    readSections: (path) => sections.read(path),
    read() { return { hero: { ...heroText.read('hero'), tagsAbove: above.read('hero.tagsAbove'),
      tagsBelow: below.read('hero.tagsBelow'), actions: heroButtons.read('hero.actions') }, sections: sections.read('sections') }; },
  };
}
