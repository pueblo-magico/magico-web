const main = document.querySelector('#cms-draft-preview');
let pending;

async function openDraftPreview() {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  const status = document.createElement('p');
  status.className = 'notice';
  status.setAttribute('role', 'status');
  status.textContent = 'Abriendo la vista previa…';
  main.replaceChildren(status);

  const token = location.hash.slice(1);
  try {
    if (!/^[a-f0-9-]{36}\.[1-9]\d{0,15}\.\d{10}\.[a-f0-9]{64}$/.test(token)) throw new Error();
    const response = await fetch(location.pathname, {
      method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
    });
    if (!response.ok) throw new Error();
    const markup = await response.text();
    if (controller.signal.aborted) return;
    const frame = document.createElement('iframe');
    frame.title = 'Vista previa privada del borrador';
    frame.setAttribute('sandbox', response.headers.get('X-CMS-Preview-Booking-Links') === '1' || response.headers.get('X-CMS-Preview-External-Links') === '1'
      ? 'allow-popups allow-popups-to-escape-sandbox' : '');
    frame.referrerPolicy = 'no-referrer';
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;min-height:0;border:0;border-radius:0;background:#fff';
    frame.srcdoc = markup;
    main.replaceChildren(frame);
  } catch {
    if (!controller.signal.aborted) status.textContent = 'La vista previa no está disponible o el enlace venció.';
  }
}

addEventListener('hashchange', openDraftPreview);
void openDraftPreview();
