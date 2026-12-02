import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import * as editor from '../functions/admin/contenido.ts';
import * as api from '../functions/api/v1/cms/[action].ts';
import * as event from '../functions/eventos/[slug].ts';
import * as proposal from '../functions/presupuestos/cms/[id].ts';
import * as proposalBySlug from '../functions/presupuestos/[slug].ts';
import * as sharedPreview from '../functions/vista-previa.ts';
import { hash } from '../cms/store.ts';
import { sealWebsiteValue } from '../functions/_lib/websiteAuthCrypto.ts';
import { websiteAuthPopupCompletion } from '../functions/_lib/websiteAuthResponses.ts';
import { reservasBooking, reservasOffer, reservasResponse, reservasTestOrigin, reservasToken } from './fixtures/cms-reservas-offer.mjs';

const key = 'pmcms_' + 'aa'.repeat(32);
const origin = 'https://pueblo.test';
const websiteSecret = 'cms-test-website-session-secret-32';
const websiteIssuer = 'https://auth.example.com';
async function serve({ oidc = false } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../cms/migrations/0001_editorial.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../cms/migrations/0002_proposal_access.sql', import.meta.url), 'utf8'));
  sqlite.prepare('INSERT INTO cms_keys(digest,label) VALUES(?,?)').run(await hash(key), 'Equipo de prueba');
  const env = { CMS_LINK_SECRET: 'cc'.repeat(32), RESERVAS_PUBLIC_ORIGIN: reservasTestOrigin, CMS_DB: { prepare(sql) {
    const statement = sqlite.prepare(sql);
    function withArgs(...args) {
      return { bind: withArgs, first: async () => statement.get(...args) ?? null,
        all: async () => ({ results: statement.all(...args) }), run: async () => {
          const count = () => sqlite.prepare('SELECT total_changes() AS n').get().n;
          const before = count();
          statement.run(...args);
          return { meta: { changes: count() - before } };
        } };
    }
    return withArgs();
  } } };
  if (oidc) Object.assign(env, { CMS_AUTH_ORIGIN: origin, WEBSITE_BASE_URL: origin,
    MAGICO_AUTH_CLIENT_ID: 'cms-browser-test', MAGICO_AUTH_ISSUER: websiteIssuer, WEBSITE_SESSION_SECRET: websiteSecret });
  return async route => {
    try {
      const req = route.request();
      const url = new URL(req.url());
      const body = req.postDataBuffer();
      const request = new Request(url, { method: req.method(), headers: await req.allHeaders(), ...(body ? { body } : {}) });
      const parts = url.pathname.split('/');
      const get = req.method() === 'GET';
      let response;
      if (url.pathname === '/admin/contenido') response = editor.onRequestGet({ request, env, params: {} });
      if (url.pathname.startsWith('/api/v1/cms/')) response = await (get ? api.onRequestGet : api.onRequestPost)({ request, env, params: { action: parts[4] } });
      if (url.pathname === '/vista-previa') response = get ? sharedPreview.onRequestGet() : await sharedPreview.onRequestPost({ request, env, params: {} });
      if (url.pathname.startsWith('/eventos/')) response = await event.onRequestGet({ request, env, params: { slug: parts[2] } });
      if (url.pathname.startsWith('/presupuestos/cms/')) response = await (get ? proposal.onRequestGet : proposal.onRequestPost)({ request, env, params: { id: parts[3] } });
      else if (parts.length === 3 && parts[1] === 'presupuestos') {
        response = await (get ? proposalBySlug.onRequestGet : proposalBySlug.onRequestPost)({
          request, env, params: { slug: parts[2] }, next: () => new Response(null, { status: 404 }),
        });
      }
      if (/^\/cms-(?:editor|event-editor|quote-editor|proposal|content|draft-preview|media-picker|retreat)\.v1\.(?:css|js)$/.test(url.pathname)
        || url.pathname === '/website-auth-popup.v1.js' || url.pathname === '/aula-verde.v1.css') {
        const mime = url.pathname.endsWith('.css') ? 'text/css' : 'application/javascript';
        response = new Response(readFileSync(new URL('../public' + url.pathname, import.meta.url)), { headers: { 'Content-Type': mime } });
      }
      if (url.pathname === '/uploads/refu.webp') {
        response = new Response(readFileSync(new URL('../public/uploads/refu.webp', import.meta.url)), { headers: { 'Content-Type': 'image/webp' } });
      }
      response ??= new Response('Not found', { status: 404 });
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
    } catch {
      await route.fulfill({ status: 500 });
    }
  };
}

test('CMS sign-in and account switch open a sized popup and refresh the editor in place', { timeout: 30_000 }, async t => {
  const { chromium } = await import(process.env.CMS_TEST_PLAYWRIGHT
    ? pathToFileURL(process.env.CMS_TEST_PLAYWRIGHT).href : 'playwright');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CMS_TEST_CHROMIUM || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route(origin + '/**', await serve({ oidc: true }));
  const page = await context.newPage();
  const path = '/admin/contenido?editar=00000000-0000-0000-0000-000000000001&vista=previa';
  await page.goto(origin + path);
  const signIn = page.getByRole('button', { name: 'Ingresar con Mágico Auth' });
  const loginUrl = new URL(await signIn.getAttribute('data-website-auth-popup'), origin);
  assert.equal(loginUrl.pathname, '/api/v1/auth/login');
  assert.equal(loginUrl.searchParams.get('returnTo'), path);
  assert.equal(await page.getByLabel('Tu clave personal').count(), 0);

  const session = await sealWebsiteValue({ issuer: websiteIssuer, subject: 'without-cms-access', displayName: 'Visitante',
    expiresAt: Math.floor(Date.now() / 1_000) + 600 }, websiteSecret);
  await context.route(origin + '/api/v1/auth/login**', async route => {
    const url = new URL(route.request().url());
    assert.equal(url.searchParams.get('returnTo'), path);
    assert.equal(url.searchParams.get('popup'), '1');
    await route.fulfill({ body: 'Provider starts here', contentType: 'text/plain' });
  });
  await context.route(origin + '/api/v1/auth/test-complete', async route => {
    const response = websiteAuthPopupCompletion([]);
    await route.fulfill({ body: await response.text(), headers: Object.fromEntries(response.headers) });
  });
  await page.evaluate(() => {
    const open = window.open.bind(window);
    window.open = (...args) => {
      window.authPopupOptions = args[2];
      return open(...args);
    };
  });
  const [popup] = await Promise.all([context.waitForEvent('page'), signIn.click()]);
  await popup.waitForURL(origin + '/api/v1/auth/login**');
  assert.equal(await popup.evaluate(() => window.opener), null);
  assert.match(await page.evaluate(() => window.authPopupOptions), /^popup=yes,width=\d+,height=\d+,left=-?\d+,top=-?\d+$/);
  assert.equal(page.url(), origin + path);
  await context.addCookies([{ name: '__Host-magico_web_session', url: origin, httpOnly: true, secure: true, sameSite: 'Lax', value: session }]);
  await Promise.all([popup.waitForEvent('close'), popup.goto(origin + '/api/v1/auth/test-complete').catch(() => {})]);

  const switchAccount = page.getByRole('button', { name: 'Cambiar de cuenta' });
  const switchUrl = new URL(await switchAccount.getAttribute('data-website-auth-popup'), origin);
  assert.equal(switchUrl.pathname, '/api/v1/auth/switch');
  assert.equal(switchUrl.searchParams.get('returnTo'), path);
  assert.equal(page.url(), origin + path);
  await page.getByText('Tu cuenta no tiene acceso editorial.').waitFor();

  await page.evaluate(() => { window.open = () => null; });
  const dialog = page.waitForEvent('dialog');
  const click = switchAccount.click();
  const blocked = await dialog;
  assert.match(blocked.message(), /ventanas emergentes/);
  await blocked.accept();
  await click;
  assert.equal(page.url(), origin + path);
});

test('mobile page builder saves and previews a composition from a landing template', { timeout: 30_000 }, async t => {
  const { chromium } = await import(process.env.CMS_TEST_PLAYWRIGHT
    ? pathToFileURL(process.env.CMS_TEST_PLAYWRIGHT).href : 'playwright');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CMS_TEST_CHROMIUM || undefined });
  t.after(() => browser.close());
  const editorContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await editorContext.route(origin + '/**', await serve());
  const page = await editorContext.newPage();
  page.setDefaultTimeout(6000);
  await page.goto(origin + '/admin/contenido');
  await page.getByLabel('Tu clave personal').fill(key);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.getByRole('link', { name: 'Constructor de páginas' }).click();
  await page.getByLabel('Plantilla o página de referencia').selectOption('template:landing-blank');
  await page.getByRole('button', { name: 'Empezar borrador' }).click();
  await page.locator('[name="title"]').fill('Landing del constructor');
  await page.getByLabel('Introducción', { exact: true }).fill('Una página compuesta.');
  await page.getByLabel('Distribución').selectOption('two-columns');
  await page.getByLabel('Tipo de componente').selectOption('card');
  await page.getByRole('button', { name: 'Agregar componente' }).click();
  await page.getByLabel('Título de tarjeta').fill('Una tarjeta');
  await page.getByLabel('Texto de tarjeta').fill('Contenido original.');
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await page.waitForURL('**/admin/contenido?editar=*');
  await page.reload();
  assert.equal(await page.getByLabel('Título de tarjeta').inputValue(), 'Una tarjeta');
  await page.getByRole('button', { name: 'Vista previa', exact: true }).click();
  const preview = page.frameLocator('iframe[title="Vista previa del borrador"]');
  await preview.getByRole('heading', { name: 'Una tarjeta', exact: true }).waitFor();
  assert.equal(await preview.locator('.cms-composition-two-columns').count(), 1);
});

test('mobile editor: create, preview, publish, and revoke a client link', { timeout: 60_000 }, async t => {
  t.mock.method(globalThis, 'fetch', async input => {
    assert.equal(String(input), reservasTestOrigin + '/api/v1/public/eventos/' + reservasToken);
    return reservasResponse();
  });
  const { chromium } = await import(process.env.CMS_TEST_PLAYWRIGHT
    ? pathToFileURL(process.env.CMS_TEST_PLAYWRIGHT).href : 'playwright');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CMS_TEST_CHROMIUM || undefined });
  t.after(() => browser.close());
  const handler = await serve();
  const editorContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await editorContext.route(origin + '/**', handler);
  const page = await editorContext.newPage();
  page.setDefaultTimeout(6000);
  page.on('dialog', d => void d.accept());
  await page.goto(origin + '/admin/contenido');
  await page.getByLabel('Tu clave personal').fill(key);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.getByRole('link', { name: 'Nuevo evento' }).click();
  assert.equal(new URL(page.url()).searchParams.get('nuevo'), 'evento');
  await page.locator('[name="title"]').fill('Trekking ficticio');
  await page.getByLabel('Destino del botón').fill('http://example.test');
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  const location = page.getByLabel('Lugar', { exact: true });
  const signup = page.getByLabel('Destino del botón');
  await page.getByText('Indicá dónde se realiza el evento.', { exact: true }).waitFor();
  assert.equal(await location.getAttribute('aria-invalid'), 'true');
  assert.equal(await signup.getAttribute('aria-invalid'), 'true');
  assert.equal(await signup.inputValue(), 'http://example.test');
  await location.fill('Los Gigantes');
  assert.equal(await location.getAttribute('aria-invalid'), null);
  assert.equal(await signup.getAttribute('aria-invalid'), 'true');
  assert.equal(await page.evaluate(async () => {
    const result = await fetch('/api/v1/cms/list', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    return (await result.json()).entries.length;
  }), 0);
  await page.getByLabel('Introducción').fill('Una jornada en la sierra.');
  await page.getByLabel('Imagen de portada', { exact: true }).fill('/uploads/refu.webp');
  await page.getByLabel('Descripción de portada').fill('El refugio');
  await page.getByLabel('Fecha de inicio').fill('2099-03-01');
  await page.getByLabel('Lugar').fill('Los Gigantes');
  await page.getByLabel('Texto del botón').fill('Consultar');
  await page.getByLabel('Destino del botón').fill('https://wa.me/54912345');
  await page.getByLabel('Tipo de sección').selectOption('faq');
  await page.getByRole('button', { name: 'Agregar sección' }).click();
  await page.getByLabel('Título de sección', { exact: true }).fill('Antes de salir');
  await page.getByRole('button', { name: 'Agregar pregunta' }).click();
  await page.getByLabel('Pregunta', { exact: true }).fill('¿Qué llevo?');
  await page.getByLabel('Respuesta', { exact: true }).fill('Agua y abrigo.');
  await page.getByLabel('Ícono de la pregunta').selectOption('backpack');
  await page.getByLabel('Tipo de sección').selectOption('pricing');
  await page.getByRole('button', { name: 'Agregar sección' }).click();
  await page.getByLabel('Título de sección', { exact: true }).last().fill('Precios');
  const pricing = page.getByRole('group', { name: 'Contenido de Precios' });
  await pricing.getByRole('button', { name: 'Agregar elemento' }).click();
  await pricing.getByLabel('Nombre de la opción').fill('Participación');
  await pricing.getByLabel('Precio (ej.').fill('465000');
  await pricing.getByLabel('Destacar esta opción').check();
  await pricing.getByLabel('Etiqueta de la opción').fill('Valor sugerido');
  await pricing.getByLabel('Fondo de la tarjeta').selectOption('clay');
  await pricing.getByLabel('Color de acento').selectOption('terracotta');
  await pricing.getByLabel('Color del botón').selectOption('forest');
  await pricing.getByRole('button', { name: 'Agregar punto a la lista' }).click();
  await pricing.getByLabel('Texto del punto').fill('Comidas incluidas');
  await page.getByLabel('Origen de los precios').selectOption('reservas');
  assert.equal(await pricing.isVisible(), false);
  await page.getByLabel('Enlace de inscripción').fill(reservasBooking);
  await page.getByRole('button', { name: 'Comprobar enlace' }).click();
  const checkout = page.getByRole('link', { name: 'Abrir en Reservas' });
  assert.equal(await checkout.getAttribute('href'), reservasOffer.opciones_precio[1].checkout_url);
  assert.equal(await checkout.getAttribute('target'), '_blank');
  assert.ok(await page.getByText(/Participación agotada.*Agotado/).isVisible());
  await page.getByLabel('Origen de los precios').selectOption('manual');
  assert.equal(await pricing.getByLabel('Texto del punto').inputValue(), 'Comidas incluidas');
  await page.getByLabel('Tipo de sección').selectOption('team');
  await page.getByRole('button', { name: 'Agregar sección' }).click();
  await page.getByLabel('Título de sección', { exact: true }).last().fill('Facilitación');
  await page.getByLabel('Distribución de las tarjetas del equipo').selectOption('centered-two-thirds');
  const team = page.getByRole('group', { name: 'Contenido de Equipo', exact: true });
  await team.getByRole('button', { name: 'Agregar elemento' }).click();
  await team.getByLabel('Nombre', { exact: true }).fill('Facilitadora de prueba');
  await team.getByLabel('Fondo de la tarjeta del equipo').selectOption('white');
  await team.getByRole('button', { name: 'Agregar elemento' }).click();
  await team.getByLabel('Nombre', { exact: true }).last().fill('Segundo facilitador');
  await team.getByLabel('Fondo de la tarjeta del equipo').last().selectOption('sage');
  await page.getByLabel('Tipo de sección').selectOption('gallery');
  await page.getByRole('button', { name: 'Agregar sección' }).click();
  await page.getByLabel('Título de sección', { exact: true }).last().fill('El lugar');
  await page.getByRole('button', { name: 'Agregar imagen' }).click();
  const gallery = page.getByRole('group', { name: 'Contenido de Galería' });
  await gallery.getByLabel('Imagen (URL').fill('/uploads/refu.webp');
  await gallery.getByLabel('Descripción de la imagen').fill('Entrada del refugio');
  await page.getByRole('button', { name: 'Vista previa' }).click();
  await page.frameLocator('iframe').getByRole('heading', { name: 'Trekking ficticio' }).waitFor().catch(async error => {
    throw new Error('Vista previa: ' + await page.locator('#cms-feedback').textContent(), { cause: error });
  });
  const previewUrl = page.url();
  const previewParams = new URL(previewUrl).searchParams;
  assert.ok(previewParams.get('editar'));
  assert.equal(previewParams.get('vista'), 'previa');
  const draftVersion = () => page.evaluate(async id => {
    const response = await fetch('/api/v1/cms/open', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
    });
    return (await response.json()).version;
  }, previewParams.get('editar'));
  const savedVersion = await draftVersion();
  await page.reload();
  await page.frameLocator('iframe').getByRole('heading', { name: 'Trekking ficticio' }).waitFor();
  assert.equal(await draftVersion(), savedVersion, 'opening a preview URL does not save');
  assert.equal(await page.getByLabel('Distribución de las tarjetas del equipo').inputValue(), 'centered-two-thirds');
  const teamBackgrounds = page.getByLabel('Fondo de la tarjeta del equipo');
  assert.equal(await teamBackgrounds.first().inputValue(), 'white');
  assert.equal(await teamBackgrounds.last().inputValue(), 'sage');
  assert.equal(await page.getByLabel('Ícono de la pregunta').inputValue(), 'backpack');
  assert.equal(await pricing.getByLabel('Fondo de la tarjeta').inputValue(), 'clay');
  assert.equal(await page.getByLabel('Color de acento').inputValue(), 'terracotta');
  assert.equal(await page.getByLabel('Color del botón').inputValue(), 'forest');
  assert.equal(await page.getByLabel('Texto del punto').inputValue(), 'Comidas incluidas');
  const shareControls = page.getByRole('group', { name: 'Enlace temporal' });
  const duration = shareControls.getByLabel('Duración');
  const unit = shareControls.getByLabel('Unidad');
  assert.equal(await duration.inputValue(), '24');
  assert.equal(await unit.inputValue(), '3600');
  await duration.fill('0');
  await shareControls.getByRole('button', { name: 'Copiar enlace temporal' }).click();
  assert.equal(await duration.evaluate(input => input.validity.rangeUnderflow), true);
  await duration.fill('2');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
  const requested = Date.now();
  await page.getByRole('button', { name: 'Copiar enlace temporal' }).click();
  const shareUrl = new URL(await page.getByRole('textbox', { name: 'Enlace temporal para copiar' }).inputValue());
  assert.equal(shareUrl.pathname, '/vista-previa');
  assert.equal(shareUrl.search, '');
  assert.ok(shareUrl.hash);
  const expiry = Number(shareUrl.hash.split('.')[2]) * 1000;
  assert.ok(expiry >= Math.floor(requested / 1000) * 1000 + 7_200_000);
  assert.ok(expiry <= Date.now() + 7_200_000);
  assert.equal(Date.parse(await shareControls.locator('time').getAttribute('datetime')), expiry);
  const recipientContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const redemptionHeaders = [];
  await recipientContext.route(origin + '/**', async route => {
    if (new URL(route.request().url()).pathname === '/vista-previa') {
      assert.equal(new URL(route.request().url()).hash, '');
      if (route.request().method() === 'POST') redemptionHeaders.push(await route.request().allHeaders());
    }
    await handler(route);
  });
  const recipient = await recipientContext.newPage();
  await recipient.goto(shareUrl.href);
  const view = recipient.frameLocator('iframe[title="Vista previa privada del borrador"]');
  await view.getByRole('heading', { name: 'Trekking ficticio' }).waitFor();
  await view.getByRole('img', { name: 'El refugio' }).evaluate(img => img.decode());
  assert.equal(redemptionHeaders.length, 1);
  assert.equal(redemptionHeaders[0].cookie, undefined);
  assert.equal(await draftVersion(), savedVersion, 'sharing and opening the preview do not save');
  await unit.selectOption('60');
  await duration.fill('30');
  assert.equal(await shareControls.getByRole('textbox', { name: 'Enlace temporal para copiar' }).count(), 0);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true,
    value: { async writeText(value) { window.copiedPreviewUrl = value; } },
  }));
  const requestedMinutes = Date.now();
  await shareControls.getByRole('button', { name: 'Copiar enlace temporal' }).click();
  await shareControls.locator('time').waitFor();
  assert.match(await shareControls.getByRole('status').textContent(), /Enlace copiado/);
  const copiedUrl = new URL(await page.evaluate(() => window.copiedPreviewUrl));
  assert.equal(copiedUrl.origin + copiedUrl.pathname, origin + '/vista-previa');
  const copiedExpiry = Number(copiedUrl.hash.split('.')[2]) * 1000;
  assert.ok(copiedExpiry >= Math.floor(requestedMinutes / 1000) * 1000 + 1_800_000);
  assert.ok(copiedExpiry <= Date.now() + 1_800_000);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
  const foreignRequests = [];
  recipient.on('request', request => {
    if (new URL(request.url()).origin !== origin) foreignRequests.push(request.url());
  });
  await recipientContext.route('https://outside.test/**', route => route.abort());
  const externalCover = 'https://outside.test/cover.webp';
  await page.getByLabel('Imagen de portada', { exact: true }).fill(externalCover);
  await page.getByRole('button', { name: 'Vista previa' }).click();
  await page.frameLocator('iframe').locator('img[src="' + externalCover + '"]').waitFor({ state: 'attached' });
  await page.getByRole('button', { name: 'Copiar enlace temporal' }).click();
  const externalCoverPreview = await page.getByRole('textbox', { name: 'Enlace temporal para copiar' }).inputValue();
  await recipient.goto(externalCoverPreview);
  await view.getByRole('heading', { name: 'Trekking ficticio' }).waitFor();
  assert.equal(await view.locator('img[src="' + externalCover + '"]').count(), 0);
  assert.deepEqual(foreignRequests, [], 'shared preview made no third-party requests');
  await recipientContext.close();
  await page.getByLabel('Lugar', { exact: true }).fill('Ubicación sin guardar');
  await page.getByRole('link', { name: 'Ver historial' }).click();
  await page.getByRole('heading', { name: 'Historial' }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('vista'), 'historial');
  assert.equal(await page.getByLabel('Lugar', { exact: true }).inputValue(), 'Ubicación sin guardar');
  await page.goBack();
  await page.frameLocator('iframe').getByRole('heading', { name: 'Trekking ficticio' }).waitFor();
  assert.equal(page.url(), previewUrl);
  await page.goForward();
  await page.getByRole('heading', { name: 'Historial' }).waitFor();
  await page.getByRole('link', { name: 'Cerrar historial' }).click();
  assert.equal(new URL(page.url()).searchParams.get('vista'), null);
  await page.getByLabel('Lugar', { exact: true }).fill('Los Gigantes');
  await page.getByLabel('Imagen de portada', { exact: true }).fill('/uploads/refu.webp');
  assert.equal(await page.evaluate(async () => (await fetch('/eventos/trekking-ficticio')).status), 404);
  await page.getByLabel('Identificador de la página').fill('trekking-ficticio-renombrado');
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await page.getByText('Página publicada.').waitFor();
  assert.equal(await page.evaluate(async () => (await fetch('/eventos/trekking-ficticio-renombrado')).status), 200);
  assert.equal(await page.getByLabel('Identificador de la página').evaluate(el => el.readOnly), true);
  await page.getByRole('link', { name: 'Duplicar como borrador' }).click();
  await page.getByText('Copia nueva.', { exact: false }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('duplicar'), previewParams.get('editar'));
  assert.equal(await page.getByLabel('Identificador de la página').inputValue(), 'trekking-ficticio-renombrado-copia');
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await page.getByText('Borrador guardado.').waitFor();
  await page.getByRole('link', { name: 'Volver a la lista' }).click();
  await page.locator('li').filter({ hasText: 'Trekking ficticio' }).filter({ hasText: 'Publicado' })
    .getByRole('link', { name: 'Editar' }).click();
  await page.getByRole('link', { name: 'Duplicar como borrador' }).click();
  await page.getByText('Copia nueva.', { exact: false }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('duplicar'), previewParams.get('editar'));
  assert.equal(await page.getByLabel('Identificador de la página').inputValue(), 'trekking-ficticio-renombrado-copia-2');
  const eventId = previewParams.get('editar');
  const optionColors = { general: { background: 'sage', accent: 'forest' } };
  await page.evaluate(async ({ id, bookingUrl, optionColors }) => {
    const api = async (action, input) => {
      const response = await fetch('/api/v1/cms/' + action, { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      if (!response.ok) throw new Error('CMS ' + action + ': ' + response.status);
      return response.json();
    };
    const { draft, version } = await api('open', { id });
    draft.sections = draft.sections.map(section => {
      if (section.type !== 'pricing') return section;
      const { items, ...linked } = section;
      return { ...linked, source: 'reservas', bookingUrl, optionColors };
    });
    await api('save', { id, version, draft });
  }, { id: eventId, bookingUrl: reservasBooking, optionColors });
  await page.goto(origin + '/admin/contenido?editar=' + eventId);
  assert.equal(await page.getByLabel('Enlace de inscripción').inputValue(), reservasBooking);
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await page.getByText('Borrador guardado.').waitFor();
  const savedColors = await page.evaluate(async id => {
    const response = await fetch('/api/v1/cms/open', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    return (await response.json()).draft.sections.find(section => section.type === 'pricing').optionColors;
  }, eventId);
  assert.deepEqual(savedColors, optionColors);
  await page.getByRole('link', { name: 'Volver a la lista' }).click();
  await page.getByRole('link', { name: 'Nuevo presupuesto', exact: true }).click();
  await page.locator('[name="title"]').fill('Retiro de prueba');
  await page.getByLabel('Introducción').fill('Un retiro en la sierra.');
  await page.getByLabel('Cliente o grupo').fill('Cliente de prueba');
  await page.getByLabel('Válida hasta').fill('2099-03-01');
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await page.getByText('Agregá al menos un ítem al presupuesto.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Agregar ítem' }).click();
  await page.getByLabel('Concepto').fill('Estadía');
  await page.getByLabel('Cantidad', { exact: true }).fill('0');
  await page.getByLabel('Precio unitario').fill('65.000,50');
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await page.getByText('Ingresá una cantidad entera entre 1 y 10.000.').waitFor();
  assert.equal(await page.getByLabel('Precio unitario').getAttribute('aria-invalid'), 'true');
  await page.getByLabel('Cantidad', { exact: true }).fill('2');
  await page.getByLabel('Precio unitario').fill('65000,50');
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await page.getByText('Página publicada.').waitFor();
  const link = page.getByRole('link', { name: 'Abrir enlace' });
  const old = await link.getAttribute('href');
  const clientContext = await browser.newContext();
  await clientContext.route(origin + '/**', handler);
  const client = await clientContext.newPage();
  await client.goto(old);
  await client.locator('tfoot').getByText('ARS 130.001,00').waitFor();
  await page.getByRole('button', { name: 'Renovar enlace' }).click();
  await page.getByText('Enlace renovado.', { exact: false }).waitFor();
  const current = await link.getAttribute('href');
  assert.notEqual(current, old);
  await client.reload();
  await client.getByText('La propuesta no está disponible', { exact: false }).waitFor();
  await client.goto(current);
  await client.getByRole('heading', { name: 'Retiro de prueba' }).waitFor();
});

test('proposal access controls switch a published clean link between password and public', { timeout: 20_000 }, async t => {
  const { chromium } = await import(process.env.CMS_TEST_PLAYWRIGHT
    ? pathToFileURL(process.env.CMS_TEST_PLAYWRIGHT).href : 'playwright');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CMS_TEST_CHROMIUM || undefined });
  t.after(() => browser.close());
  const handler = await serve();
  const editorContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await editorContext.route(origin + '/**', handler);
  const page = await editorContext.newPage();
  page.on('dialog', d => void d.accept());
  await page.goto(origin + '/admin/contenido');
  await page.getByLabel('Tu clave personal').fill(key);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.getByRole('link', { name: 'Nuevo presupuesto', exact: true }).waitFor();
  const id = await page.evaluate(async () => {
    const res = await fetch('/api/v1/cms/create', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'proposal', slug: 'retiro-de-prueba', publish: true, draft: {
        title: 'Retiro de prueba', intro: 'Un retiro en la sierra.', client: 'Cliente de prueba',
        validThrough: '2099-03-01', currency: 'ARS', lines: [{ label: 'Estadía', quantity: 1, amountMinor: 100000 }],
      } }),
    });
    return (await res.json()).id;
  });
  assert.ok(id);
  await page.goto(origin + '/admin/contenido?editar=' + id);
  const link = page.getByRole('link', { name: 'Abrir enlace' });
  const clientContext = await browser.newContext();
  await clientContext.route(origin + '/**', handler);
  const client = await clientContext.newPage();
  const access = page.getByLabel('Quién puede abrirlo');
  await access.selectOption('password');
  await page.getByLabel('Usuario', { exact: true }).fill('colegio');
  await page.getByLabel('Contraseña nueva').fill('fixture-long-password');
  await page.getByRole('button', { name: 'Guardar acceso' }).click();
  await page.getByText('Acceso actualizado.').waitFor();
  assert.equal(await link.getAttribute('href'), origin + '/presupuestos/retiro-de-prueba');
  await client.goto(origin + '/presupuestos/retiro-de-prueba');
  assert.equal(await client.getByRole('heading', { name: 'Retiro de prueba' }).count(), 0);
  await client.getByLabel('Usuario', { exact: true }).fill('colegio');
  await client.getByLabel('Contraseña', { exact: true }).fill('incorrecta');
  await client.getByRole('button', { name: 'Abrir presupuesto' }).click();
  await client.getByText('El usuario o la contraseña no son válidos', { exact: false }).waitFor();
  await client.getByLabel('Contraseña', { exact: true }).fill('fixture-long-password');
  await client.getByRole('button', { name: 'Abrir presupuesto' }).click();
  await client.getByRole('heading', { name: 'Retiro de prueba' }).waitFor();
  await access.selectOption('public');
  await page.getByRole('button', { name: 'Guardar acceso' }).click();
  await page.getByText('Acceso actualizado.').waitFor();
  await client.reload();
  await client.getByRole('heading', { name: 'Retiro de prueba' }).waitFor();
});

test('mobile composed proposal previews, publishes and navigates without overwriting the token', { timeout: 60_000 }, async t => {
  const { chromium } = await import(process.env.CMS_TEST_PLAYWRIGHT
    ? pathToFileURL(process.env.CMS_TEST_PLAYWRIGHT).href : 'playwright');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CMS_TEST_CHROMIUM || undefined });
  t.after(() => browser.close());
  const handler = await serve();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route(origin + '/**', handler);
  page.setDefaultTimeout(6000);
  page.on('dialog', d => void d.accept());
  const newProposalUrl = origin + '/admin/contenido?nuevo=presupuesto-compuesto';
  await page.goto(newProposalUrl);
  await page.getByLabel('Tu clave personal').fill(key);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  assert.equal(page.url(), newProposalUrl);
  assert.equal(await page.getByLabel('Plantilla de presupuesto').inputValue(), 'retreat-default');
  assert.equal(await page.getByLabel('Título de sección', { exact: true }).count(), 8);
  const firstServiceIcon = page.getByLabel('Ícono de tarjeta').first();
  assert.equal(await firstServiceIcon.inputValue(), '');
  await firstServiceIcon.selectOption('pen');
  await page.getByRole('button', { name: 'Agregar secciones de la plantilla' }).click();
  assert.equal(await page.getByLabel('Título de sección', { exact: true }).count(), 8);
  await page.locator('[name="title"]').fill('Encuentro ficticio');
  await page.getByLabel('Introducción').fill('Detalle para la prueba.');
  await page.getByLabel('Cliente o grupo').fill('Cliente ficticio');
  await page.getByLabel('Vencimiento del enlace privado').fill('2099-05-30');
  await page.getByLabel('Nombre de la opción').fill('Paquete de prueba');
  await page.getByLabel('Modalidad de precio').selectOption('per_person');
  await page.getByLabel('Importe cotizado').fill('40000');
  await page.getByLabel('Seña a cuenta').fill('10000');
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await page.getByText('Indicá cuántas personas incluye el importe calculado.').waitFor();
  await page.getByLabel('Cantidad cotizada').fill('4');
  await page.getByRole('button', { name: 'Vista previa' }).click();
  const preview = page.frameLocator('iframe');
  await preview.getByText(/160\.000/).first().waitFor();
  await preview.getByRole('heading', { name: 'Alimentación incluida' }).waitFor();
  await preview.locator('.retreat-slot-produccion .quote-card').first().locator('.lucide-pen-line').waitFor();
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await page.getByText('Página publicada.').waitFor();
  const url = await page.getByRole('link', { name: 'Abrir enlace' }).getAttribute('href');
  const client = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await client.route(origin + '/**', handler);
  await client.goto(url);
  await client.getByRole('heading', { name: /Cliente ficticio, esta experiencia/ }).waitFor();
  const format = client.locator('.retreat-format-grid');
  assert.equal(await format.evaluate(node => getComputedStyle(node).display), 'grid');
  assert.equal(await format.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length), 1);
  const serviceCard = client.locator('.retreat-slot-produccion .quote-card').first();
  await serviceCard.locator('.lucide-pen-line').waitFor();
  assert.equal(client.url(), url);
  assert.ok(await client.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await client.setViewportSize({ width: 1280, height: 900 });
  assert.equal(await format.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length), 2);
  const meals = client.locator('.retreat-meals');
  assert.equal(await meals.locator('ul').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length), 2);
  assert.ok(await client.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
});
