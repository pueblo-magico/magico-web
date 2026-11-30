export function openMediaPicker(field, trigger, { api, button, el }) {
  const dialog = el('dialog', { className: 'cms-media-picker', 'aria-labelledby': 'cms-media-title' });
  const search = el('input', { type: 'search', maxlength: 160, placeholder: 'Ej. domos, Aula Verde' });
  const status = el('p', { role: 'status', className: 'facts' });
  const items = el('div', { className: 'cms-media-grid' });
  const pager = el('div', { className: 'toolbar' });
  let requestId = 0;

  async function load(offset) {
    const id = ++requestId;
    status.textContent = 'Buscando imágenes…';
    items.replaceChildren();
    pager.replaceChildren();
    try {
      const { images, total, nextOffset } = await api('list-media', { query: search.value.trim(), offset, limit: 24 });
      if (!dialog.open || requestId !== id) return;
      status.textContent = total
        ? `Imágenes ${offset + 1} a ${offset + images.length} de ${total}.`
        : 'No encontramos imágenes con esa búsqueda.';
      for (const image of images) {
        const pick = button(image.name, () => {
          field.value = image.src;
          field.dispatchEvent(new Event('input', { bubbles: true }));
          dialog.close();
        }, 'secondary cms-media-choice');
        pick.prepend(el('img', { src: image.src, alt: '', loading: 'lazy', decoding: 'async' }));
        if (image.folder) pick.append(el('small', {}, image.folder));
        items.append(pick);
      }
      if (offset) pager.append(button('Anterior', () => void load(Math.max(0, offset - 24))));
      if (nextOffset !== null) pager.append(button('Siguiente', () => void load(nextOffset)));
    } catch (error) {
      if (dialog.open && requestId === id) status.textContent = error.message || 'No pudimos cargar la biblioteca.';
    }
  }

  const filter = el('form', { className: 'toolbar', onsubmit: event => { event.preventDefault(); void load(0); } },
    el('label', {}, 'Buscar por nombre o carpeta', search), el('button', { type: 'submit' }, 'Buscar'));
  dialog.append(el('div', { className: 'toolbar cms-media-heading' },
    el('h2', { id: 'cms-media-title' }, 'Biblioteca de imágenes'), button('Cerrar', () => dialog.close())),
    filter, status, items, pager);
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (trigger.isConnected) trigger.focus();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  search.focus();
  void load(0);
}
