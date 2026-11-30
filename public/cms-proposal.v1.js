const main = document.querySelector('#cms-page');
let pending;

async function openProposal() {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  const hero = document.createElement('div');
  hero.className = 'hero';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.textContent = 'Abriendo la propuesta…';
  hero.append(status);
  main.replaceChildren(hero);

  const token = location.hash.slice(1);
  if (!/^[a-f0-9]{64}$/.test(token)) {
    status.textContent = 'Este enlace de propuesta no está disponible.';
    return;
  }
  try {
    const response = await fetch(location.pathname, {
      method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    if (!response.ok) throw new Error();
    const source = new DOMParser().parseFromString(await response.text(), 'text/html');
    const content = source.querySelector('#cms-page');
    if (!content) throw new Error();
    if (!controller.signal.aborted) main.replaceChildren(...content.childNodes);
  } catch {
    if (!controller.signal.aborted) {
      status.textContent = 'La propuesta no está disponible o el enlace ya venció. Pedile a Pueblo Mágico un enlace nuevo.';
    }
  }
}

// The share credential lives in the fragment. Section navigation must never replace it.
main.addEventListener('click', event => {
  const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
  if (!link) return;
  event.preventDefault();
  const section = document.getElementById(link.getAttribute('href').slice(1));
  if (section && main.contains(section)) {
    if (section.matches('.av-days')) {
      section.closest('.av-itinerary')?.querySelectorAll('.av-days')
        .forEach(days => days.toggleAttribute('data-active', days === section));
    }
    section.setAttribute('tabindex', '-1');
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start' });
  }
});
addEventListener('hashchange', openProposal);
void openProposal();
