const main = document.querySelector('#cms-page');
let pending;

async function fetchProposal(input) {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  const response = await fetch(location.pathname, {
    method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });
  if (response.status === 429) return 'Demasiados intentos. Probá de nuevo en unos minutos.';
  if (!response.ok) throw new Error();
  const source = new DOMParser().parseFromString(await response.text(), 'text/html');
  const content = source.querySelector('#cms-page');
  if (!content) throw new Error();
  if (!controller.signal.aborted) main.replaceChildren(...content.childNodes);
  return '';
}

async function openProposal() {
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
    await fetchProposal({ token });
  } catch {
    if (status.isConnected) {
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
    section.setAttribute('tabindex', '-1');
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start' });
  }
});
const login = document.querySelector('#cms-proposal-login');
if (login) {
  const status = document.querySelector('#cms-proposal-status');
  const submit = login.querySelector('button');
  login.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    status.textContent = 'Verificando acceso…';
    const { username, password } = Object.fromEntries(new FormData(login));
    try {
      status.textContent = await fetchProposal({ username, password });
    } catch {
      status.textContent = 'El usuario o la contraseña no son válidos, o el acceso venció.';
    } finally {
      login.elements.password.value = '';
      submit.disabled = false;
    }
  });
} else {
  addEventListener('hashchange', openProposal);
  void openProposal();
}
