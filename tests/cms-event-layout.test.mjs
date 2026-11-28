import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { normalize } from '../cms/content.ts';
import { eventModel } from './fixtures/cms-colibri-layout.mjs';

test('normalizes all fixed event sections, preserves order and keeps older events readable', () => {
  const model = normalize('event', eventModel, true);
  assert.deepEqual(model.sections.map(s => s.type), ['text', 'list', 'pricing', 'team', 'testimonials', 'faq', 'gallery', 'cta']);
  const pricing = model.sections[2].items[0];
  assert.equal(pricing.amountMinor, 123400);
  assert.deepEqual(pricing.colors, { background: 'clay', accent: 'terracotta', button: 'forest' });
  assert.deepEqual(pricing.features, ['Comidas incluidas', 'Tres jornadas']);
  assert.equal(pricing.badge, 'Valor sugerido');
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
  model.sections[5].items[0].icon = 'unknown-icon';
  assert.throws(() => normalize('event', model, true), e => {
    const fields = e.fields;
    for (const f of ['hero.actions.0.href', 'sections.0.id', 'sections.1.id', 'sections.6.items.0.alt',
      'sections.6.items.1.src', 'sections.7.actions.0.href', 'sections.2.items.0.colors.background',
      'sections.2.items.0.colors.button', 'sections.2.items.0.badge', 'sections.2.items.0.features.0', 'sections.5.items.0.icon']) {
      assert.ok(fields[f], f);
    }
    return true;
  });
});

test('real Pages event HTML and browser behavior on desktop and mobile', { skip: !process.env.CMS_EVENT_BUILT }, async () => {
  const { eventDocument } = await import('../.event-ssr-test/event-document.js');
  const template = await readFile(new URL('../dist/cms-event.html', import.meta.url), 'utf8');
  const origin = 'https://pueblo.test';
  const assets = { fetch: async url => {
    assert.equal(url.pathname, '/cms-event');
    return new Response(template);
  } };
  const event = normalize('event', eventModel, true);
  const env = { ASSETS: assets, CMS_PUBLIC_ORIGIN: origin };
  const response = await eventDocument(event, env, origin + '/eventos/composicion');
  const html = await response.text();
  assert.match(html, /<h1[^>]*>Colibrí/);
  assert.match(html, /rel="canonical" href="https:\/\/pueblo\.test\/eventos\/composicion"/);
  assert.match(html, /<strong>caminar juntos<\/strong>/);
  assert.match(html, /Valor sugerido/);
  assert.match(html, /<li>Comidas incluidas<\/li>/);
  assert.match(html, /--event-price-background:#FAF3ED/);
  assert.match(html, /--event-price-accent:#8A351E/);
  assert.match(html, /--event-price-button:#005333/);
  assert.doesNotMatch(html, /<img src=x/);
  const preview = await eventDocument(event, env, origin + '/api/v1/cms/preview', true);
  assert.match(await preview.text(), /noindex,nofollow/);
  const shared = await eventDocument(event, env, origin + '/vista-previa', 'shared');
  const sharedHtml = await shared.text();
  assert.match(sharedHtml, /<h1[^>]*>Colibrí/);
  assert.match(sharedHtml, /Valor sugerido/);
  assert.match(sharedHtml, /<li>Comidas incluidas<\/li>/);
  assert.match(sharedHtml, /<details><summary>/);
  assert.match(sharedHtml, /lucide-backpack/);
  assert.match(sharedHtml, /rel="stylesheet"[^>]*href="\/assets\//);
  assert.doesNotMatch(sharedHtml, /<script\b|rel="modulepreload"|fonts\.googleapis\.com/);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ ...(process.env.CMS_CHROME ? { executablePath: process.env.CMS_CHROME } : {}) });
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/eventos/composicion') return route.fulfill({ body: html, headers: Object.fromEntries(response.headers) });
        if (!/^\/(assets|uploads)\//.test(url.pathname)) return route.fulfill({ status: 404, body: '' });
        const mime = { '.js': 'application/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' }[path.extname(url.pathname)];
        try { return await route.fulfill({ body: await readFile(new URL('../dist' + url.pathname, import.meta.url)), contentType: mime }); }
        catch { return route.fulfill({ status: 404, body: '' }); }
      });
      await page.goto(origin + '/eventos/composicion');
      await page.getByRole('heading', { level: 1, name: event.title }).waitFor();
      await page.getByRole('img', { name: event.alt }).waitFor();
      assert.equal(await page.locator('header').count(), 1);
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
      assert.equal(await page.locator('#lugar img').count(), 2);
      const sizing = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, offenders: [...document.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(el).display !== 'none').slice(0, 12).map(el => [el.tagName, el.id, el.getAttribute('class'), Math.round(el.getBoundingClientRect().right)]) }));
      assert.ok(sizing.scrollWidth <= sizing.width + 1, 'no horizontal document overflow: ' + JSON.stringify(sizing));
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
