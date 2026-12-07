for (const tabs of document.querySelectorAll('[data-layout-tabs]')) {
  const list = tabs.querySelector(':scope > [role="tablist"]');
  const buttons = Array.from(list.querySelectorAll(':scope > button'));
  function select(tab) {
    for (const button of buttons) {
      const active = button === tab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      const panel = document.getElementById(button.getAttribute('aria-controls'));
      if (panel) panel.hidden = !active;
    }
  }
  list.addEventListener('click', event => { if (buttons.includes(event.target)) select(event.target); });
  list.addEventListener('keydown', event => {
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    const delta = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : 0;
    const next = event.key === 'Home' ? buttons[0] : event.key === 'End' ? buttons.at(-1) : delta ? buttons[(index + delta + buttons.length) % buttons.length] : null;
    if (next) { event.preventDefault(); select(next); next.focus(); }
  });
}
