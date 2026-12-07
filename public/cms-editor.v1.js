import './website-auth-popup.v1.js?v=2';
import { createEventFields } from './cms-event-editor.v1.js?v=12';
import { createProposalFields } from './cms-quote-editor.v1.js?v=11';
import { openMediaPicker } from './cms-media-picker.v1.js?v=1';

const root = document.querySelector('#cms-editor');
const feedback = document.querySelector('#cms-feedback');
const API = root.dataset.api || '/api/v1/cms/';
const editorPath = root.dataset.editorPath || '/admin/contenido';
const payloadEditor = root.dataset.auth === 'payload';
const canPublish = root.dataset.canPublish !== 'false';
const newEntryFormats = new Map([
  ['evento', 'event'],
  ['presupuesto', 'proposal'],
  ['presupuesto-compuesto', 'proposal'],
]);
let signedIn = false;
let activeEditor = null;
let duplicateSource = null;
let routeQueued = false;
let pending = false;
let nextErrorId = 0;
let nextLabelId = 0;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'className') node.className = value;
    else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (typeof value === 'boolean') node[name] = value;
    else node.setAttribute(name, value);
  }
  node.append(...children.filter(x => x != null && x !== false));
  return node;
}
const button = (label, click, className = 'secondary') => el('button', { type: 'button', onclick: click, className }, label);
function editorUrl(params) {
  const query = new URLSearchParams(params).toString();
  return query ? editorPath + '?' + query : editorPath;
}
function editUrl(id, panel) {
  return editorUrl(panel ? { editar: id, vista: panel } : { editar: id });
}
function setRoute(href, replace = false) {
  if (location.pathname + location.search + location.hash === href) return;
  if (replace) history.replaceState(null, '', href);
  else history.pushState(null, '', href);
}
function routeLink(label, href, className = 'secondary', beforeNavigate) {
  return el('a', { href, className: 'button ' + className, onclick: event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (pending || beforeNavigate?.() === false) return;
    setRoute(href);
    requestRoute();
  } }, label);
}
function requestRoute() {
  if (pending) routeQueued = true;
  else void work(renderRoute);
}
async function copyLink(link, destination, label) {
  if (navigator.clipboard) {
    try { await navigator.clipboard.writeText(link); return true; } catch { /* manual fallback */ }
  }
  const field = destination.querySelector('input[aria-label="' + label + '"]')
    || el('input', { readOnly: true, 'aria-label': label });
  field.value = link;
  destination.append(field);
  field.select();
  return false;
}
function note(message = '', error = false) {
  feedback.className = error ? 'notice error' : 'notice';
  feedback.textContent = message;
}
async function api(action, params = {}) {
  const response = await fetch(API + action, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const result = await response.json().catch(() => ({ error: 'No pudimos conectar con el editor.' }));
  if (!response.ok) throw Object.assign(new Error(result.error || 'No pudimos completar la acción.'),
    { status: response.status, code: result.code, fields: result.fields });
  return result;
}
async function work(action, keepViewOn401 = false) {
  if (pending) return;
  pending = true;
  root.setAttribute('aria-busy', 'true');
  clearFieldErrors();
  try { await action(); }
  catch (error) {
    if (error.code === 'cms_access_denied') showLogin(true);
    else if (error.status === 401 && !keepViewOn401) showLogin();
    const marked = error.fields && showFieldErrors(error.fields);
    note(marked ? 'Revisá los campos marcados.' : error.message || 'No pudimos completar la acción.', true);
  } finally {
    pending = false;
    root.removeAttribute('aria-busy');
    if (routeQueued) {
      routeQueued = false;
      requestRoute();
    }
  }
}
function clearFieldError(control) {
  const id = control.dataset.cmsErrorId;
  if (!id) return;
  document.getElementById(id)?.remove();
  const descriptions = (control.getAttribute('aria-describedby') || '').split(' ').filter(x => x && x !== id);
  if (descriptions.length) control.setAttribute('aria-describedby', descriptions.join(' '));
  else control.removeAttribute('aria-describedby');
  control.removeAttribute('aria-invalid');
  delete control.dataset.cmsErrorId;
}
function clearFieldErrors() {
  root.querySelectorAll('[data-cms-error-id]').forEach(clearFieldError);
}
function showFieldErrors(fields) {
  const form = root.querySelector('#cms-content-form');
  if (!form) return;
  const nestedNames = {
    sections: { title: 'sectionTitle', text: 'sectionText', image: 'sectionImage', alt: 'sectionAlt' },
    lines: { label: 'lineLabel', quantity: 'lineQuantity', amountMinor: 'linePrice' },
  };
  const controls = [];
  for (const [path, message] of Object.entries(fields)) {
    const parts = path.split('.');
    const kind = parts[0];
    let control = Array.from(form.querySelectorAll('[data-cms-path]')).find(el => el.dataset.cmsPath === path);
    if (!control && Object.hasOwn(nestedNames, kind)) {
      const collection = form.querySelector('[data-cms-collection="' + kind + '"]');
      if (parts.length === 1) control = collection?.querySelector('[data-cms-add]');
      else if (/^\d+$/.test(parts[1]) && Object.hasOwn(nestedNames[kind], parts[2])) {
        control = collection?.querySelectorAll('.collection-row')[Number(parts[1])]
          ?.querySelector('[name="' + nestedNames[kind][parts[2]] + '"]');
      }
    } else if (!control && parts.length === 1) control = form.elements.namedItem(path);
    if (!(control instanceof HTMLElement) || typeof message !== 'string') continue;
    clearFieldError(control);
    const id = 'cms-error-' + (++nextErrorId);
    const description = el('span', { id, className: 'field-error' }, message);
    const label = control.closest('label');
    if (label?.querySelector('.field-label')) label.append(description);
    else (label || control).after(description);
    control.dataset.cmsErrorId = id;
    if (control.tagName !== 'BUTTON') control.setAttribute('aria-invalid', 'true');
    control.setAttribute('aria-describedby', [control.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
    controls.push(control);
  }
  controls.sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  controls[0]?.focus();
  return controls.length;
}
function showLogin(accessDenied = false) {
  signedIn = false;
  activeEditor = null;
  duplicateSource = null;
  proposalContract = null;
  eventLayoutContract = null;
  if (payloadEditor) {
    root.replaceChildren(el('div', { className: 'panel login' }, el('h2', {}, 'Acceso al contenido compartido'),
      accessDenied ? el('a', { href: '/payload-dev/admin' }, 'Volver a Payload')
        : el('a', { href: '/payload-dev/admin/login' }, 'Ingresar a Payload con Mágico Auth')));
    return;
  }
  if (root.dataset.auth === 'magico') {
    const params = new URLSearchParams({ returnTo: location.pathname + location.search });
    const action = accessDenied ? 'switch' : 'login';
    const embedded = window.self !== window.top;
    root.replaceChildren(el('div', { className: 'panel login' }, el('h2', {}, 'Acceso del equipo'),
      el('button', { type: 'button', 'data-website-auth-popup': '/api/v1/auth/' + action + '?' + params },
        accessDenied ? 'Cambiar de cuenta' : 'Ingresar con Mágico Auth'),
      ...(embedded ? [
        el('p', {}, 'Después de ingresar, volvé a esta vista y actualizala.'),
        button('Actualizar vista', () => location.reload()),
      ] : [])));
    root.querySelector('button').focus();
    return;
  }
  const input = el('input', {
    type: 'password', autocomplete: 'current-password', required: true, maxlength: '70', spellcheck: false,
  });
  const form = el('form', { className: 'panel login', onsubmit: event => {
    event.preventDefault();
    void work(async () => {
      const key = input.value.trim();
      input.value = '';
      await api('login', { key });
      signedIn = true;
      await renderRoute();
    }, true);
  } }, el('h2', {}, 'Acceso del equipo'), el('label', {}, 'Tu clave personal', input),
  el('button', { type: 'submit' }, 'Ingresar'));
  root.replaceChildren(form);
  input.focus();
}
const actionLabels = { create: 'Creó el borrador', save: 'Guardó el borrador', publish: 'Publicó',
  unpublish: 'Retiró la publicación', 'rotate-link': 'Renovó el enlace', 'set-proposal-access': 'Cambió el acceso al presupuesto' };

async function showList() {
  const { entries, actor } = await api('list');
  signedIn = true;
  note();
  const list = el('ul', { className: 'entries' });
  for (const entry of entries) {
    const label = entry.kind === 'event' ? 'Evento' : 'Presupuesto';
    list.append(el('li', {},
      el('div', {}, el('strong', {}, entry.title || entry.slug),
        el('small', {}, label + ' · ' + (entry.isPublished ? 'Publicado' : 'Borrador'))),
      routeLink('Editar', editUrl(entry.id))));
  }
  root.replaceChildren(
    el('div', { className: 'toolbar' }, el('p', {}, 'Ingresaste como ', el('strong', {}, actor)),
      !payloadEditor && button('Cerrar sesión', () => void work(async () => { await api('logout'); note(); showLogin(); }))),
    el('div', { className: 'toolbar' },
      routeLink('Nuevo evento', editorUrl({ nuevo: 'evento' }), 'primary'),
      routeLink('Nuevo presupuesto', editorUrl({ nuevo: 'presupuesto' })),
      routeLink('Nuevo presupuesto compuesto', editorUrl({ nuevo: 'presupuesto-compuesto' }), 'primary'),
      routeLink('Constructor de páginas', editorUrl({ nuevo: 'constructor' }), 'primary')),
    entries.length ? list : el('p', {}, 'Todavía no hay páginas. Creá un evento o un presupuesto para empezar.'));
}

let proposalContract;
let eventLayoutContract;
async function getEventLayoutContract() {
  if (!eventLayoutContract) eventLayoutContract = await api('event-layout-schema');
  return eventLayoutContract;
}
async function getProposalContract() {
  if (!proposalContract) proposalContract = await api('proposal-schema');
  return proposalContract;
}
const blank = kind => ({ kind, slug: '', draft: { kind, sections: [], lines: [], currency: 'ARS', showInAgenda: true } });
async function openForRoute(id) {
  try {
    const entry = await api('open', { id });
    signedIn = true;
    return entry;
  } catch (error) {
    if (error.status === 404) root.replaceChildren(routeLink('Volver a la lista', editorPath));
    throw error;
  }
}
async function renderEditor(entry) {
  const contract = entry.kind === 'event' ? await getEventLayoutContract()
    : entry.draft.composer ? await getProposalContract() : null;
  activeEditor = showEditor(entry, contract);
}
async function renderRoute() {
  const params = new URLSearchParams(location.search);
  const editId = params.get('editar');
  const copyId = params.get('duplicar');
  const format = params.get('nuevo');
  const sourceForCopy = duplicateSource;
  duplicateSource = null;
  if (editId) {
    if (activeEditor?.id() !== editId) {
      activeEditor = null;
      await renderEditor(await openForRoute(editId));
    }
    await activeEditor.showPanel(params.get('vista'));
    return;
  }
  activeEditor = null;
  if (copyId) {
    const source = sourceForCopy?.id === copyId ? sourceForCopy : await openForRoute(copyId);
    const { slug } = await api('suggest-copy-slug', { kind: source.kind, slug: source.slug });
    await renderEditor({ kind: source.kind, slug, draft: source.draft });
    note('Copia nueva. Guardá el borrador para crear la página.');
    return;
  }
  if (format === 'constructor') {
    const { templates, sources } = await api('builder-schema');
    signedIn = true;
    const picker = el('select', {},
      el('optgroup', { label: 'Plantillas' }, ...templates.map(item =>
        el('option', { value: 'template:' + item.id }, item.label))),
      el('optgroup', { label: 'Páginas de referencia' }, ...sources.map(item =>
        el('option', { value: 'source:' + item.id }, item.label))));
    root.replaceChildren(routeLink('Volver a la lista', editorPath),
      el('div', { className: 'panel' }, el('h2', {}, 'Constructor de páginas'),
        el('label', {}, 'Plantilla o página de referencia', picker),
        button('Empezar borrador', () => void work(async () => {
          const [field, value] = picker.value.split(':');
          const composed = await api('builder-compose', { [field]: value });
          const title = composed.draft.title;
          const slug = title ? slugify(title + (field === 'source' ? ' copia' : '')) : '';
          await renderEditor({ ...composed, slug });
          note('Revisá y guardá el borrador para crear la página.');
        }))));
    return;
  }
  if (newEntryFormats.has(format)) {
    if (!signedIn) {
      await api('list');
      signedIn = true;
    }
    const entry = format === 'presupuesto-compuesto'
      ? { ...await api('builder-compose', { template: 'proposal-retreat-default' }), slug: '' }
      : blank(newEntryFormats.get(format));
    await renderEditor(entry);
    return;
  }
  await showList();
}
const slugify = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64).replace(/-$/, '');
const valueOf = (form, name) => form.elements.namedItem(name).value.trim();
function inputField(name, label, value = '', opts = {}) {
  const { long, type = 'text', imagePicker, ...attrs } = opts;
  const labelId = 'cms-label-' + (++nextLabelId);
  const field = long ? el('textarea', { name, rows: '4', ...attrs }, value)
    : el('input', { name, type, value, ...attrs });
  field.setAttribute('aria-labelledby', labelId);
  const wrapper = el('label', {}, el('span', { id: labelId, className: 'field-label' }, label), field);
  if (!imagePicker) return wrapper;
  const choose = button('Elegir de la biblioteca', () => openMediaPicker(field, choose, { api, button, el }));
  choose.setAttribute('aria-haspopup', 'dialog');
  return el('div', { className: 'cms-image-field' }, wrapper, choose);
}
function makeCollection(title, rows, renderRow, max) {
  const items = el('div', { className: 'collection-items' });
  const add = value => {
    if (items.children.length >= max) { note('Se alcanzó el máximo de ' + max + '.', true); return; }
    const row = el('div', { className: 'collection-row' });
    const actions = el('div', { className: 'toolbar' },
      button('Subir', () => { if (row.previousElementSibling) items.insertBefore(row, row.previousElementSibling); }),
      button('Bajar', () => { if (row.nextElementSibling) items.insertBefore(row.nextElementSibling, row); }),
      button('Quitar', () => row.remove()));
    row.append(renderRow(value), actions);
    items.append(row);
  };
  rows.forEach(add);
  const section = title === 'Secciones';
  const addButton = button('Agregar ' + (section ? 'sección' : 'ítem'), () => {
    const before = items.children.length;
    add({});
    if (items.children.length > before) {
      clearFieldError(addButton);
      items.lastElementChild.querySelector('input').focus();
    }
  });
  addButton.dataset.cmsAdd = '1';
  return el('fieldset', { className: 'panel', 'data-cms-collection': section ? 'sections' : 'lines' },
    el('legend', {}, title), items, addButton);
}
const sectionsBlock = sections => makeCollection('Secciones', sections, s => el('div', { className: 'grid' },
  inputField('sectionTitle', 'Título (por ejemplo: Programa o Preguntas frecuentes)', s.title, { maxlength: '95' }),
  inputField('sectionText', 'Texto', s.text, { long: true, maxlength: '3200' }),
  inputField('sectionImage', 'Imagen (opcional)', s.image, { maxlength: '500', imagePicker: true }),
  inputField('sectionAlt', 'Descripción de imagen', s.alt, { maxlength: '180' })), 10);
const linesBlock = lines => makeCollection('Ítems', lines, l => el('div', { className: 'grid' },
  inputField('lineLabel', 'Concepto', l.label, { maxlength: '160' }),
  inputField('lineQuantity', 'Cantidad', l.quantity ?? 1, { type: 'number', min: '1', max: '10000', step: '1' }),
  inputField('linePrice', 'Precio unitario (ej. 65000,00)', l.amountMinor == null ? '' : (l.amountMinor / 100).toFixed(2).replace('.', ','),
    { inputmode: 'decimal' })), 40);

function showEditor(entry, contract = null) {
  note();
  const event = entry.kind === 'event';
  const data = entry.draft;
  const eventFields = event ? createEventFields(data, { el, inputField, button, note }, {
    layoutSchema: contract, checkReservas: bookingUrl => api('check-reservas-link', { bookingUrl }),
  }) : null;
  const quote = !event && data.composer ? createProposalFields(data.composer, contract, { el, inputField, button, note }) : null;
  const sectionFields = event || quote ? null : sectionsBlock(data.sections || []);
  const pricing = event || quote ? null : linesBlock(data.lines || []);
  const form = el('form', { id: 'cms-content-form', autocomplete: 'off', noValidate: true, onsubmit: e => {
    e.preventDefault();
    void work(() => save('Borrador guardado.'));
  } },
    el('fieldset', { className: 'panel' }, el('legend', {}, 'Contenido principal'),
      inputField('title', 'Título', data.title, { maxlength: '110' }),
      inputField('slug', 'Identificador de la página', entry.slug, { maxlength: '64', readOnly: !!entry.slugLocked }),
      el('p', { className: 'facts' }, event ? 'Podés cambiar la URL hasta la primera publicación.' : 'Podés cambiar el identificador hasta la primera publicación.'),
      inputField('intro', event && data.pageType !== 'landing' ? 'Introducción para la agenda' : 'Introducción', data.intro, { long: true, maxlength: '1800' }),
      el('div', { className: 'grid' },
        inputField('image', 'Imagen de portada', data.image, { maxlength: '500', imagePicker: true }),
        inputField('alt', 'Descripción de portada', data.alt, { maxlength: '180' }))),
    event && data.pageType === 'landing'
      ? el('p', { className: 'facts' }, 'Landing libre · sin publicación en agenda')
      : event
      ? el('fieldset', { className: 'panel' }, el('legend', {}, 'Evento y agenda'),
          el('div', { className: 'grid' },
            inputField('start', 'Fecha de inicio', data.start, { type: 'date' }),
            inputField('end', 'Fecha de fin (opcional)', data.end, { type: 'date' })),
          inputField('location', 'Lugar', data.location, { maxlength: '220' }),
          el('label', { className: 'check' }, el('input', { name: 'showInAgenda', type: 'checkbox', checked: data.showInAgenda !== false }), 'Mostrar en la agenda'))
      : el('fieldset', { className: 'panel' }, el('legend', {}, 'Presupuesto'),
          inputField('client', 'Cliente o grupo', data.client, { maxlength: '180' }),
          el('div', { className: 'grid' },
            inputField('dates', 'Fechas del encuentro', data.dates, { maxlength: '180' }),
            inputField('guests', 'Personas', data.guests, { maxlength: '100' }),
            inputField('validThrough', 'Válida hasta (inclusive, hora de Córdoba)', data.validThrough, { type: 'date' }),
            el('label', {}, 'Moneda', el('select', { name: 'currency' },
              el('option', { value: 'ARS', selected: data.currency !== 'USD' }, 'ARS'),
              el('option', { value: 'USD', selected: data.currency === 'USD' }, 'USD')))),
          !quote && inputField('includes', 'Qué incluye', data.includes, { long: true, maxlength: '3200' }),
          inputField('terms', 'Condiciones', data.terms, { long: true, maxlength: '3200' })),
    pricing, sectionFields, eventFields?.hero, eventFields?.sections, quote?.node);
  const status = el('p', { className: 'eyebrow' });
  const links = el('div', { className: 'toolbar' });
  const accessPanel = el('div');
  const previewBox = el('div');
  const historyBox = el('div');
  const slug = form.elements.namedItem('slug');
  form.addEventListener('input', e => clearFieldError(e.target));
  form.addEventListener('change', e => clearFieldError(e.target));
  const title = form.elements.namedItem('title');
  if (entry.slug) slug.dataset.custom = '1';
  title.addEventListener('input', () => { if (!slug.readOnly && !slug.dataset.custom) slug.value = slugify(title.value); });
  slug.addEventListener('input', () => { slug.dataset.custom = '1'; });

  function values() {
    const v = n => valueOf(form, n);
    const rows = (block, prefix) => [...block.querySelectorAll('.collection-row')].map(row => key =>
      row.querySelector('[name="' + prefix + key + '"]').value.trim());
    const base = { title: v('title'), intro: v('intro'), image: v('image'), alt: v('alt') };
    if (event && data.pageType === 'landing') return { ...base, pageType: 'landing', ...eventFields.read(), showInAgenda: false };
    if (event) return { ...base, start: v('start'), end: v('end'), location: v('location'),
      ...eventFields.read(), showInAgenda: form.elements.namedItem('showInAgenda').checked };
    if (quote) return { ...base, composer: quote.read(), client: v('client'), dates: v('dates'), guests: v('guests'),
      currency: v('currency'), validThrough: v('validThrough'), terms: v('terms') };
    const lines = rows(pricing, 'line').map(get => {
      const amount = get('Price').replace(',', '.');
      return { label: get('Label'), quantity: /^\d+$/.test(get('Quantity')) ? Number(get('Quantity')) : null,
        amountMinor: /^\d{1,8}(?:\.\d{1,2})?$/.test(amount) ? Math.round(Number(amount) * 100) : null };
    });
    return { ...base, sections: rows(sectionFields, 'section').map(get => ({
      title: get('Title'), text: get('Text'), image: get('Image'), alt: get('Alt'),
    })), lines, client: v('client'), dates: v('dates'), guests: v('guests'),
      currency: v('currency'), validThrough: v('validThrough'), includes: v('includes'), terms: v('terms') };
  }
  async function save(message, publish = false, draft = values()) {
    const currentUrl = location.href;
    const isNew = !entry.id;
    const nextSlug = slug.value.trim();
    entry = isNew
      ? await api('create', { kind: entry.kind, slug: nextSlug, draft, publish })
      : await api(publish ? 'publish' : 'save', { id: entry.id, version: entry.version, slug: nextSlug, draft });
    const stayedOnPage = location.href === currentUrl;
    if (isNew && stayedOnPage) setRoute(editUrl(entry.id), true);
    slug.value = entry.slug;
    slug.dataset.custom = '1';
    refresh();
    if (message) note(message);
    return stayedOnPage;
  }
  async function showPanel(panel) {
    previewBox.replaceChildren();
    historyBox.replaceChildren();
    if (panel === 'previa') {
      const previewed = { id: entry.id, version: entry.version };
      const { markup, interactive, bookingLinks } = await api('preview', previewed);
      const duration = el('input', { type: 'number', min: 1, step: 1, value: 24, required: true });
      const unit = el('select', {},
        el('option', { value: 60 }, 'Minutos'),
        el('option', { value: 3600, selected: true }, 'Horas'),
        el('option', { value: 86400 }, 'Días'));
      const shareLink = el('div');
      const shareStatus = el('p', { className: 'notice', role: 'status' });
      const clearShare = () => {
        shareLink.replaceChildren();
        shareStatus.replaceChildren();
      };
      duration.addEventListener('input', clearShare);
      unit.addEventListener('change', clearShare);
      const copy = button('Copiar enlace temporal', () => {
        if (!duration.reportValidity()) return;
        void work(async () => {
          clearShare();
          note();
          const ttlSeconds = duration.valueAsNumber * Number(unit.value);
          duration.disabled = unit.disabled = copy.disabled = true;
          try {
            const { link, expiresAt } = await api('preview-link', { ...previewed, ttlSeconds });
            const copied = await copyLink(new URL(link, location.origin).href, shareLink, 'Enlace temporal para copiar');
            const expiry = new Date(expiresAt).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
            shareStatus.replaceChildren(copied ? 'Enlace copiado. ' : 'Copiá el enlace seleccionado. ',
              'Vence el ', el('time', { datetime: expiresAt }, expiry), ' o si cambia el borrador.');
          } finally {
            duration.disabled = unit.disabled = copy.disabled = false;
          }
        });
      });
      previewBox.replaceChildren(
        el('h3', {}, 'Vista previa del borrador'),
        routeLink('Cerrar vista previa', editUrl(entry.id)),
        el('fieldset', { className: 'panel' }, el('legend', {}, 'Enlace temporal'),
          el('div', { className: 'grid' }, el('label', {}, 'Duración', duration), el('label', {}, 'Unidad', unit)),
          copy, shareStatus, shareLink),
        el('iframe', { title: 'Vista previa del borrador', srcdoc: markup,
          sandbox: [interactive && 'allow-scripts allow-same-origin',
            bookingLinks && 'allow-popups allow-popups-to-escape-sandbox'].filter(Boolean).join(' ') }),
      );
      previewBox.scrollIntoView({ behavior: 'smooth' });
    } else if (panel === 'historial') {
      const { items } = await api('activity', { id: entry.id });
      historyBox.replaceChildren(
        el('h3', {}, 'Historial'),
        routeLink('Cerrar historial', editUrl(entry.id)),
        el('ul', {}, ...items.map(item => el('li', {}, (actionLabels[item.action] || item.action) + ' · '
          + item.label + ' · ' + new Date(item.occurredAt).toLocaleString('es-AR')))),
      );
      historyBox.scrollIntoView({ behavior: 'smooth' });
    }
  }
  function refresh() {
    slug.readOnly = !!entry.slugLocked;
    status.textContent = !entry.isPublished ? 'Borrador' : entry.hasUnpublishedChanges ? 'Publicado · cambios en borrador' : 'Publicado';
    links.replaceChildren();
    accessPanel.replaceChildren();
    if (!entry.id) return;
    links.append(
      routeLink('Duplicar como borrador', editorUrl({ duplicar: entry.id }), 'secondary', () => {
        duplicateSource = { ...entry, draft: values() };
      }),
      routeLink('Ver historial', editUrl(entry.id, 'historial')),
    );
    if (canPublish && !event && entry.proposalAccess) {
      const modes = { token: 'Enlace privado', public: 'Público con la URL', password: 'Usuario y contraseña' };
      const mode = el('select', {}, ...Object.entries(modes).map(([value, label]) =>
        el('option', { value, selected: entry.proposalAccess.mode === value }, label)));
      const username = el('input', { value: entry.proposalAccess.username || '', maxlength: 100, autocomplete: 'off' });
      const password = el('input', { type: 'password', minlength: 12, maxlength: 128, autocomplete: 'new-password' });
      const credentials = el('div', { className: 'grid cms-proposal-credentials' }, el('label', {}, 'Usuario', username),
        el('label', {}, 'Contraseña nueva', password));
      const update = () => {
        credentials.hidden = mode.value !== 'password';
        username.required = password.required = mode.value === 'password';
      };
      mode.addEventListener('change', update);
      update();
      accessPanel.append(el('form', { className: 'panel', onsubmit: event => {
        event.preventDefault();
        void work(async () => {
          if (mode.value === 'public' && !confirm('¿Permitir que cualquiera con la URL abra el presupuesto?')) return;
          const auth = mode.value === 'password' ? { username: username.value.trim(), password: password.value } : {};
          entry = await api('set-proposal-access', { id: entry.id, version: entry.version, mode: mode.value, ...auth });
          refresh();
          note('Acceso actualizado.');
        });
      } }, el('h3', {}, 'Acceso al presupuesto'), el('label', {}, 'Quién puede abrirlo', mode), credentials,
      el('p', { className: 'facts' }, 'Guardar el acceso no publica el borrador. Si el presupuesto ya está publicado, el cambio se aplica de inmediato.'),
      el('button', { type: 'submit' }, 'Guardar acceso')));
    }
    if (!entry.isPublished) return;
    const link = new URL(entry.link, location.origin).href;
    links.append(el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', className: 'button secondary' }, 'Abrir enlace'));
    links.append(button('Copiar enlace', () => void work(async () => {
      if (await copyLink(link, links, 'Enlace para copiar')) note('Enlace copiado.');
    })));
    if (canPublish) links.append(button('Retirar publicación', () => void work(async () => {
      if (!confirm('¿Querés retirar la página? Su enlace dejará de funcionar.')) return;
      entry = await api('unpublish', { id: entry.id, version: entry.version });
      refresh(); note('Publicación retirada.');
    })));
    if (canPublish && !event && entry.proposalAccess?.mode === 'token') links.append(button('Renovar enlace', () => void work(async () => {
      if (!confirm('¿Querés invalidar el enlace anterior y generar uno nuevo?')) return;
      entry = await api('rotate-link', { id: entry.id, version: entry.version });
      refresh(); note('Enlace renovado. El anterior ya no funciona.');
    })));
  }
  root.replaceChildren(
    el('div', { className: 'toolbar' }, routeLink('Volver a la lista', editorPath, 'secondary',
      () => confirm('¿Volver a la lista? Los cambios no guardados se perderán.')), status),
    el('h2', {}, event ? 'Evento' : 'Presupuesto'), form,
    el('div', { className: 'toolbar' },
      el('button', { type: 'submit', form: 'cms-content-form' }, 'Guardar borrador'),
      button('Vista previa', () => void work(async () => {
        if (!(await save())) return;
        setRoute(editUrl(entry.id, 'previa'));
        await showPanel('previa');
      })),
      canPublish && button('Publicar', () => void work(async () => {
        const draft = values();
        await api('validate', { kind: entry.kind, slug: slug.value.trim(), draft });
        if (!confirm(event ? '¿Publicar el evento?' : '¿Publicar y habilitar el enlace del presupuesto?')) return;
        await save('Página publicada.', true, draft);
      }), 'primary')),
    links, accessPanel, previewBox, historyBox);
  refresh();
  return { id: () => entry.id, showPanel };
}
window.addEventListener('popstate', requestRoute);
window.addEventListener('magico-website-auth-complete', () => {
  if (root.dataset.auth === 'magico' && !signedIn) requestRoute();
});
void work(async () => {
  try { await renderRoute(); }
  catch (error) { if (error.status !== 401) throw error; showLogin(); }
});
