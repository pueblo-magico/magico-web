import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import path from 'node:path';
import test from 'node:test';
import { normalize } from '../cms/content.ts';
import { draftPreviewPolicy, draftPreviewShell } from '../cms/html.ts';
import { eventModel } from './fixtures/cms-colibri-layout.mjs';
import { reservasBooking, reservasOffer, reservasResponse, reservasTestOrigin, reservasToken } from './fixtures/cms-reservas-offer.mjs';

test('normalizes all fixed event sections, preserves order and keeps older events readable', () => {
  const model = normalize('event', eventModel, true);
  assert.deepEqual(model.sections.map(s => s.type), ['text', 'list', 'pricing', 'team', 'testimonials', 'faq', 'gallery', 'cta']);
  const pricing = model.sections[2].items[0];
  assert.equal(pricing.amountMinor, 123400);
  assert.deepEqual(pricing.colors, { background: 'clay', accent: 'terracotta', button: 'forest' });
  assert.deepEqual(pricing.features, ['Comidas incluidas', 'Tres jornadas']);
  assert.equal(pricing.badge, 'Valor sugerido');
  assert.equal(model.sections[3].layout, 'centered-third');
  assert.equal(model.sections[3].items[0].background, 'white');
  assert.equal(model.sections[5].items[0].icon, 'backpack');
  assert.equal(model.sections[2].items[1].colors, undefined);
  assert.equal(model.sections[6].items[0].alt, 'Vista aérea de Pueblo Mágico');
  assert.equal(model.hero.actions[0].href, '#programa');
  const legacy = normalize('event', { ...eventModel, hero: undefined, ctaLabel: 'Consultar', ctaUrl: 'https://wa.me/54912345', sections: [{ title: 'Descanso', text: 'Traé abrigo.' }] }, true);
  assert.deepEqual(legacy.sections, [{ title: 'Descanso', text: 'Traé abrigo.', image: '', alt: '' }]);
});

test('reports the exact field for duplicate anchors, invalid URLs, missing photo descriptions and broken actions', () => {
  const model = structuredClone(eventModel);
  model.hero.actions[0].href = '#cualquier-cosa';
  model.sections[1].id = 'programa';
  model.sections[6].items[0].alt = '';
  model.sections[6].items[1].src = '/uploads/%2e%2e/x.jpg';
  model.sections[7].actions[0].href = 'javascript:alert(1)';
  model.sections[2].items[0].colors.background = '#FFFFFF';
  model.sections[2].items[0].colors.button = 'blue';
  model.sections[2].items[0].badge = 'a'.repeat(49);
  model.sections[2].items[0].features[0] = 'a'.repeat(181);
  model.sections[3].layout = 'custom-grid';
  model.sections[3].items[0].background = '#fff';
  model.sections[5].items[0].icon = 'unknown-icon';
  assert.throws(() => normalize('event', model, true), e => {
    const fields = e.fields;
    for (const f of ['hero.actions.0.href', 'sections.0.id', 'sections.1.id', 'sections.6.items.0.alt',
      'sections.6.items.1.src', 'sections.7.actions.0.href', 'sections.2.items.0.colors.background',
      'sections.2.items.0.colors.button', 'sections.2.items.0.badge', 'sections.2.items.0.features.0',
      'sections.3.layout', 'sections.3.items.0.background', 'sections.5.items.0.icon']) {
      assert.ok(fields[f], f);
    }
    return true;
  });
});

test('real Pages event HTML and browser behavior on desktop and mobile', { skip: !process.env.CMS_EVENT_BUILT }, async (t) => {
  const { eventDocument } = await import('../.event-ssr-test/event-document.js');
  const template = await readFile(new URL('../dist/cms-event.html', import.meta.url), 'utf8');
  // Serve real loopback requests from the sandboxed preview's separate browser process.
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const assets = { fetch: async url => {
    assert.equal(url.pathname, '/cms-event');
    return new Response(template);
  } };
  const event = normalize('event', eventModel, true);
  const env = { ASSETS: assets, CMS_PUBLIC_ORIGIN: origin };
  const linkedEvent = structuredClone(event);
  const { items: _items, ...pricing } = linkedEvent.sections[2];
  const premiumCode = reservasOffer.opciones_precio[1].codigo;
  linkedEvent.sections[2] = { ...pricing, source: 'reservas', bookingUrl: reservasBooking,
    optionColors: { general: { background: 'sage' }, [premiumCode]: { background: 'clay', accent: 'terracotta' } } };
  const linkedEnv = { ...env, RESERVAS_PUBLIC_ORIGIN: reservasTestOrigin };
  const threePrices = structuredClone(reservasOffer);
  threePrices.opciones_precio[1].planes_pago_por_cupo = [
    { codigo: 'contado', nombre: 'Pago total', total_centavos: 30000000, monto_a_pagar_centavos: 30000000,
      saldo_despues_del_pago_centavos: 0, montos_centavos: [30000000], recargo_bps: 0 },
    { codigo: 'sena', nombre: 'Seña y saldo', total_centavos: 30000000, monto_a_pagar_centavos: 10000000,
      saldo_despues_del_pago_centavos: 20000000, montos_centavos: [10000000, 20000000] },
    { codigo: 'cuotas', nombre: '3 Cuotas', total_centavos: 33000000, monto_a_pagar_centavos: 10000000,
      saldo_despues_del_pago_centavos: 23000000, montos_centavos: [10000000, 11500000, 11500000], recargo_bps: 1000 },
    { codigo: 'invalido', nombre: 'Plan inválido', total_centavos: 30000000, monto_a_pagar_centavos: 1,
      saldo_despues_del_pago_centavos: 1, montos_centavos: [1, 1] },
  ];
  const thirdCode = 'op_' + '92'.repeat(16);
  threePrices.opciones_precio.push({
    codigo: thirdCode, nombre: 'Entrada completa', precio_centavos: 40000000, descripcion: [],
    sugerida: false, cupos_disponibles: 0, checkout_url: reservasBooking + '?opcion=' + thirdCode,
  });
  let upstream = () => reservasResponse(threePrices);
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async input => {
    reads++;
    assert.equal(String(input), reservasTestOrigin + '/api/v1/public/eventos/' + reservasToken);
    return upstream();
  });
  const linked = await eventDocument(linkedEvent, linkedEnv, origin + '/eventos/reservas');
  const linkedHtml = await linked.text();
  const linkedEditor = await eventDocument(linkedEvent, linkedEnv, origin + '/api/v1/cms/preview', true);
  const linkedEditorHtml = await linkedEditor.text();
  const linkedShared = await eventDocument(linkedEvent, linkedEnv, origin + '/vista-previa', 'shared');
  const linkedSharedHtml = (await linkedShared.text()).replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' + draftPreviewPolicy + '">');
  assert.equal(reads, 3);
  for (const markup of [linkedHtml, linkedEditorHtml, linkedSharedHtml]) {
    assert.match(markup, /<ol class="event-price-features"><li>Elegí tu opción<\/li><\/ol>/);
    assert.match(markup, /&lt;b&gt;texto literal&lt;\/b&gt;/);
    assert.match(markup, /Agotado/);
    assert.doesNotMatch(markup, /href="[^"]*\?opcion=general"/);
    assert.match(markup, /Recomendada/);
  }
  assert.equal(linkedEditor.headers.get('X-CMS-Preview-Booking-Links'), '1');
  assert.equal(linkedShared.headers.get('X-CMS-Preview-Booking-Links'), '1');
  assert.doesNotMatch(linkedSharedHtml, /<script\b/);
  assert.doesNotMatch(linkedHtml, /aria-label="Planes de pago por persona"/);
  const withPlans = structuredClone(linkedEvent);
  withPlans.sections[2].showPaymentPlans = true;
  const normalizedWithPlans = normalize('event', withPlans, true);
  assert.equal(normalizedWithPlans.sections[2].showPaymentPlans, true);
  for (const mode of [false, 'shared']) {
    const html = await (await eventDocument(normalizedWithPlans, linkedEnv, origin + '/eventos/reservas', mode)).text();
    assert.match(html, /Seña y saldo.*Primer pago.*100\.000.*Saldo.*200\.000/s);
    assert.match(html, /3 Cuotas.*330\.000.*Pagos restantes:.*115\.000.*115\.000/s);
    assert.doesNotMatch(html, /Plan inválido/);
  }
  withPlans.sections[2].paymentPlansLayout = 'below';
  const grouped = normalize('event', withPlans, true);
  assert.equal(grouped.sections[2].paymentPlansLayout, 'below');
  const groupedHtml = await (await eventDocument(grouped, linkedEnv, origin + '/vista-previa', 'shared')).text();
  assert.equal((groupedHtml.match(/aria-label="Planes de pago"/g) || []).length, 1);
  assert.doesNotMatch(groupedHtml, /aria-label="Planes de pago por persona"/);
  assert.match(groupedHtml, /<\/article><\/div><section class="event-card event-payment-summary".*<h4>3 Cuotas<\/h4>.*Opción con alojamiento.*330\.000/s);
  withPlans.sections[2].paymentPlansLayout = 'summary';
  const summary = normalize('event', withPlans, true);
  assert.equal(summary.sections[2].paymentPlansLayout, 'summary');
  const summaryHtml = (await (await eventDocument(summary, linkedEnv, origin + '/vista-previa', 'shared')).text()).replaceAll('<!-- -->', '');
  assert.match(summaryHtml, /<h3>Formas de pago<\/h3>.*<h4>Pago total<\/h4>.*precio publicado en un solo pago/s);
  assert.match(summaryHtml, /<h4>Seña y saldo<\/h4>.*100\.000 por persona.*completá el saldo/s);
  assert.match(summaryHtml, /<h4>3 Cuotas<\/h4>.*Recargo: <strong>10.*%<\/strong>/s);
  assert.doesNotMatch(summaryHtml, /event-payment-plans|115\.000|230\.000/);
  const recommendedCard = markup => markup.match(/<article[^>]+event-highlight[^>]*>.*?<\/article>/s)?.[0] || '';
  const withRecommendation = structuredClone(threePrices);
  withRecommendation.opciones_precio[1].sugerida = false;
  upstream = () => reservasResponse(withRecommendation);
  withRecommendation.opciones_precio[1].etiqueta_destacada = 'No mostrar';
  const noRecommendation = await (await eventDocument(linkedEvent, linkedEnv, origin + '/eventos/reservas')).text();
  assert.equal(recommendedCard(noRecommendation), '');
  assert.doesNotMatch(noRecommendation, /class="event-tag event-price-badge">No mostrar/);
  assert.match(noRecommendation, /--event-price-background:#FAF3ED/);
  withRecommendation.opciones_precio[0].sugerida = true;
  withRecommendation.opciones_precio[0].etiqueta_destacada = 'Valor <sugerido>';
  const upstreamCard = recommendedCard(await (await eventDocument(linkedEvent, linkedEnv, origin + '/eventos/reservas')).text());
  assert.match(upstreamCard, /Valor &lt;sugerido&gt;.*Participación agotada/s);
  assert.match(upstreamCard, /--event-price-background:#DCEADF/);
  upstream = () => {
    const next = structuredClone(reservasOffer);
    next.opciones_precio[1].precio_centavos = 35000000;
    return reservasResponse(next);
  };
  assert.match(await (await eventDocument(linkedEvent, linkedEnv, origin + '/eventos/reservas')).text(), /350\.000/);
  for (const unavailable of [() => new Response(null, { status: 404 }), () => { throw new Error('timeout'); }]) {
    upstream = unavailable;
    const fallback = await eventDocument(linkedEvent, linkedEnv, origin + '/eventos/reservas');
    assert.equal(fallback.status, 200);
    const fallbackHtml = await fallback.text();
    assert.match(fallbackHtml, /<h1[^>]*>Colibrí/);
    assert.match(fallbackHtml, /Inscripción no disponible/);
    assert.doesNotMatch(fallbackHtml, /href="[^"]*\?opcion=/);
  }
  const wideTeam = structuredClone(event);
  wideTeam.sections.find(section => section.type === 'team').layout = 'centered-two-thirds';
  const wideResponse = await eventDocument(wideTeam, env, origin + '/eventos/equipo-ancho');
  const wideHtml = await wideResponse.text();
  const response = await eventDocument(event, env, origin + '/eventos/composicion');
  const html = await response.text();
  assert.match(html, /<h1[^>]*>Colibrí/);
  assert.ok(html.includes('rel="canonical" href="' + origin + '/eventos/composicion"'));
  assert.match(html, /<strong>caminar juntos<\/strong>/);
  assert.match(html, /Valor sugerido/);
  assert.match(html, /<li>Comidas incluidas<\/li>/);
  assert.match(html, /--event-price-background:#FAF3ED/);
  assert.match(html, /--event-price-accent:#8A351E/);
  assert.match(html, /--event-price-button:#005333/);
  assert.doesNotMatch(html, /<img src=x/);
  const preview = await eventDocument(event, env, origin + '/api/v1/cms/preview', true);
  assert.match(await preview.text(), /noindex,nofollow/);
  const sharedEvent = structuredClone(event);
  sharedEvent.image = 'https://images.unsplash.com/photo-1548678756-aa5ed92c4796?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D';
  sharedEvent.sections[0].image.src = 'https://images.unsplash.com/photo-1543269865-cbf427effbad?auto=format&fit=crop&w=1400&q=82';
  sharedEvent.sections[3].items[0].image = {
    src: 'https://images.unsplash.com/photo-1645821522738-551e9d46d1e6?auto=format&fit=crop&crop=center&w=420&h=420&q=82',
    alt: 'Cuaderno de facilitación', caption: '',
  };
  sharedEvent.sections[6].items[0].src = 'https://images.unsplash.com/photo-1528605248644-14dd04022da1?auto=format&fit=crop&w=1400&q=82';
  sharedEvent.sections[6].items[1].src = 'https://unapproved.test/photo.jpg';
  const shared = await eventDocument(sharedEvent, env, origin + '/vista-previa', 'shared');
  const sharedHtml = (await shared.text()).replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' + draftPreviewPolicy + '">');
  assert.match(sharedHtml, /<h1[^>]*>Colibrí/);
  assert.match(sharedHtml, /Valor sugerido/);
  assert.match(sharedHtml, /<li>Comidas incluidas<\/li>/);
  assert.match(sharedHtml, /<details[^>]+><summary[^>]+>/);
  assert.match(sharedHtml, /lucide-backpack/);
  assert.match(sharedHtml, /rel="stylesheet"[^>]*href="\/fonts\/cms-events\/fonts\.css"/);
  assert.doesNotMatch(sharedHtml, /<script\b|rel="modulepreload"|fonts\.googleapis\.com|unsplash\.com|unapproved\.test/);
  assert.match(sharedHtml, /src="\/uploads\/events\/brangio-cordoiuzin\/intercambio-cafe\.jpg"/);
  const shell = draftPreviewShell();
  const shellHtml = await shell.text();
  server.on('request', async (request, reply) => {
    const { pathname } = new URL(request.url, origin);
    if (pathname === '/eventos/equipo-ancho') return reply.writeHead(200, Object.fromEntries(wideResponse.headers)).end(wideHtml);
    if (pathname === '/eventos/composicion') return reply.writeHead(200, Object.fromEntries(response.headers)).end(html);
    if (pathname === '/eventos/reservas') return reply.writeHead(200, Object.fromEntries(linked.headers)).end(linkedHtml);
    if (pathname === '/vista-previa') {
      if (request.method !== 'POST') return reply.writeHead(200, Object.fromEntries(shell.headers)).end(shellHtml);
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      let token;
      try { ({ token } = JSON.parse(Buffer.concat(chunks).toString())); }
      catch { return reply.writeHead(400).end(); }
      return token?.startsWith('1')
        ? reply.writeHead(200, Object.fromEntries(linkedShared.headers)).end(linkedSharedHtml)
        : reply.writeHead(200, { 'Content-Type': 'text/html' }).end(sharedHtml);
    }
    if (!/^\/(assets|uploads|fonts)\//.test(pathname) && !/^\/cms-.*\.(css|js)$/.test(pathname)
      && pathname !== '/website-auth-popup.v1.js') {
      return reply.writeHead(404).end();
    }
    const mime = { '.js': 'application/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg',
      '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }[path.extname(pathname)];
    try {
      const body = await readFile(new URL('../dist' + pathname, import.meta.url));
      if (pathname.startsWith('/fonts/cms-events/')) reply.setHeader('Access-Control-Allow-Origin', '*');
      if (mime) reply.setHeader('Content-Type', mime);
      reply.end(body);
    } catch {
      reply.writeHead(404).end();
    }
  });
  const { chromium } = await import('playwright');
  async function assertPricesFit(container) {
    const prices = container.locator('.event-price-value');
    await prices.last().waitFor();
    assert.deepEqual(await prices.allTextContents(), ['ARS 200.000', 'ARS 300.000', 'ARS 400.000']);
    const measurements = await prices.evaluateAll(async elements => {
      await elements[0].ownerDocument.fonts.ready;
      return elements.map(element => {
        const range = element.ownerDocument.createRange();
        range.selectNodeContents(element);
        const bounds = element.getBoundingClientRect();
        return [...range.getClientRects()].map(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1);
      });
    });
    assert.deepEqual(measurements, [[true], [true], [true]], 'prices stay on one line within their card');
  }
  const browser = await chromium.launch({ ...(process.env.CMS_CHROME ? { executablePath: process.env.CMS_CHROME } : {}) });
  const assertFullHeightHero = async (document, expectedHeight) => {
    const measure = () => document.locator('.event-hero').evaluate(hero => {
      const { top, bottom } = hero.getBoundingClientRect();
      return { top, bottom, viewport: hero.ownerDocument.defaultView.innerHeight };
    });
    const fillsViewport = ({ top, bottom, viewport }) => Math.abs(top) <= 1 && bottom >= viewport - 1;
    let size = await measure();
    for (let attempt = 0; !fillsViewport(size) && attempt < 40; attempt++) {
      await delay(50);
      size = await measure();
    }
    assert.ok(fillsViewport(size), 'hero fills the first viewport: ' + JSON.stringify(size));
    if (expectedHeight !== undefined) assert.equal(size.viewport, expectedHeight);
    return size;
  };
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 890, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      const external = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.context().route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        external.push(url.hostname);
        return route.abort();
      });
      await page.goto(origin + '/eventos/composicion');
      await page.getByRole('heading', { level: 1, name: event.title }).waitFor();
      await page.getByRole('img', { name: event.alt }).waitFor();
      await assertFullHeightHero(page);
      assert.equal(await page.locator('header').count(), 1);
      assert.ok(await page.getByRole('navigation', { name: 'Secciones del evento' }).isVisible());
      assert.equal(await page.locator('footer').count(), 1);
      await page.getByRole('link', { name: 'Ver la propuesta', exact: true }).click();
      assert.equal(new URL(page.url()).hash, '#programa');
      const question = page.getByRole('button', { name: '¿Qué llevo?', exact: true });
      await question.focus();
      await question.press('Enter');
      assert.equal(await question.getAttribute('aria-expanded'), 'true');
      assert.equal(await question.locator('.lucide-backpack[aria-hidden="true"]').count(), 1);
      assert.ok(await page.getByText('Ropa cómoda y abrigo.').isVisible());
      const styled = page.locator('.event-price--styled');
      assert.equal(await styled.evaluate(card => getComputedStyle(card).backgroundColor), 'rgb(250, 243, 237)');
      assert.equal(await styled.locator('.event-price-badge').evaluate(badge => getComputedStyle(badge).backgroundColor), 'rgb(138, 53, 30)');
      assert.equal(await styled.getByRole('link', { name: 'Preguntar' }).evaluate(button => getComputedStyle(button).backgroundColor), 'rgb(0, 83, 51)');
      const measureTeam = columns => page.locator('#equipo .event-member').evaluate((card, columns) => {
        const cardRect = card.getBoundingClientRect();
        const row = card.parentElement;
        const rowRect = row.getBoundingClientRect();
        const centered = Math.abs((cardRect.left + cardRect.right) - (rowRect.left + rowRect.right)) < 2;
        const gap = parseFloat(getComputedStyle(row).columnGap);
        const expectedWidth = columns * (rowRect.width - 2 * gap) / 3 + (columns - 1) * gap;
        return { color: getComputedStyle(card).backgroundColor, centered,
          correctWidth: Math.abs(cardRect.width - expectedWidth) < 1, fits: cardRect.width <= rowRect.width };
      }, columns);
      const team = await measureTeam(1);
      assert.equal(team.color, 'rgb(255, 255, 255)');
      assert.ok(team.centered && team.fits);
      if (viewport.width >= 768) assert.ok(team.correctWidth);
      assert.equal(await page.locator('#lugar img').count(), 2);
      const sizing = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, offenders: [...document.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(el).display !== 'none').slice(0, 12).map(el => [el.tagName, el.id, el.getAttribute('class'), Math.round(el.getBoundingClientRect().right)]) }));
      assert.ok(sizing.scrollWidth <= sizing.width + 1, 'no horizontal document overflow: ' + JSON.stringify(sizing));
      assert.deepEqual(errors, []);
      await page.goto(origin + '/eventos/equipo-ancho');
      await page.locator('#equipo .event-member').waitFor();
      const wider = await measureTeam(2);
      assert.equal(wider.color, 'rgb(255, 255, 255)');
      assert.ok(wider.centered && wider.fits);
      if (viewport.width >= 768) assert.ok(wider.correctWidth);
      await page.goto(origin + '/eventos/reservas');
      await assertPricesFit(page);
      const publicCheckout = page.getByRole('link', { name: 'Reservar mi lugar' });
      assert.equal(await publicCheckout.getAttribute('href'), reservasOffer.opciones_precio[1].checkout_url);
      await page.getByRole('button', { name: '¿Qué llevo?', exact: true }).waitFor();
      assert.equal(await publicCheckout.getAttribute('href'), reservasOffer.opciones_precio[1].checkout_url);
      external.length = 0;
      await page.goto(origin + '/vista-previa#' + '1'.repeat(36) + '.1.2000000000.' + '0'.repeat(64));
      const linkedFrame = page.frameLocator('iframe[sandbox="allow-popups allow-popups-to-escape-sandbox"]');
      await assertPricesFit(linkedFrame);
      const privateCheckout = linkedFrame.getByRole('link', { name: 'Reservar mi lugar' });
      assert.equal(await privateCheckout.getAttribute('href'), reservasOffer.opciones_precio[1].checkout_url);
      assert.equal(await privateCheckout.getAttribute('target'), '_blank');
      assert.deepEqual(external, []);
      const shareUrl = origin + '/vista-previa#' + '0'.repeat(36) + '.1.2000000000.' + '0'.repeat(64);
      await page.goto(shareUrl);
      const frame = page.frameLocator('iframe[sandbox=""]');
      const heading = frame.getByRole('heading', { level: 1, name: event.title });
      await heading.waitFor();
      await assertFullHeightHero(frame);
      const fonts = await heading.evaluate(async el => {
        const fonts = el.ownerDocument.fonts;
        await fonts.ready;
        return [...new Set([...fonts].filter(font => font.status === 'loaded').map(font => font.family.replaceAll('"', '')))].sort();
      });
      assert.deepEqual(fonts, ['Gilda Display', 'Jost']);
      assert.equal(await frame.locator('header').evaluate(header => getComputedStyle(header).backgroundColor), 'rgb(255, 255, 255)');
      const nav = frame.getByRole('navigation', { name: 'Secciones del evento' });
      await nav.waitFor();
      assert.deepEqual(await nav.getByRole('link').evaluateAll(links => links.map(link => link.textContent)),
        event.sections.filter(section => section.showInNav).map(section => section.navLabel || section.title));
      for (const selector of ['.event-hero .event-backdrop', '#programa img', '#equipo img', '#lugar img']) {
        const image = frame.locator(selector);
        assert.equal(await image.count(), 1);
        await image.scrollIntoViewIfNeeded();
        assert.ok(await image.evaluate(img => img.decode().then(() => img.naturalWidth > 0)));
      }
      const staticQuestion = frame.locator('#preguntas summary.pm-accordion__trigger');
      assert.equal(await staticQuestion.locator('.lucide-backpack').count(), 1);
      await staticQuestion.focus();
      await staticQuestion.press('Enter');
      assert.ok(await frame.getByText('Ropa cómoda y abrigo.').isVisible());
      const program = nav.getByRole('link', { name: 'Propuesta', exact: true });
      const sharedPage = frame.locator('html');
      await sharedPage.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      assert.equal(await program.getAttribute('href'), 'about:srcdoc#programa');
      await program.click();
      const scrollBounds = () => sharedPage.evaluate(() => ({
        scrollY, innerHeight, sectionTop: document.getElementById('programa').getBoundingClientRect().top,
        headerBottom: document.querySelector('header').getBoundingClientRect().bottom,
      }));
      const reachedSection = ({ scrollY, sectionTop, headerBottom, innerHeight }) =>
        scrollY > 0 && sectionTop >= headerBottom && sectionTop < innerHeight / 2;
      let bounds = await scrollBounds();
      for (let attempt = 0; !reachedSection(bounds) && attempt < 40; attempt++) {
        await delay(50);
        bounds = await scrollBounds();
      }
      assert.ok(reachedSection(bounds), 'Shared preview anchor did not reach its section: ' + JSON.stringify(bounds));
      assert.equal(await sharedPage.evaluate(html => html.ownerDocument.URL), 'about:srcdoc#programa');
      assert.equal(page.url(), shareUrl);
      assert.ok(await frame.locator('#programa img').evaluate(img => img.complete && img.naturalWidth > 0));
      assert.deepEqual(external, []);
      await page.close();
    }
    const viewport = { width: 390, height: 320 };
    const shortPage = await browser.newPage({ viewport });
    await shortPage.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const assertShortHero = async document => {
      const hero = document.locator('.event-hero');
      const title = hero.getByRole('heading', { name: event.title, exact: true });
      await title.waitFor();
      const size = await assertFullHeightHero(document, viewport.height);
      assert.ok(size.bottom > viewport.height, 'tall content can extend the hero below the short viewport');
      assert.ok(await document.locator('header').isVisible());
      assert.ok(await document.getByRole('navigation', { name: 'Secciones del evento' }).isVisible());
      assert.ok(await hero.locator('.event-backdrop').evaluate(img => img.getBoundingClientRect().bottom >= innerHeight));
      const cta = hero.getByRole('link', { name: 'Ver la propuesta', exact: true });
      await cta.evaluate(link => link.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await cta.click({ trial: true });
    };
    await shortPage.goto(origin + '/eventos/composicion');
    await assertShortHero(shortPage);
    await shortPage.goto(origin + '/vista-previa#' + '0'.repeat(36) + '.1.2000000000.' + '0'.repeat(64));
    await assertShortHero(shortPage.frameLocator('iframe[sandbox=""]'));
    await shortPage.close();

    for (const { width, staff } of [{ width: 1440, staff: true }, { width: 390, staff: false }]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      let signedIn = true;
      let signOuts = 0;
      await page.route(origin + '/api/v1/session', route => route.fulfill(signedIn
        ? { json: { status: 'authenticated', user: { displayName: 'Persona de prueba' }, canAccessStaffPortal: staff } }
        : { status: 401, json: { status: 'signed_out' } }));
      const providerLogout = 'https://auth.fixture.test/oidc/v1/end_session';
      await page.context().route(providerLogout, route => route.fulfill({ body: 'Signed out at Mágico Auth' }));
      await page.context().route(origin + '/api/v1/auth/switch?popup=1', route => route.fulfill({ body: 'Choose an account' }));
      await page.route(origin + '/api/v1/auth/logout?hard=1', route => {
        assert.equal(route.request().method(), 'POST');
        signOuts++;
        signedIn = false;
        return route.fulfill({ json: { endSessionUrl: providerLogout } });
      });
      const url = origin + '/eventos/composicion';
      await page.goto(url);
      const mobileMenu = page.getByRole('button', { name: 'Abrir menú', exact: true });
      if (width < 1024) await mobileMenu.click();
      const account = page.getByRole('button', { name: 'Abrir menú de mi cuenta', exact: true });
      await account.click();
      assert.equal(await account.getAttribute('aria-expanded'), 'true');
      assert.equal(await account.evaluate(button => button.ownerDocument.getElementById(
        button.getAttribute('aria-controls')).querySelector('li').textContent.trim()), 'Cambiar de cuenta');
      const [switchPopup] = await Promise.all([page.context().waitForEvent('page'),
        page.getByRole('button', { name: 'Cambiar de cuenta', exact: true }).click()]);
      await switchPopup.waitForURL(origin + '/api/v1/auth/switch?popup=1');
      await switchPopup.close();
      assert.equal(page.url(), url);
      await account.click();
      assert.ok(await page.getByRole('link', { name: 'Mi cuenta', exact: true }).isVisible());
      const staffLink = page.getByRole('link', { name: 'Portal del equipo', exact: true });
      if (staff) assert.equal(await staffLink.getAttribute('href'), process.env.VITE_STAFF_PORTAL_URL ?? 'https://admin.experienciamagico.com');
      else assert.equal(await staffLink.count(), 0);
      const signOut = page.getByRole('button', { name: 'Cerrar sesión', exact: true });
      assert.ok(await signOut.isVisible());
      await signOut.press('Escape');
      assert.equal(await account.getAttribute('aria-expanded'), 'false');
      assert.equal(await account.evaluate(el => el === el.ownerDocument.activeElement), true);
      await account.click();
      const [logoutPopup] = await Promise.all([page.context().waitForEvent('page'), signOut.click()]);
      await logoutPopup.waitForURL(providerLogout);
      await logoutPopup.close();
      if (width < 1024) await mobileMenu.click();
      const signIn = page.getByRole('button', { name: 'Ingresar', exact: true });
      await signIn.waitFor();
      assert.ok(await signIn.locator('svg.lucide-circle-user-round').isVisible());
      assert.equal(signOuts, 1);
      assert.equal(page.url(), url);
      await page.close();
    }
  } finally { await browser.close(); }
});
