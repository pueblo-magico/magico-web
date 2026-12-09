import { createRichTextEditor } from './cms-rich-text.v1.js';

/** @param {string} href */
export function previewPaneUrl(href) {
  const url = new URL(href, window.location.origin);
  url.searchParams.set('panel', '1');
  return url.pathname + url.search;
}

/** @param {HTMLElement} container */
export function mountLayoutBuilder(container) {
  const root = container.querySelector('#layout-editor');
  const toolbar = container.querySelector('#layout-toolbar');
  const status = container.querySelector('#layout-status');
  const dialog = container.querySelector('#layout-dialog');
  const preview = container.querySelector('#layout-preview-pane');
  const lockedId = container.dataset.page;
  const lifetime = new AbortController();
  let expanded = false;
  const state = { schema: null, entries: [], entry: null, layout: null, document: null, view: 'layout', selected: '', dirty: false, pending: false };

  function element(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (['value', 'checked', 'disabled', 'open', 'selected'].includes(key)) node[key] = value;
      else if (value !== null && value !== undefined) node.setAttribute(key, value);
    }
    node.append(...children.filter(child => child !== null && child !== undefined));
    return node;
  }

  const button = (text, click, attrs = {}) => element('button', { type: 'button', onclick: click, ...attrs }, text);
  const message = (text, error = false) => { status.textContent = text; status.dataset.error = String(error); };
  function markDirty() {
    state.dirty = true;
    message('Hay cambios sin guardar.');
    drawToolbar();
  }

  async function action(name, data = {}, file) {
    const response = await fetch(container.dataset.api + name, { method: 'POST', credentials: 'same-origin', signal: lifetime.signal,
      headers: { 'Content-Type': file ? 'application/octet-stream' : 'application/json' }, body: file || JSON.stringify(data) });
    const result = await response.json();
    if (!response.ok) throw Error(result.message || 'No pudimos completar la operación.');
    return result;
  }

  async function change(task) {
    if (state.pending) return;
    state.pending = true;
    root.inert = true;
    drawToolbar();
    try { await task(); }
    catch (error) { if (!lifetime.signal.aborted) message(error.message, true); }
    finally {
      state.pending = false;
      if (!lifetime.signal.aborted) { root.inert = false; draw(); }
    }
  }

  function walk(nodes, parent = null) {
    return nodes.flatMap((node, index) => [{ node, index, nodes, parent }, ...walk(node.children ?? [], node)]);
  }

  function visible(node) {
    return node.type !== 'decoration' && !(node.type === 'fragment' && !String(node.props.text || '').trim());
  }

  const fixedTemplate = () => state.entry?.template === 'huella-sonora';

  function label(node) {
    const title = node.props.title || node.props.label || node.props.name || node.props.text || node.props.anchor || node.props.alt;
    const block = (fixedTemplate() ? state.schema.huella.fields[node.id]?.title : state.schema.components[node.type]?.label) ?? node.type;
    if (title) return `${block} · ${String(title).trim().slice(0, 70)}`;
    const heading = node.children?.find(child => child.type === 'heading' || child.type === 'hero');
    return heading ? `${block} · ${label(heading)}` : block;
  }

  function choose(item) {
    state.selected = item.node.id;
    draw();
  }

  function openEntry(entry) {
    state.entry = entry;
    state.layout = structuredClone(entry.layout);
    state.document = structuredClone(entry.document);
    state.selected = state.layout.sections[0]?.id ?? '';
    state.dirty = false;
    if (!lockedId) {
      const url = new URL(window.location.href);
      url.searchParams.set('pagina', entry.id);
      window.history.replaceState(null, '', url);
    }
  }

  function loadEntry(entry, reload = false) {
    if (!entry || (state.dirty && !confirm('¿Descartar los cambios sin guardar?'))) return;
    change(async () => {
      const { entry: current } = await action('open_draft', { id: entry });
      openEntry(current);
      message(reload ? 'Borrador actualizado.' : current.hasLayout ? '' : 'Guardá para crear un diseño editable para esta página.');
    });
  }

  const fullscreenButton = button('Pantalla completa', toggleFullscreen, { 'aria-pressed': 'false' });

  function updateFullscreen() {
    const active = document.fullscreenElement === container || expanded;
    fullscreenButton.textContent = active ? 'Salir de pantalla completa' : 'Pantalla completa';
    fullscreenButton.setAttribute('aria-pressed', String(active));
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement === container) {
      await document.exitFullscreen();
      return;
    }
    if (!expanded && container.requestFullscreen) {
      try { await container.requestFullscreen(); return; }
      catch { /* Some mobile and embedded browsers require the expanded layout. */ }
    }
    expanded = !expanded;
    container.toggleAttribute('data-expanded', expanded);
    updateFullscreen();
  }

  const previewButton = button('Mostrar vista previa', () => {
    preview.hidden = !preview.hidden;
    syncPreview();
  }, { 'aria-controls': preview.id, 'aria-expanded': 'false' });
  const previewFrame = element('iframe', { title: 'Vista previa del borrador' });
  const previewLink = element('a', { target: '_blank', rel: 'noopener noreferrer' }, 'Abrir en otra pestaña');
  preview.replaceChildren(element('div', { class: 'pm-preview-controls' }, element('strong', {}, 'Vista previa guardada'),
    previewLink, button('Recargar vista previa', () => { previewFrame.src = previewFrame.src; })), previewFrame);

  function syncPreview() {
    previewButton.textContent = preview.hidden ? 'Mostrar vista previa' : 'Ocultar vista previa';
    previewButton.setAttribute('aria-expanded', String(!preview.hidden));
    if (preview.hidden || !state.entry?.previewUrl) {
      previewFrame.removeAttribute('src');
      return;
    }
    const url = previewPaneUrl(state.entry.previewUrl);
    previewLink.href = state.entry.previewUrl;
    if (previewFrame.getAttribute('src') !== url) previewFrame.src = url;
  }

  function drawToolbar() {
    toolbar.replaceChildren();
    if (!state.schema) return;
    if (!lockedId) toolbar.append(button('Nuevo borrador', () => {
      if (!state.dirty || confirm('¿Descartar los cambios sin guardar?')) createDialog();
    }, { disabled: state.pending }));
    if (!state.entry) return;
    if (!lockedId) toolbar.append(element('a', { href: '?pagina=' + encodeURIComponent(state.entry.id) + '&vista=pagina', target: '_blank', rel: 'noopener', class: 'pm-builder-action' }, 'Abrir editor en pantalla completa'));
    const title = container.querySelector('[data-page-title]');
    if (title) title.textContent = state.entry.title;
    if (state.entry.canPublish && state.entry.hasLayout) toolbar.append(element('a', {
      href: state.entry.editorUrl, target: '_blank', rel: 'noopener', class: 'pm-builder-action',
    }, 'Publicar en Payload'));
    if (state.entry.publishedUrl) toolbar.append(element('a', {
      href: state.entry.publishedUrl, target: '_blank', rel: 'noopener', class: 'pm-builder-action',
    }, 'Abrir página publicada'));
    toolbar.append(fullscreenButton);
    toolbar.append(button('Actualizar', () => loadEntry(state.entry.id, true), { disabled: state.pending }));
    if (state.entry.previewUrl) toolbar.append(previewButton);
    toolbar.append(button(state.pending ? 'Procesando…' : 'Revisar cambios', reviewDraft,
      { disabled: state.pending || (!state.dirty && state.entry.hasLayout), class: 'pm-builder-primary' }));
  }

  function reviewDraft() {
    change(async () => {
      const { id, revision } = state.entry;
      const fields = Object.fromEntries(Object.entries(state.document ?? {}).filter(([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(state.entry.document?.[key])));
      const changedLayout = JSON.stringify(state.layout) !== JSON.stringify(state.entry.layout);
      const draft = await action('prepare_draft', { id, revision, fields,
        ...(changedLayout || (!state.entry.hasLayout && !Object.keys(fields).length) ? { layout: state.layout } : {}) });
      if (!draft.confirmation || !draft.changes?.length) { message('El borrador ya tiene esos valores.'); return; }
      const display = value => value == null || value === '' ? 'Vacío' : typeof value === 'boolean' ? value ? 'Sí' : 'No'
        : typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);
      const comparison = element('dl', { class: 'pm-builder-diff' }, ...draft.changes.map(item =>
        element('div', {}, element('dt', {}, item.label),
          element('dd', {}, element('div', {}, element('strong', {}, 'Actual'), element('pre', {}, display(item.before))),
            element('div', {}, element('strong', {}, 'Propuesto'), element('pre', {}, display(item.after)))))));
      dialog.replaceChildren(element('h2', {}, 'Revisá el borrador'), comparison,
        element('div', { class: 'pm-builder-actions' }, button('Guardar cambios', () => change(async () => {
          const { entry } = await action('save_draft', { id, revision, ...draft.candidate, confirmation: draft.confirmation });
          openEntry(entry);
          const previous = state.entries.find(entry => entry.id === id);
          if (previous) Object.assign(previous, { title: entry.title, slug: entry.slug, hasLayout: entry.hasLayout });
          dialog.close();
          message('Borrador guardado en Payload.');
        }), { class: 'pm-builder-primary' }), button('Seguir editando', () => dialog.close())));
      dialog.showModal();
    });
  }

  function drawDocumentField(spec, value, update) {
    if (spec.kind === 'rows') {
      const root = element('fieldset', {});
      let items = Array.isArray(value) ? structuredClone(value) : [];
      const save = (next, redraw = false) => { items = next; update(items); if (redraw) draw(); };
      const draw = () => root.replaceChildren(element('legend', {}, spec.label), ...items.map((item, index) =>
        element('fieldset', {}, element('legend', {}, 'Fila ' + (index + 1)),
          ...Object.entries(spec.row).map(([key, field]) => drawDocumentField(field, item[key], value =>
            save(items.map((row, position) => position === index ? { ...row, [key]: value } : row)))),
          button('Quitar fila', () => save(items.filter((_, position) => position !== index), true)))),
        button('Agregar fila', () => save([...items, { id: crypto.randomUUID() }], true), { disabled: items.length >= spec.max }));
      draw();
      return root;
    }
    if (spec.kind === 'boolean') return element('label', { class: 'pm-builder-check' },
      element('input', { type: 'checkbox', checked: value === true, onchange: event => update(event.target.checked) }), spec.label);
    if (spec.kind === 'select') return element('label', {}, spec.label, element('select', { onchange: event => update(event.target.value) },
      ...spec.options.map(choice => element('option', { value: choice, selected: choice === value }, choice))));
    const changed = event => {
      const raw = event.target.value;
      if (spec.kind === 'json' && raw.trim()) {
        let parsed = raw;
        try { parsed = JSON.parse(raw); } catch { /* The server reports which field needs fixing. */ }
        update(parsed);
      } else update(raw === '' ? null : spec.kind === 'number' ? Number(raw) : raw);
    };
    const input = spec.kind === 'multiline' || spec.kind === 'json'
      ? element('textarea', { value: spec.kind === 'json' && typeof value === 'object' && value !== null ? JSON.stringify(value, null, 2) : value ?? '',
        rows: 4, maxlength: spec.max, oninput: changed })
      : element('input', { type: spec.kind === 'date' || spec.kind === 'number' ? spec.kind : 'text',
        value: value ?? '', maxlength: spec.max, min: spec.min, oninput: changed });
    return element('label', {}, spec.label, input);
  }

  function drawTree(nodes, depth = 0) {
    const list = element('ul', { class: 'pm-builder-tree' });
    for (const node of nodes.filter(visible)) {
      const item = element('li', {});
      const control = button(label(node), () => choose({ node }), {
        type: 'button', 'aria-current': node.id === state.selected ? 'true' : 'false', title: label(node),
      });
      if (node.children?.some(visible)) {
        const expanded = walk(node.children).some(item => item.node.id === state.selected);
        item.append(element('details', { open: depth === 0 || expanded }, element('summary', {}, control), drawTree(node.children, depth + 1)));
      } else item.append(control);
      list.append(item);
    }
    return list;
  }

  function createDialog() {
    const recipe = element('select', { name: 'recipe' }, element('option', { value: '' }, 'Página en blanco'),
      ...state.schema.recipes.map(item => element('option', { value: item.id }, item.title)));
    const kind = element('select', { name: 'kind' }, element('option', { value: 'event' }, 'Evento / retiro'), element('option', { value: 'proposal' }, 'Presupuesto'));
    const title = element('input', { name: 'title', maxlength: 110, required: '' });
    const slug = element('input', { name: 'slug', maxlength: 39, required: '', pattern: '[a-z0-9]+(-[a-z0-9]+)*' });
    title.addEventListener('input', () => {
      if (slug.dataset.edited) return;
      slug.value = title.value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 39).replace(/-$/, '');
    });
    slug.addEventListener('input', () => { slug.dataset.edited = 'true'; });
    const sourceNote = element('p', { hidden: '', role: 'status' },
      'Revisá las fechas, tarifas y enlaces de inscripción de la página de referencia antes de publicar.');
    recipe.addEventListener('change', () => {
      const selected = state.schema.recipes.find(item => item.id === recipe.value);
      kind.disabled = !!selected;
      sourceNote.hidden = selected?.kind !== 'event';
      if (selected) kind.value = selected.kind;
    });
    const form = element('form', { onsubmit: event => {
      event.preventDefault();
      change(async () => {
        const { entry } = await action('create', { recipe: recipe.value, kind: kind.value, title: title.value, slug: slug.value });
        openEntry((await action('open_draft', { id: entry.id })).entry);
        state.entries.unshift(entry);
        dialog.close();
        message('Borrador creado.');
      });
    } }, element('label', {}, 'Plantilla o página de referencia', recipe), sourceNote, element('label', {}, 'Tipo', kind), element('label', {}, 'Título', title), element('label', {}, 'Identificador', slug),
    element('div', { class: 'pm-builder-actions' }, element('button', { class: 'pm-builder-primary' }, 'Crear borrador'), button('Cancelar', () => dialog.close())));
    dialog.replaceChildren(element('h2', {}, 'Nuevo borrador'), form);
    dialog.showModal();
  }

  function mediaDialog(field, apply) {
    const search = element('input', { type: 'search', placeholder: 'Buscá por nombre o carpeta', 'aria-label': 'Buscar imágenes' });
    const list = element('div', { class: 'pm-builder-media' });
    const resultStatus = element('p', { role: 'status' });
    const upload = element('input', { type: 'file', accept: 'image/avif,image/gif,image/jpeg,image/png,image/webp', onchange: async event => {
      const file = event.target.files[0];
      if (!file) return;
      upload.disabled = true;
      try { const imported = await action('upload', {}, file); apply(imported.src); dialog.close(); }
      catch (error) { resultStatus.textContent = error.message; }
      finally { upload.disabled = false; }
    } });
    const current = [...new Set(walk(state.layout.sections).flatMap(({ node }) => Object.entries(node.props)
      .filter(([key, value]) => state.schema.components[node.type]?.fields[key]?.kind === 'image' && value).map(([, value]) => value)))];
    const add = (src, name) => list.append(element('button', { type: 'button', title: name, onclick: () => { apply(src); dialog.close(); } },
      element('img', { src, alt: '', loading: 'lazy' }), element('span', {}, name)));
    let offset = 0;
    const searchForm = element('form', { onsubmit: event => { event.preventDefault(); offset = 0; refresh(); } }, search, element('button', {}, 'Buscar'));
    const next = button('Más imágenes', () => refresh(true));
    next.hidden = true;
    async function refresh(append = false) {
      next.disabled = true;
      if (!append) list.replaceChildren();
      try {
        const response = await action('media', { query: search.value, offset, limit: 30 });
        for (const image of response.images) add(image.src, image.name);
        offset = response.nextOffset;
        next.hidden = offset === null;
        resultStatus.textContent = response.total ? `${response.total} imágenes` : 'No encontramos imágenes para esa búsqueda.';
      } catch (error) { resultStatus.textContent = error.message; next.hidden = true; }
      finally { next.disabled = false; }
    }
    if (current.length) for (const src of current) add(src, src.split('/').at(-1));
    dialog.replaceChildren(element('h2', {}, field.label),
      element('div', { class: 'pm-builder-actions' }, button('En esta página', () => {
        list.replaceChildren(); next.hidden = true;
        for (const src of current) add(src, src.split('/').at(-1));
        resultStatus.textContent = current.length ? `${current.length} imágenes en esta página` : 'Esta página todavía no tiene imágenes.';
      }), button('Biblioteca del sitio', () => { offset = 0; refresh(); }), button('Cerrar', () => dialog.close())),
      searchForm, element('label', {}, 'Subir una imagen', upload), resultStatus, list, next);
    dialog.showModal();
    if (!current.length) refresh();
  }

  function insertDialog(parent) {
    const search = element('input', { type: 'search', placeholder: 'Buscar componente', 'aria-label': 'Buscar componente' });
    const options = element('div', { class: 'pm-builder-picker' });
    const append = (type, props = {}, children = []) => {
      const node = { id: crypto.randomUUID(), type, props, ...(children.length ? { children } : {}) };
      return node;
    };
    const add = (type, children = []) => {
      const config = state.schema.components[type];
      const node = append(type, Object.fromEntries(Object.entries(config.fields).map(([key, field]) => [key, field.initial])), children);
      (parent ? (parent.children ??= []) : state.layout.sections).push(node);
      state.selected = node.id;
      markDirty();
      dialog.close();
      draw();
    };
    const presets = parent ? [
      ['Preguntas sugeridas para retiros', () => add('faq', ['¿Qué necesito llevar?', '¿Cómo llego al lugar?', '¿Necesito conocimientos previos para participar?'].map(label => append('panel', { label }, [append('richText', { text: '' })])))],
      ['Precios con una opción', () => add('prices', [append('offer', { title: 'Entrada general', currency: 'ARS', unit: 'por persona' })])],
      ['Galería con dos espacios', () => add('gallery', [append('image'), append('image')])],
    ] : [];
    const drawOptions = () => {
      const term = search.value.toLowerCase();
      options.replaceChildren(...presets.filter(([title]) => title.toLowerCase().includes(term)).map(([title, use]) => button(title, use)),
        ...Object.entries(state.schema.components).filter(([type, spec]) => !spec.internal && (parent || type === 'section') && spec.label.toLowerCase().includes(term))
          .map(([type, spec]) => button(spec.label, () => add(type))));
    };
    search.addEventListener('input', drawOptions);
    dialog.replaceChildren(element('h2', {}, parent ? 'Agregar componente' : 'Agregar sección'), search, options, button('Cerrar', () => dialog.close()));
    drawOptions();
    dialog.showModal();
  }

  function fieldEditor(node, key, field) {
    const initial = node.props[key] ?? field.initial;
    const props = { id: 'layout-field-' + key };
    if (field.kind === 'rich') {
      const editor = createRichTextEditor(props.id, field.label, String(initial), value => {
        node.props[key] = value;
        markDirty();
      });
      return element('div', { class: 'pm-builder-rich-field' }, element('label', { for: props.id }, field.label), editor.element);
    }
    let input;
    if (field.kind === 'select') input = element('select', props, ...field.options.map(value =>
      element('option', { value, selected: value === initial }, fixedTemplate() ? value.split('/').at(-1) : value)));
    else if (field.kind === 'flag') input = element('input', { ...props, type: 'checkbox', checked: initial });
    else input = element('input', { ...props, type: field.kind === 'number' ? 'number' : 'text', value: initial, maxlength: 1024 });
    input.addEventListener('input', () => {
      node.props[key] = field.kind === 'flag' ? input.checked : field.kind === 'number' ? Number(input.value) : input.value;
      markDirty();
    });
    const media = field.kind === 'image' ? button('Elegir imagen', () => mediaDialog(field, value => {
      input.value = value;
      node.props[key] = value;
      markDirty();
    })) : null;
    return element('label', { for: props.id, class: field.kind === 'flag' ? 'pm-builder-check' : '' }, field.label, input, media);
  }

  function manipulate(item) {
    const { node, index, nodes, parent } = item;
    const all = walk(state.layout.sections);
    const descendants = new Set(walk(node.children ?? []).map(row => row.node.id));
    const targets = all.filter(row => row.node !== parent && row.node !== node && visible(row.node) && !descendants.has(row.node.id)
      && state.schema.components[row.node.type]?.container);
    const update = () => { markDirty(); draw(); };
    function move(offset) {
      const position = index + offset;
      if (position < 0 || position >= nodes.length) return;
      nodes.splice(index, 1);
      nodes.splice(position, 0, node);
      update();
    }
    const select = element('select', { 'aria-label': 'Mover componente', onchange: event => {
      if (!event.target.value) return;
      if (event.target.value === 'root') {
        nodes.splice(index, 1); state.layout.sections.push(node);
      } else {
        const target = targets.find(row => row.node.id === event.target.value)?.node;
        if (!target) return;
        nodes.splice(index, 1); (target.children ??= []).push(node);
      }
      update();
    } }, element('option', { value: '' }, 'Mover a…'),
    node.type === 'section' && parent ? element('option', { value: 'root' }, 'Nivel principal') : null,
    ...targets.map(row => element('option', { value: row.node.id }, label(row.node))));
    return element('div', { class: 'pm-builder-actions' }, button('Subir', () => move(-1), { disabled: index === 0 }),
      button('Bajar', () => move(1), { disabled: index >= nodes.length - 1 }), fixedTemplate() ? null : select,
      fixedTemplate() ? null : button('Eliminar', () => {
        if (!confirm(`¿Eliminar «${label(node)}» y lo que contiene?`)) return;
        nodes.splice(index, 1); state.selected = parent?.id ?? state.layout.sections[0]?.id ?? ''; update();
      }));
  }

  function draw() {
    syncPreview();
    drawToolbar();
    if (!state.schema) return;
    const sidebar = element('aside', { class: 'pm-builder-sidebar' });
    if (!lockedId) {
      const pages = element('select', { 'aria-label': 'Página', onchange: event => loadEntry(event.target.value) }, element('option', { value: '' }, 'Elegí una página'),
        ...state.entries.map(entry => element('option', { value: entry.id, selected: entry.id === state.entry?.id }, entry.title || entry.slug)));
      sidebar.append(element('label', {}, 'Páginas', pages));
    }
    const editor = element('section', { class: 'pm-builder-fields' });
    root.replaceChildren(sidebar, editor);
    if (!state.layout) {
      editor.append(element('p', {}, lockedId ? 'No pudimos abrir el diseño de este borrador.' : 'Elegí un borrador o creá una página para empezar.'));
      return;
    }
    sidebar.append(element('div', { class: 'pm-builder-actions', 'aria-label': 'Editar página' },
      button('Datos de la página', () => { state.view = 'document'; draw(); }, { 'aria-pressed': String(state.view === 'document') }),
      button('Diseño', () => { state.view = 'layout'; draw(); }, { 'aria-pressed': String(state.view === 'layout') })));
    if (state.view === 'document') {
      editor.append(element('h2', {}, 'Datos de la página'),
        ...Object.entries(state.entry.fields ?? {}).map(([key, spec]) => {
          if (key === 'layoutSections' && fixedTemplate()) return null;
          return drawDocumentField(spec, state.document?.[key], value => { state.document[key] = value; markDirty(); });
        }).filter(Boolean));
      return;
    }
    const navigationDefault = state.entry.kind === 'proposal' ? 'custom' : 'public';
    const navigationOptions = { default: `Por defecto (${navigationDefault === 'public' ? 'Pública' : 'Personalizada'})`,
      public: 'Pública', custom: 'Personalizada' };
    const navigation = element('fieldset', { class: 'pm-builder-navigation' }, element('legend', {}, 'Navegación de la página'));
    for (const [key, label] of [['header', 'Encabezado'], ['footer', 'Pie de página']]) {
      const select = element('select', { 'aria-label': label, onchange: event => {
        const choices = { ...state.layout.navigation };
        if (event.target.value === 'default') delete choices[key];
        else choices[key] = event.target.value;
        state.layout.navigation = Object.keys(choices).length ? choices : undefined;
        markDirty();
      } }, ...Object.entries(navigationOptions).map(([value, title]) =>
        element('option', { value, selected: value === (state.layout.navigation?.[key] ?? 'default') }, title)));
      navigation.append(element('label', {}, label, select));
    }
    sidebar.append(navigation);
    sidebar.append(element('h2', {}, 'Estructura'), ...(fixedTemplate() ? [] : [button('+ Agregar sección', () => insertDialog(null))]), drawTree(state.layout.sections));
    const selected = walk(state.layout.sections).find(item => item.node.id === state.selected);
    if (!lockedId) editor.append(element('h2', {}, state.entry.title));
    if (!selected) { editor.append(element('p', {}, 'Seleccioná un componente para editarlo.')); return; }
    const { node } = selected;
    const config = fixedTemplate() ? state.schema.huella.fields[node.id] : state.schema.components[node.type];
    editor.append(element('h3', {}, label(node)), manipulate(selected));
    if (config.container) editor.append(button('+ Agregar componente dentro', () => insertDialog(node)));
    if (node.appearance !== undefined && node.children?.some(child => child.type === 'fragment' || child.type === 'reference') && ['heading','richText','button'].includes(node.type)) {
      editor.append(element('p', {}, 'Podés editar los detalles de texto que aparecen en su interior o reemplazarlos con este campo.'));
    }
    for (const [key, field] of Object.entries(config.fields)) {
      const definition = !fixedTemplate() ? field : field.kind === 'image' ? {
        ...field, kind: 'select', options: state.schema.huella.images,
      } : { ...field, kind: field.kind === 'lines' || field.initial.length > 110 ? 'rich' : field.kind };
      editor.append(fieldEditor(node, key, definition));
    }
  }

  const signal = lifetime.signal;
  window.addEventListener('beforeunload', event => { if (state.dirty) { event.preventDefault(); event.returnValue = ''; } }, { signal });
  document.addEventListener('fullscreenchange', updateFullscreen, { signal });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && expanded && !dialog.open) void toggleFullscreen();
  }, { signal });
  if (lockedId) document.addEventListener('click', event => {
    if (!state.dirty || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link || (link.target && link.target !== '_self') || link.origin !== window.location.origin || link.pathname === window.location.pathname) return;
    if (!confirm('¿Descartar los cambios sin guardar?')) { event.preventDefault(); event.stopPropagation(); }
    else state.dirty = false;
  }, { capture: true, signal });

  change(async () => {
    const [schema, pages] = await Promise.all([action('documentation'), action(lockedId ? 'open_draft' : 'list', lockedId ? { id: lockedId } : {})]);
    state.schema = schema;
    if (lockedId) { openEntry(pages.entry); return; }
    state.entries = pages.entries;
    const selected = new URLSearchParams(window.location.search).get('pagina');
    if (state.entries.some(entry => entry.id === selected)) openEntry((await action('open_draft', { id: selected })).entry);
  });
  return () => {
    lifetime.abort();
    if (document.fullscreenElement === container) void document.exitFullscreen().catch(() => {});
    container.removeAttribute('data-expanded');
  };
}

if (typeof document !== 'undefined' && document.body?.matches('.pm-layout-admin[data-api]')) mountLayoutBuilder(document.body);
