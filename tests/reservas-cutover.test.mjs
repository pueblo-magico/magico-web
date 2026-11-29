import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { onRequest } from '../functions/api/_middleware.ts';
import { isRetiredReservationPath, retiredReservationResponse } from '../functions/_lib/reservasCutover.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('customer and admin entry points use standalone Reservas', () => {
  const config = read('src/data/config.ts');
  const redirects = read('public/_redirects');
  const index = read('index.tsx');
  const hero = read('components/HeroNuevo.tsx');
  const inclusions = read('components/SectionInclusiones.tsx');
  const stay = read('src/Estadia.tsx');
  const launcher = read('components/HostedBookingLauncher.tsx');
  const packageJson = JSON.parse(read('package.json'));

  assert.match(config, /https:\/\/reservas\.experienciamagico\.com/);
  assert.match(redirects, /\/reservar\s+https:\/\/reservas\.experienciamagico\.com\/reservar\?paso=fechas\s+302/);
  assert.match(redirects, /\/admin\/reservas\s+https:\/\/reservas\.experienciamagico\.com\/admin\s+302/);
  assert.match(index, /path="\/admin\/reservas" element=\{<ExternalRedirect to=\{RESERVAS_ADMIN_URL\}/);
  assert.match(index, /path="\/admin\/sitio" element=\{<PanelSitio \/>\}/);
  assert.match(index, /import\('\.\/src\/PanelSitio'\)/);
  assert.equal(existsSync(new URL('../src/PanelReservas.tsx', import.meta.url)), false);
  assert.match(hero, /HostedBookingLauncher/);
  assert.match(hero, /href=\{\(t\.hero as any\)\.bookLink\}/);
  assert.match(stay, /HostedBookingLauncher/);
  assert.doesNotMatch(hero, /BookingWidget/);
  assert.doesNotMatch(stay, /BookingWidget|makesOffer/);
  assert.doesNotMatch(inclusions, /getEstadiaPrices|formatPrice/);
  assert.equal(packageJson.dependencies['@pueblo-magico/react-ui'], '0.7.0');
  assert.match(index, /@pueblo-magico\/react-ui\/styles\.css/);
  assert.match(launcher, /buttonVariants/);
});

test('stay page reads the published Reservas plan and keeps shared accessible accordions', () => {
  const stay = read('src/Estadia.tsx');
  const pricing = read('src/data/reservasPricing.ts');

  assert.match(stay, /useReservasPricing/);
  assert.match(stay, /selectLowestPerPersonRates/);
  assert.match(stay, /Tarifas vigentes de Reservas/);
  assert.match(stay, /Consultar fechas y precio/);
  assert.match(stay, /href=\{RESERVAS_PUBLIC_URL\}/);
  assert.match(pricing, /\/api\/v1\/public\/precios/);
  assert.match(pricing, /isPricingSummary/);
  assert.match(stay, /AccordionMediaHeader/);
  assert.match(stay, /<Accordion/);
  assert.match(stay, /buttonVariants/);
  assert.doesNotMatch(stay, /getEstadiaPrices|ESTADIA_PRICES/);
  assert.doesNotMatch(stay, /openIdx|activeIndex|setActiveIndex/);
});

test('removed reservation admin endpoints keep their 410 response and site admin keeps its own APIs', async () => {
  const site = read('src/PanelSitio.tsx');
  for (const name of ['asignar', 'consultas', 'crear', 'editar', 'metricas', 'reservas', 'sync-airbnb']) {
    assert.equal(existsSync(new URL('../functions/api/admin/' + name + '.ts', import.meta.url)), false, name);
    const path = '/api/admin/' + name;
    assert.equal(site.includes(path), false, name);
    for (const method of ['GET', 'POST']) {
      const response = await onRequest({
        request: new Request('https://example.test' + path, { method }),
        next: () => assert.fail('A retired endpoint must not fall through'),
      });
      assert.equal(response.status, 410);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.equal((await response.json()).error.code, 'reservas_cutover');
    }
  }

  for (const name of ['login', 'logout', 'me', 'formularios', 'interesados', 'usuarios', 'actividad']) {
    const path = '/api/admin/' + name;
    assert.ok(site.includes(path), name);
    const downstream = new Response(null, { status: 204 });
    assert.equal(await onRequest({ request: new Request('https://example.test' + path), next: () => downstream }), downstream);
  }
});

test('legacy reservation endpoints fail closed but unrelated APIs continue', async () => {
  for (const path of [
    '/api/disponibilidad', '/api/cotizar', '/api/manychat', '/api/webhook-mp',
    '/api/ical', '/api/ical/2', '/api/admin/crear', '/api/admin/reservas',
  ]) {
    assert.equal(isRetiredReservationPath(path), true, path);
  }

  for (const path of [
    '/api/formulario', '/api/interes', '/api/confirmar',
    '/api/v1/integrations/cucuru', '/api/v1/reforestacion/aportes/resumen',
  ]) {
    assert.equal(isRetiredReservationPath(path), false, path);
  }

  const response = retiredReservationResponse();
  assert.equal(response.status, 410);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal((await response.json()).error.code, 'reservas_cutover');
});

test('static customer copy no longer claims obsolete stay prices', () => {
  const data = JSON.parse(read('data.json'));
  assert.equal(data.es.menu.bookLink, 'https://reservas.experienciamagico.com/reservar?paso=fechas');
  assert.equal(data.en.menu.bookLink, 'https://reservas.experienciamagico.com/reservar?paso=fechas');
  assert.doesNotMatch(data.es.hero.reservationPricing, /\$|Desde/);
  assert.doesNotMatch(data.en.hero.reservationPricing, /USD|From/);
});
