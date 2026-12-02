import { createEventFields } from './cms-event-editor.v1.js?v=13';

export function createProposalFields(data, contract, ui) {
  const { el, inputField, button, note } = ui;
  const composerProps = contract.draftSchema.properties.composer.properties;
  const sectionTypes = composerProps.blocks.items.oneOf.map(x => x.properties.type.const);
  const textBlock = composerProps.blocks.items.oneOf.find(x => x.properties.type.const === 'text');
  const block = (label, ...children) => el('fieldset', { className: 'panel' }, el('legend', {}, label), ...children);
  const text = (label, initial, options = {}) => {
    const { parse, ...attrs } = options;
    const node = inputField('', label, initial ?? '', attrs);
    return { node, read(path) {
      const field = node.querySelector('input,textarea');
      field.dataset.cmsPath = path;
      return parse ? parse(field.value.trim()) : field.value.trim();
    } };
  };
  const select = (label, items, initial) => {
    const field = el('select', {}, ...Object.entries(items).map(([key, label]) => el('option', { value: key, selected: key === initial }, label)));
    return { field, node: el('label', {}, label, field), read(path) { field.dataset.cmsPath = path; return field.value; } };
  };
  const check = (label, value) => {
    const field = el('input', { type: 'checkbox', checked: value === true });
    return { node: el('label', { className: 'check' }, field, label), read(path) { field.dataset.cmsPath = path; return field.checked; } };
  };
  const collection = (label, addLabel, values, max, make) => {
    const rows = el('div', { className: 'collection-items' });
    const readers = new WeakMap();
    function add(value) {
      if (rows.children.length >= max) { note('Se alcanzó el máximo de ' + max + '.', true); return; }
      const editor = make(value);
      const row = el('div', { className: 'collection-row' }, editor.node, el('div', { className: 'toolbar' },
        button('Subir', () => { if (row.previousElementSibling) rows.insertBefore(row, row.previousElementSibling); }),
        button('Bajar', () => { if (row.nextElementSibling) rows.insertBefore(row.nextElementSibling, row); }),
        button('Quitar', () => row.remove())));
      rows.append(row);
      readers.set(row, editor.read);
      return row;
    }
    (values || []).forEach(add);
    const append = button(addLabel, () => add()?.querySelector('input,select,textarea')?.focus());
    return { node: block(label, rows, append), read(path) {
      append.dataset.cmsPath = path;
      return Array.from(rows.children, (row, i) => readers.get(row)(path + '.' + i));
    } };
  };
  const parseMoney = value => !value ? null : /^\d{1,8}(?:[,.]\d{1,2})?$/.test(value)
    ? Math.round(Number(value.replace(',', '.')) * 100) : 'invalid';
  const showMoney = value => typeof value === 'number' ? (value / 100).toFixed(2).replace('.', ',') : '';
  const asInt = value => !value ? null : /^\d+$/.test(value) ? Number(value) : 'invalid';
  const readGroup = (bits, path) => Object.fromEntries(Object.entries(bits).map(([key, x]) => [key, x.read(path + '.' + key)]));
  const grid = bits => el('div', { className: 'grid' }, ...Object.values(bits).map(x => x.node));

  const presets = select('Plantilla de presupuesto', Object.fromEntries(Object.entries(contract.presets)
    .filter(([key]) => key === data.preset || (key !== 'retreat' && key !== 'corporate')).map(([key, value]) => [key, value.label])), data.preset || 'retreat-default');
  let retreatLayout = data.retreatLayout;
  presets.field.addEventListener('change', () => {
    const preset = presets.field.value;
    retreatLayout = preset === 'retreat-default' || preset === 'retreat-premium'
      ? preset === data.preset ? data.retreatLayout : composerProps.retreatLayout?.const
      : undefined;
  });
  const status = select('Estado comercial', { preliminary: 'Preliminar', firm: 'Firme' }, data.status || 'preliminary');
  const expiry = text('Vencimiento del enlace privado (inclusive)', data.linkExpiresOn, { type: 'date' });
  const blocks = createEventFields({ sections: data.blocks || [] }, ui, {
    label: 'Bloques editoriales del presupuesto', sectionTypes, localImages: true, max: composerProps.blocks.maxItems,
    cardIcons: contract.cardIcons,
    proposalTextAlign: Boolean(textBlock?.properties.textAlign),
  });
  const addStarters = button('Agregar secciones de la plantilla', () => {
    const preset = contract.presets[presets.field.value];
    const existing = new Set(blocks.readSections('composer.blocks').map(x => x.id));
    for (const section of preset.defaultSections) if (!existing.has(section.id)) blocks.addSection(section);
  });

  const options = collection('Opciones e inversión', 'Agregar opción', data.options, composerProps.options.maxItems, (option = {}) => {
    const copy = {
      title: text('Nombre de la opción', option.title),
      id: text('Identificador de opción', option.id || 'paquete-' + crypto.randomUUID().slice(0, 8)),
      duration: text('Duración o formato', option.duration),
      recommended: check('Destacar como opción recomendada', option.recommended),
      description: text('Descripción de la opción', option.description, { long: true }),
    };
    const price = {
      mode: select('Modalidad de precio', { pending: 'A confirmar', group: 'Total por grupo', per_person: 'Por persona' }, option.pricing?.mode || 'pending'),
      amountMinor: text('Importe cotizado (ej. 65000,50)', showMoney(option.pricing?.amountMinor), { inputmode: 'decimal', parse: parseMoney }),
      quantity: text('Cantidad cotizada', option.pricing?.quantity, { inputmode: 'numeric', parse: asInt }),
      advanceMinor: text('Seña a cuenta (opcional)', showMoney(option.pricing?.advanceMinor), { inputmode: 'decimal', parse: parseMoney }),
    };
    const changeMode = () => {
      const mode = price.mode.field.value;
      price.quantity.node.hidden = mode !== 'per_person';
      price.amountMinor.node.hidden = price.advanceMinor.node.hidden = mode === 'pending';
    };
    price.mode.field.addEventListener('change', changeMode);
    changeMode();
    const scope = Object.fromEntries([['included', 'Incluye'], ['excluded', 'No incluye'], ['optional', 'Opcionales']].map(([key, label]) =>
      [key, collection(label, 'Agregar detalle', option.scope?.[key], 16, value => text(label + ': detalle', value))]));
    const highlights = collection('Actividades destacadas', 'Agregar actividad', option.highlights, 16, value => text('Actividad', value));
    const itinerary = collection('Itinerario de la opción', 'Agregar jornada', option.itinerary, 16, (day = {}) => {
      const fields = { title: text('Nombre de la jornada', day.title), text: text('Descripción de la jornada', day.text, { long: true }),
        purpose: text('Objetivo de la jornada', day.purpose) };
      return { node: grid(fields), read: path => readGroup(fields, path) };
    });
    return { node: el('div', {}, grid(copy), block('Precio de esta opción', grid(price)), ...Object.values(scope).map(x => x.node), highlights.node, itinerary.node),
      read(path) {
        const pricing = readGroup(price, path + '.pricing');
        if (pricing.mode !== 'per_person') pricing.quantity = null;
        if (pricing.mode === 'pending') pricing.amountMinor = pricing.advanceMinor = null;
        return { ...readGroup(copy, path), pricing, scope: readGroup(scope, path + '.scope'), highlights: highlights.read(path + '.highlights'),
          itinerary: itinerary.read(path + '.itinerary') };
      } };
  });
  const contact = { label: text('Texto del botón de contacto', data.contact?.label), href: text('Enlace de contacto HTTPS', data.contact?.href) };
  const design = {
    heroTitle: text('Título de portada', data.heroTitle),
    heroNote: text('Texto de apoyo de la portada', data.heroNote),
    palette: select('Paleta de marca', { '': 'Predeterminada', forest: 'Bosque', gold: 'Dorado', earth: 'Tierra' }, data.palette || ''),
  };
  if (composerProps.servicesLayout) design.servicesLayout = select('Mostrar servicios incluidos y excluidos', {
    '': 'Según la plantilla', per_offer: 'Dentro de cada opción', below_offers: 'Debajo de las tarjetas de precios',
  }, data.servicesLayout || '');
  return { node: el('div', {},
    block('Plantilla y acceso', grid({ presets, status, expiry }), el('p', { className: 'facts' }, 'La vigencia comercial y el vencimiento del enlace son fechas independientes.'), addStarters),
    block('Diseño', grid(design)),
    options.node, blocks.sections, block('Próximo paso (opcional)', grid(contact))),
  read() {
    const call = readGroup(contact, 'composer.contact');
    const visual = readGroup(design, 'composer');
    return { preset: presets.read('composer.preset'), status: status.read('composer.status'), linkExpiresOn: expiry.read('composer.linkExpiresOn'),
      ...(retreatLayout ? { retreatLayout } : {}),
      ...Object.fromEntries(Object.entries(visual).filter(([, value]) => value)),
      options: options.read('composer.options'), blocks: blocks.readSections('composer.blocks'), contact: Object.values(call).some(Boolean) ? call : null };
  } };
}
