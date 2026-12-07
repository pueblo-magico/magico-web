import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { normalize, publishable, totalMinor } from '../cms/content.ts';
import { draftPreviewShell, proposalShell } from '../cms/html.ts';
import { hash } from '../cms/store.ts';
import { cmsIdentity } from '../cms/identity.ts';
import { sharedEditor } from '../cms/payload-shared-editor.ts';
import { sharedEditorApi, sharedEditorGrant, sharedEditorPath, sharedEditorPilot } from '../cms/payload-shared-paths.ts';
import { websiteCookieName } from '../functions/_lib/websiteAuthCookies.ts';
import { sealWebsiteValue } from '../functions/_lib/websiteAuthCrypto.ts';
import * as api from '../functions/api/v1/cms/[action].ts';
import * as service from '../functions/api/v1/cms/service/[action].ts';
import * as event from '../functions/eventos/[slug].ts';
import * as payloadEvent from '../functions/payload-dev/eventos/[slug].ts';
import * as payloadCalendar from '../functions/payload-dev/api/v1/cms/calendar.ts';
import * as proposal from '../functions/presupuestos/cms/[id].ts';
import * as proposalBySlug from '../functions/presupuestos/[slug].ts';
import * as editor from '../functions/admin/contenido.ts';
import * as sharedPreview from '../functions/vista-previa.ts';
import * as previewImage from '../functions/vista-previa/media/[ticket].ts';
import { reservasBooking, reservasOffer, reservasResponse, reservasTestOrigin, reservasToken } from './fixtures/cms-reservas-offer.mjs';

const origin = 'https://site.test';
const liveEvent = {
  title: 'Caminata de prueba', intro: 'Una jornada en la sierra.', start: '2099-01-02', end: '2099-01-03',
  location: 'Los Gigantes', image: '/uploads/ladera.webp', alt: 'La ladera',
  ctaLabel: 'Consultá por WhatsApp', ctaUrl: 'https://wa.me/54912345',
  sections: [{ title: 'Programa', text: 'Ascenso y pausa para el mate.' }],
};
const liveProposal = {
  title: 'Una propuesta', intro: 'Retiro en Los Gigantes', client: 'Cliente privado de prueba',
  validThrough: '2099-01-31', currency: 'ARS', lines: [{ label: 'Estadía', quantity: 3, amountMinor: 205050 }],
};

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../cms/migrations/0001_editorial.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../cms/migrations/0002_proposal_access.sql', import.meta.url), 'utf8'));
  const CMS_DB = { prepare(sql) {
    const s = sqlite.prepare(sql);
    const statement = (...args) => ({
      bind: (...next) => statement(...next),
      first: async () => s.get(...args) ?? null,
      all: async () => ({ results: s.all(...args) }),
      run: async () => {
        const count = () => sqlite.prepare('SELECT total_changes() AS n').get().n;
        const before = count();
        s.run(...args);
        return { meta: { changes: count() - before } };
      },
    });
    return statement();
  }};
  return { sqlite, env: { CMS_DB, CMS_LINK_SECRET: '12'.repeat(32), CMS_PUBLIC_ORIGIN: origin } };
}
const context = (env, path, params = {}, options = {}) => ({ request: new Request(origin + path, options), env, params });
function call(env, action, input = {}, headers = {}) {
  return api.onRequestPost(context(env, '/api/v1/cms/' + action, { action }, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(input),
  }));
}
async function team(f) {
  const key = 'pmcms_' + 'de'.repeat(32);
  const digest = await hash(key);
  f.sqlite.prepare('INSERT INTO cms_keys(digest,label) VALUES(?,?)').run(digest, 'Editora de prueba');
  const response = await call(f.env, 'login', { key });
  assert.equal(response.status, 200);
  const cookie = response.headers.get('Set-Cookie');
  assert.match(cookie, /^__Host-pm_cms=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  return { Cookie: cookie.split(';')[0], digest };
}
const action = (entry) => ({ id: entry.id, version: entry.version });

test('Payload shared content reads and saves the same CMS revisions and honors both grants', async t => {
  const f = fixture();
  t.after(() => f.sqlite.close());
  const pilot = sharedEditorPilot;
  const issuer = 'https://auth.example.test';
  const subject = 'editor-contenido';
  const websiteSecret = 'fixture-shared-website-secret-not-for-live-use';
  const env = { ...f.env, CMS_PUBLIC_ORIGIN: pilot, CMS_AUTH_ORIGIN: pilot, WEBSITE_BASE_URL: pilot,
    CMS_PAYLOAD_DEV_ENABLED: 'true', CMS_PAYLOAD_SHARED_EDITOR_ENABLED: 'true', PAYLOAD_ORIGIN: pilot,
    MAGICO_AUTH_ISSUER: issuer, MAGICO_AUTH_CLIENT_ID: 'fixture', WEBSITE_SESSION_SECRET: websiteSecret };
  const digest = 'oidc:' + await hash(cmsIdentity(issuer, subject));
  f.sqlite.prepare('INSERT INTO cms_keys(digest,label) VALUES(?,?)').run(digest, 'Editora compartida');
  const websiteCookie = websiteCookieName('session', new URL(pilot)) + '=' + await sealWebsiteValue({
    issuer, subject, displayName: 'Editora compartida', email: 'editor@example.test', expiresAt: Math.floor(Date.now() / 1000) + 900,
  }, websiteSecret);
  const payloadCookie = '__Host-magico_payload_session=fixture-session';
  let role = 'editor';
  let signedIn = true;
  const grant = async request => {
    assert.equal(request.url, pilot + sharedEditorGrant);
    assert.equal(request.headers.get('Cookie'), payloadCookie);
    return signedIn ? Response.json({ role, issuer, subject }) : new Response(null, { status: 401 });
  };
  const openShared = (overrides = {}) => sharedEditor(
    new Request(pilot + sharedEditorPath, { headers: { Cookie: payloadCookie } }), { ...env, ...overrides }, grant);
  const edit = (endpoint, args, headers = {}) => sharedEditor(new Request(pilot + sharedEditorApi + endpoint, {
    method: 'POST', headers: { Origin: pilot, Cookie: payloadCookie, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(args),
  }), env, grant);
  const normal = (endpoint, args) => api.onRequestPost({
    env, params: { action: endpoint }, request: new Request(pilot + '/api/v1/cms/' + endpoint, {
      method: 'POST', headers: { Origin: pilot, Cookie: websiteCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    }),
  });

  assert.equal((await openShared({ CMS_PAYLOAD_SHARED_EDITOR_ENABLED: 'false' })).status, 404);
  const shell = await openShared();
  assert.equal(shell.status, 200);
  assert.match(shell.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.match(await shell.text(), /Contenido compartido.*data-can-publish="false"/s);
  assert.equal((await edit('list', {}, { Origin: 'https://other.example.test' })).status, 403);

  const proposal = await (await normal('create', { kind: 'proposal', slug: 'propuesta-existente', draft: liveProposal, publish: true })).json();
  assert.ok(proposal.id, JSON.stringify(proposal));
  const existing = await (await edit('list', {})).json();
  assert.equal(existing.entries[0].id, proposal.id);
  const original = await (await edit('open', { id: proposal.id })).json();
  assert.equal(original.version, proposal.version);
  assert.equal(original.link, proposal.link);
  const nextDraft = { ...original.draft, title: 'Actualizada desde Payload' };
  const sharedSave = await edit('save', { ...action(original), draft: nextDraft });
  assert.equal(sharedSave.status, 200, await sharedSave.clone().text());
  const updated = await sharedSave.json();
  const current = await (await normal('open', { id: proposal.id })).json();
  assert.deepEqual(current, updated);
  assert.deepEqual(current.draft, nextDraft);
  assert.equal(current.link, proposal.link);
  assert.deepEqual(f.sqlite.prepare('SELECT published FROM cms_entries WHERE id=?').get(proposal.id).published,
    JSON.stringify(original.draft));

  assert.equal((await normal('save', { ...action(original), draft: original.draft })).status, 409);
  const otherDraft = { ...current.draft, intro: 'Edición desde el CMS original' };
  assert.equal((await normal('save', { ...action(current), draft: otherDraft })).status, 200);
  assert.equal((await edit('save', { ...action(updated), draft: updated.draft })).status, 409);
  const reopened = await (await edit('open', { id: proposal.id })).json();
  assert.equal(reopened.draft.intro, otherDraft.intro);
  const activity = await (await edit('activity', { id: proposal.id })).json();
  assert.deepEqual(activity.items.map(item => [item.action, item.label]),
    [['save', 'Editora compartida'], ['save', 'Editora compartida'], ['publish', 'Editora compartida']]);
  assert.equal((await edit('publish', action(reopened))).status, 403);
  assert.equal((await edit('create', { kind: 'event', slug: 'debe-seguir-privado', draft: liveEvent, publish: true })).status, 403);
  assert.equal((await edit('set-proposal-access', { ...action(reopened), mode: 'public' })).status, 403);
  assert.equal((await edit('preview-link', { ...action(reopened), ttlSeconds: 900 })).status, 200);

  role = 'reader';
  assert.equal((await edit('open', { id: proposal.id })).status, 403);
  role = 'publisher';
  assert.match(await (await openShared()).text(), /data-can-publish="true"/);
  assert.equal((await edit('publish', action(reopened))).status, 200);
  const eventResponse = await normal('create', { kind: 'event', slug: 'retiro-existente', draft: liveEvent, publish: true });
  assert.equal(eventResponse.status, 201, await eventResponse.clone().text());
  const event = await eventResponse.json();
  role = 'editor';
  const revisedEvent = { ...event.draft, intro: 'Nueva introducción del retiro' };
  assert.equal((await edit('save', { ...action(event), draft: revisedEvent })).status, 200);
  assert.deepEqual((await (await normal('open', { id: event.id })).json()).draft, revisedEvent);
  assert.equal(JSON.parse(f.sqlite.prepare('SELECT published FROM cms_entries WHERE id=?').get(event.id).published).intro, liveEvent.intro);
  f.sqlite.prepare('UPDATE cms_keys SET revoked_at=? WHERE digest=?').run(Date.now(), digest);
  assert.equal((await edit('list', {})).status, 403);
  signedIn = false;
  const redirected = await openShared();
  assert.equal(redirected.status, 303);
  assert.equal(redirected.headers.get('Location'), '/payload-dev/admin/login');
});

test('Payload DEV reads only reserved published snapshots and leaves the default Website on legacy', async (t) => {
  const f = fixture();
  t.after(() => f.sqlite.close());
  const dev = 'https://cms-dev-pilot.pueblo-magico-web-2pw.pages.dev';
  const prefix = 'payload-dev-rehearsal-01-';
  const env = { ...f.env, CMS_PAYLOAD_DEV_ENABLED: 'true', CMS_PUBLIC_ORIGIN: dev };
  const published = normalize('event', { ...liveEvent, title: 'Publicación de Payload', showInAgenda: true,
    ctaLabel: 'Inscripción en Reservas', ctaUrl: reservasBooking }, true);
  const entry = (suffix, extras = {}) => ({
    id: suffix, slug: prefix + suffix, kind: 'event', state: 'published', revision: 1,
    canonicalUrl: 'https://experienciamagico.com/eventos/' + prefix + suffix, content: published, ...extras,
  });
  const items = [
    entry('z-evento', { draft: { ...published, title: 'Borrador confidencial' }, draftRevision: 2 }),
    entry('a-evento', { content: { ...published, title: 'Primero por slug' } }),
    entry('anterior', { content: { ...published, title: 'Primero por fecha', start: '2099-01-01' } }),
    entry('landing', { content: { ...published, title: 'Landing de prueba', showInAgenda: false, pageType: 'landing' } }),
    entry('vencido', { content: { ...published, start: '2000-01-01', end: '' } }),
    entry('retirado', { state: 'withdrawn' }),
    entry('borrador', { state: 'draft' }),
    entry('presupuesto', { kind: 'proposal', content: liveProposal }),
    entry('externo', { slug: 'evento-normal' }),
  ];
  let failure;
  let requests = 0;
  const dispatch = async request => {
    requests++;
    const url = new URL(request.url);
    assert.equal(url.origin, dev);
    assert.equal(url.pathname, '/payload-dev/api/v1/published/events');
    assert.equal(url.searchParams.get('prefix'), prefix);
    assert.equal(request.headers.get('Host'), url.host);
    assert.equal(request.redirect, 'manual');
    if (failure === 'offline') throw new Error('offline');
    return Response.json({ version: 1, installation: failure === 'invalid' ? 'otra-instalacion' : 'pueblo-magico', next: null, items });
  };
  const ctx = (path, params = {}, overrides = {}, host = dev) => ({
    request: new Request(host + path, path.endsWith('/calendar') ? { method: 'POST', headers: { Origin: host } } : {}),
    params, env: { ...env, ...overrides }, data: { payloadDispatch: dispatch },
  });
  const inspect = (suffix, overrides, host) => payloadEvent.onRequestGet(
    ctx('/payload-dev/eventos/' + prefix + suffix, { slug: prefix + suffix }, overrides, host),
  );
  const calendar = () => payloadCalendar.onRequestPost(ctx('/payload-dev/api/v1/cms/calendar'));
  const auth = await team(f);
  const legacyEntry = await (await call(f.env, 'create', { kind: 'event', slug: 'evento-legacy',
    draft: { ...liveEvent, title: 'Evento legacy', showInAgenda: true } }, auth)).json();
  assert.equal((await call(f.env, 'publish', action(legacyEntry), auth)).status, 200);
  const legacy = () => api.onRequestPost(ctx('/api/v1/cms/calendar', { action: 'calendar' }));
  assert.deepEqual((await (await legacy()).json()).cards.map(card => card.title), ['Evento legacy']);
  assert.equal((await inspect('z-evento', { CMS_PAYLOAD_DEV_ENABLED: 'false' })).status, 404);
  assert.equal((await inspect('z-evento', {}, 'https://experienciamagico.com')).status, 404);
  assert.equal((await payloadCalendar.onRequestPost({ ...ctx('/payload-dev/api/v1/cms/calendar'), data: {} })).status, 404);
  assert.equal(requests, 0);
  const { cards } = await (await calendar()).json();
  assert.deepEqual(cards.map(card => card.title), ['Primero por fecha', 'Primero por slug', 'Publicación de Payload']);
  assert.deepEqual(cards[2], { title: 'Publicación de Payload', desc: published.intro, image: '/uploads/ladera.webp',
    imageAlt: 'La ladera', date: '2–3 enero 2099', btn: 'Ver experiencia', link: '/payload-dev/eventos/' + prefix + 'z-evento',
    startDate: '2099-01-02', endDate: '2099-01-03' });
  const rendered = await payloadEvent.onRequestGet(ctx(cards[2].link, { slug: cards[2].link.split('/').at(-1) }));
  assert.equal(rendered.status, 200);
  assert.match(rendered.headers.get('X-Robots-Tag'), /noindex/);
  const html = await rendered.text();
  assert.match(html, /Publicación de Payload/);
  assert.match(html, /https:\/\/experienciamagico\.com\/eventos\/payload-dev-rehearsal-01-z-evento/);
  assert.ok(html.includes(reservasBooking));
  assert.doesNotMatch(html, /Borrador confidencial/);
  assert.match(await (await inspect('landing')).text(), /Landing de prueba/);
  for (const suffix of ['retirado', 'borrador', 'presupuesto', 'externo']) assert.equal((await inspect(suffix)).status, 404);
  for (failure of ['offline', 'invalid']) {
    assert.equal((await calendar()).status, 503);
    assert.equal((await inspect('z-evento')).status, 503);
    assert.deepEqual((await (await legacy()).json()).cards.map(card => card.title), ['Evento legacy']);
  }
  const legacyRenderer = await event.onRequestGet(ctx('/eventos/evento-legacy', { slug: 'evento-legacy' }));
  assert.match(await legacyRenderer.text(), /Evento legacy/);
  assert.equal(await (await proposalBySlug.onRequestGet({
    ...ctx('/presupuestos/aulas-verdes-360-travel', { slug: 'aulas-verdes-360-travel' }),
    next: async () => new Response('static fallback'),
  })).text(), 'static fallback');
  const privateProposal = await (await call(f.env, 'create', { kind: 'proposal', slug: 'control-privado', draft: liveProposal }, auth)).json();
  assert.equal((await call(f.env, 'publish', action(privateProposal), auth)).status, 200);
  assert.doesNotMatch(await (await proposal.onRequestGet(ctx('/presupuestos/cms/' + privateProposal.id,
    { id: privateProposal.id }))).text(), /Cliente privado de prueba/);
  assert.deepEqual((await (await legacy()).json()).cards.map(card => card.title), ['Evento legacy']);
});

function serviceCall(env, name, input = {}, headers = {}) {
  return service.onRequest(context(env, '/api/v1/cms/service/' + name, { action: name }, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(input),
  }));
}
async function serviceKey(f) {
  const key = 'pmcms_api_' + 'ae'.repeat(32);
  const digest = await hash(key);
  f.sqlite.prepare('INSERT INTO cms_keys(digest,label) VALUES(?,?)').run(digest, 'API: Staff Panel');
  return { key, digest, Authorization: 'Bearer ' + key };
}

test('page builder discovers templates, composes Raíz Sonora without writing, and copies it into a new draft', async () => {
  const f = fixture();
  const { Authorization } = await serviceKey(f);
  const invoke = (name, input = {}) => serviceCall(f.env, name, input, { Authorization });
  assert.equal((await serviceCall(f.env, 'builder-schema')).status, 401);
  assert.equal((await serviceCall(f.env, 'builder-compose')).status, 401);
  const schema = await (await invoke('builder-schema')).json();
  assert.ok(schema.templates.some(item => item.id === 'event-retreat'));
  assert.deepEqual(schema.templates.filter(item => item.kind === 'proposal').map(item => item.id),
    ['proposal-aula-verde-school', 'proposal-aula-verde-empresa', 'proposal-retreat-default', 'proposal-retreat-premium']);
  assert.deepEqual(schema.components.types, ['heading', 'text', 'image', 'button', 'card']);
  assert.ok(schema.schemas.event.draftSchema.properties.sections.items.oneOf.some(item => item.properties.type?.const === 'composition'));
  assert.ok(schema.schemas.proposal.draftSchema.properties.composer);
  assert.equal((await invoke('builder-compose', { source: 'https://external.test/not-a-source' })).status, 404);
  assert.equal((await invoke('builder-compose', { source: 'raiz-sonora-2026', template: 'landing-blank' })).status, 400);
  const composedResponse = await invoke('builder-compose', {
    source: 'https://experienciamagico.com/festival-raiz-sonora', slug: 'raiz-sonora-copia-cms',
  });
  assert.equal(composedResponse.status, 200);
  const composed = await composedResponse.json();
  assert.equal(composed.draft.title, 'Raíz Sonora');
  assert.equal(composed.draft.showInAgenda, false);
  const prices = composed.draft.sections.find(section => section.id === 'entradas').items;
  assert.equal(prices.length, 5);
  assert.equal(prices[0].amountMinor, 6_500_000);
  assert.ok(prices.every(price => price.action === null));
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM cms_entries').get().n, 0);
  const creation = await invoke('create', { ...composed, publish: false });
  assert.equal(creation.status, 201);
  const entry = await creation.json();
  assert.equal(entry.isPublished, false);
  const preview = await (await invoke('preview', action(entry))).json();
  assert.match(preview.markup, /Andrea Leia/);
  assert.match(preview.markup, /cms-composition-three-columns/);
  const copy = await (await invoke('builder-compose', {
    sourceId: entry.id, slug: 'raiz-sonora-otra-copia', draft: { title: 'Raíz Sonora (otra copia)' },
  })).json();
  assert.equal(copy.draft.title, 'Raíz Sonora (otra copia)');
  assert.deepEqual(copy.draft.sections, entry.draft.sections);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM cms_entries').get().n, 1);
});

test('new retreats use the Jorgelina and Jesús designs and preserve older stored drafts', async () => {
  const f = fixture();
  const { Authorization } = await serviceKey(f);
  const invoke = (name, input = {}) => serviceCall(f.env, name, input, { Authorization });
  for (const [variant, expectedBlocks] of [['default', 8], ['premium', 9]]) {
    const slug = 'retiro-' + variant;
    const result = await invoke('builder-compose', { template: 'proposal-retreat-' + variant, slug, draft: {
      title: 'Retiro de prueba', client: 'Grupo de prueba', dates: 'Julio 2099',
      composer: { linkExpiresOn: '2099-08-01' },
    } });
    assert.equal(result.status, 200);
    const { draft } = await result.json();
    assert.equal(draft.composer.retreatLayout, 'mountain-retreat');
    assert.equal(draft.composer.blocks.length, expectedBlocks);
    assert.match(draft.composer.contact.href, /^https:\/\/wa.me\//);
    assert.ok(draft.composer.options.every(option => option.pricing.amountMinor === null));
    assert.ok(!JSON.stringify(draft).includes('Jorgelina Asís'));
    assert.ok(!JSON.stringify(draft).includes('Jesús Córdoba'));
    draft.composer.options.forEach((option, index) => { option.pricing.amountMinor = 30_000_000 + index * 5_000_000; });
    const payload = { kind: 'proposal', slug, draft };
    assert.equal((await invoke('validate', payload)).status, 200);
    const created = await invoke('create', payload);
    assert.equal(created.status, 201);
    const entry = await created.json();
    const { markup } = await (await invoke('preview', action(entry))).json();
    assert.match(markup, new RegExp('class="retreat-template retreat-' + (variant === 'default' ? 'standard' : 'premium')));
    assert.match(markup, /cms-retreat\.v1\.css/);
    assert.match(markup, /Grupo\+de\+prueba/);
    assert.match(markup, /300\.000/);
    if (variant === 'default') {
      assert.match(markup, /retreat-format-grid.+id="inversion".+Alimentación incluida/s);
      assert.ok(markup.indexOf('id="inversion"') < markup.indexOf('id="alojamiento"'));
      assert.match(markup, /Pedir presupuesto de producción/);
    } else {
      assert.match(markup, /id="inversion".+Experiencia de 2 noches.+Experiencia de 3 noches/s);
      assert.ok(markup.indexOf('id="comodidades"') < markup.indexOf('id="inversion"'));
      assert.ok(markup.indexOf('id="inversion"') < markup.indexOf('id="equipo"'));
    }
    assert.equal((await invoke('publish', action(entry))).status, 200);
  }
  const old = await (await invoke('create', { kind: 'proposal', slug: 'retiro-anterior',
    draft: { title: 'Versión anterior', composer: { preset: 'retreat-default' } } })).json();
  const { markup } = await (await invoke('preview', action(old))).json();
  assert.match(markup, /quote-page quote-retreat-default/);
  assert.doesNotMatch(markup, /retreat-template/);
});

test('free landings publish without event dates and compositions validate links and private quote images', async () => {
  const f = fixture();
  const { Authorization } = await serviceKey(f);
  const invoke = (name, input) => serviceCall(f.env, name, input, { Authorization });
  const section = { id: 'contenido', type: 'composition', title: 'Contenido', layout: 'two-columns', blocks: [
    { type: 'heading', title: 'Una experiencia' },
    { type: 'text', text: 'Descripción del encuentro.' },
    { type: 'image', image: { src: '/uploads/temazcal.webp', alt: 'Temazcal' } },
    { type: 'button', action: { label: 'Ir al contenido', href: '#contenido' } },
    { type: 'card', title: 'Primera tarjeta', actions: [{ label: 'Ver detalles', href: '/ubicacion' }] },
  ] };
  const { draft } = await (await invoke('builder-compose', { template: 'landing-blank',
    draft: { title: 'Landing libre', intro: 'Descripción para la página.', sections: [section], hero: { actions: [] } },
  })).json();
  assert.equal(draft.pageType, 'landing');
  assert.equal(draft.showInAgenda, false);
  const candidate = { kind: 'event', slug: 'landing-libre', draft };
  assert.equal((await invoke('validate', candidate)).status, 200);
  const bad = structuredClone(candidate);
  bad.draft.sections[0].blocks[3].action.href = '#faltante';
  const invalid = await invoke('validate', bad);
  assert.equal(invalid.status, 400);
  assert.ok((await invalid.json()).fields['sections.0.blocks.3.action.href']);
  const entry = await (await invoke('create', candidate)).json();
  const publication = await invoke('publish', action(entry));
  assert.equal(publication.status, 200);
  assert.equal((await publication.json()).link, '/eventos/landing-libre');
  const calendar = await (await call(f.env, 'calendar')).json();
  assert.deepEqual(calendar.cards, []);
  const quote = { template: 'proposal-retreat-premium', slug: 'retiro-prueba',
    draft: { composer: { blocks: [section] } } };
  const quoteReady = await (await invoke('builder-compose', quote)).json();
  assert.equal(quoteReady.draft.composer.preset, 'retreat-premium');
  assert.equal(quoteReady.draft.composer.blocks[0].type, 'composition');
  quote.draft.composer.blocks[0].blocks[2].image.src = 'https://example.test/remote.jpg';
  const invalidQuote = await invoke('builder-compose', quote);
  assert.equal(invalidQuote.status, 400);
  assert.ok((await invalidQuote.json()).fields['composer.blocks.0.blocks.2.image.src']);
});

test('CMS image search is authenticated, accent-insensitive and paginated in both APIs', async () => {
  const f = fixture();
  const { Cookie } = await team(f);
  const { Authorization } = await serviceKey(f);
  const paths = ['/uploads/Aula%20Verde/Dom%C3%B3s.webp', '/uploads/Aula%20Verde/Domos%202.jpg', '/uploads/salon.webp'];
  f.env.ASSETS = { async fetch(url) {
    assert.equal(url.href, origin + '/cms-media-index.json');
    return Response.json(paths);
  } };
  assert.equal((await call(f.env, 'list-media')).status, 401);
  assert.equal((await serviceCall(f.env, 'list-media')).status, 401);
  const first = await call(f.env, 'list-media', { query: 'AULA domos', limit: 1 }, { Cookie });
  assert.deepEqual(await first.json(), { images: [{ src: paths[0], name: 'Domós.webp', folder: 'Aula Verde' }], total: 2, nextOffset: 1 });
  const second = await serviceCall(f.env, 'list-media', { query: 'aula domos', offset: 1, limit: 1 }, { Authorization });
  assert.deepEqual(await second.json(), { images: [{ src: paths[1], name: 'Domos 2.jpg', folder: 'Aula Verde' }], total: 2, nextOffset: null });
  assert.equal((await serviceCall(f.env, 'list-media', { limit: 500 }, { Authorization })).status, 400);
});

test('Reservas links are environment-scoped and only new links need a successful publication check', async t => {
  const f = fixture();
  f.env.RESERVAS_PUBLIC_ORIGIN = reservasTestOrigin;
  const { Authorization } = await serviceKey(f);
  const invoke = (name, input) => serviceCall(f.env, name, input, { Authorization });
  const requests = [];
  let upstream = reservasResponse;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(String(url));
    assert.equal(String(url), reservasTestOrigin + '/api/v1/public/eventos/' + reservasToken);
    assert.equal(options.redirect, 'manual');
    const headers = new Headers(options.headers);
    assert.equal(headers.has('Cookie') || headers.has('Authorization'), false);
    return upstream();
  });
  const premiumCode = reservasOffer.opciones_precio[1].codigo;
  const section = { id: 'precios', type: 'pricing', title: 'Precios', source: 'reservas', bookingUrl: reservasBooking,
    optionColors: { general: { background: 'paper' }, [premiumCode]: { background: 'clay', accent: 'terracotta', button: 'forest' } } };
  const draft = { ...liveEvent, sections: [section] };
  const model = options => ({ kind: 'event', slug: 'sendero-reservas', draft, ...options });
  const wrong = await invoke('check-reservas-link', { bookingUrl: reservasBooking.replace(reservasTestOrigin, origin) });
  assert.equal(wrong.status, 400);
  assert.equal(requests.length, 0);
  const checked = await invoke('check-reservas-link', { bookingUrl: reservasBooking });
  assert.deepEqual((await checked.json()).offer, reservasOffer);
  const withBadge = structuredClone(reservasOffer);
  withBadge.opciones_precio[0].etiqueta_destacada = null;
  withBadge.opciones_precio[1].etiqueta_destacada = 'Valor sugerido';
  upstream = () => reservasResponse(withBadge);
  const updated = await invoke('check-reservas-link', { bookingUrl: reservasBooking });
  assert.deepEqual((await updated.json()).offer, withBadge);
  upstream = () => Response.json({ data: { evento: { ...reservasOffer, opciones_precio: [
    { ...reservasOffer.opciones_precio[1], checkout_url: reservasOffer.opciones_precio[1].checkout_url.replace(reservasTestOrigin, origin) },
  ] } }, meta: { version: 'v1' } });
  assert.equal((await invoke('check-reservas-link', { bookingUrl: reservasBooking })).status, 422);
  upstream = () => new Response(null, { status: 404 });
  const saved = await invoke('create', model());
  assert.equal(saved.status, 201);
  const entry = await saved.json();
  assert.equal(entry.draft.sections[0].bookingUrl, reservasBooking);
  assert.equal(entry.draft.sections[0].items, undefined);
  assert.deepEqual(entry.draft.sections[0].optionColors, section.optionColors);

  const invalidPresentation = await invoke('validate', model({ draft: { ...draft, sections: [{ ...section,
    optionColors: { general: { background: '#FFFFFF' }, 'unknown-code': { accent: 'gold' } },

  }] } }));
  assert.equal(invalidPresentation.status, 400);
  const { fields } = await invalidPresentation.json();
  for (const field of ['optionColors.general.background', 'optionColors']) {
    assert.ok(fields['sections.0.' + field]);
  }
  const blocked = await invoke('publish', action(entry));
  assert.equal(blocked.status, 422);
  assert.ok((await blocked.json()).fields['sections.0.bookingUrl']);
  upstream = reservasResponse;
  const published = await invoke('publish', action(entry));
  assert.equal(published.status, 200);
  const current = await published.json();
  upstream = () => { throw new Error('unavailable'); };
  const calls = requests.length;
  const edit = await invoke('publish', { ...action(current), draft: { ...draft, title: 'Nuevo texto editorial' } });
  assert.equal(edit.status, 200);
  assert.equal(requests.length, calls);
  const mixed = await invoke('validate', model({ draft: { ...draft,
    sections: [section, { ...section, id: 'otros', source: 'manual', items: [{ title: 'Duplicado' }] }] } }));
  assert.equal(mixed.status, 400);
  assert.ok((await mixed.json()).fields['sections.0.source']);
});

test('Mágico Auth CMS access requires a current grant for the verified identity', async () => {
  const f = fixture();
  const issuer = 'https://auth.example.com';
  const sessionSecret = 'example-website-session-secret-for-tests';
  const { Cookie: legacyCookie } = await team(f);
  const { Authorization } = await serviceKey(f);
  Object.assign(f.env, {
    WEBSITE_BASE_URL: origin, MAGICO_AUTH_ISSUER: issuer, MAGICO_AUTH_CLIENT_ID: 'test-client',
    WEBSITE_SESSION_SECRET: sessionSecret, CMS_AUTH_ORIGIN: origin,
  });
  const grant = execFileSync(process.execPath, ['cms/key.mjs', 'grant-oidc', issuer, 'editor-1', 'CMS Test Editor'],
    { encoding: 'utf8' });
  f.sqlite.exec(grant);
  const cookie = async (subject, override = {}) => '__Host-magico_web_session=' + await sealWebsiteValue({
    issuer, subject, displayName: 'OIDC profile',
    email: 'editor@example.com', expiresAt: Math.floor(Date.now() / 1000) + 500,
    ...override,
  }, sessionSecret);
  const allowed = await cookie('editor-1');
  const wrongPerson = await cookie('different-person');
  const shell = editor.onRequestGet(context(f.env, '/admin/contenido'));
  assert.equal(shell.status, 200);
  assert.match(await shell.text(), /data-auth="magico"/);
  assert.equal(editor.onRequestGet({ ...context(f.env, '/admin/contenido'),
    request: new Request('https://other.test/admin/contenido') }).status, 503);
  assert.equal((await call(f.env, 'list', {}, { Cookie: legacyCookie })).status, 401);
  assert.equal((await call(f.env, 'login', { key: 'pmcms_' + 'de'.repeat(32) })).status, 403);
  assert.equal((await call(f.env, 'list', {}, { Cookie: allowed, Origin: 'https://other.test' })).status, 403);
  assert.equal((await call(f.env, 'list', {}, { Cookie: await cookie('editor-1', { issuer: 'https://other.test' }) })).status, 401);
  const denied = await call(f.env, 'list', {}, { Cookie: wrongPerson });
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, 'cms_access_denied');
  const listed = await call(f.env, 'list', {}, { Cookie: allowed });
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).actor, 'CMS Test Editor');
  const created = await call(f.env, 'create', { kind: 'event', slug: 'editor-oidc', draft: liveEvent }, { Cookie: allowed });
  assert.equal(created.status, 201);
  const entry = await created.json();
  const audit = await (await call(f.env, 'activity', { id: entry.id }, { Cookie: allowed })).json();
  assert.equal(audit.items[0].label, 'CMS Test Editor');
  const signedOut = await call(f.env, 'logout', {}, { Cookie: allowed });
  assert.match(signedOut.headers.get('Set-Cookie'), /^__Host-magico_web_session=;.*Max-Age=0/);
  const row = f.sqlite.prepare("SELECT digest FROM cms_keys WHERE digest LIKE 'oidc:%'").get();
  f.sqlite.exec(execFileSync(process.execPath, ['cms/key.mjs', 'revoke', row.digest], { encoding: 'utf8' }));
  assert.equal((await call(f.env, 'list', {}, { Cookie: allowed })).status, 403);
  assert.equal((await serviceCall(f.env, 'list', {}, { Authorization })).status, 200);
});

test('service API exposes and saves event pricing colors, lists, badges, and FAQ icons', async () => {
  const f = fixture();
  const { Authorization } = await serviceKey(f);
  const invoke = (name, input = {}) => serviceCall(f.env, name, input, { Authorization });
  assert.equal((await serviceCall(f.env, 'event-layout-schema')).status, 401);
  const catalogResponse = await invoke('event-layout-schema');
  const { team: teamContract } = await catalogResponse.clone().json();
  assert.deepEqual(Object.keys(teamContract.layouts), ['centered-third', 'centered-two-thirds']);
  assert.equal(teamContract.draftPaths.layout, 'sections.<teamIndex>.layout');
  assert.equal(teamContract.draftPaths.background, 'sections.<teamIndex>.items.<memberIndex>.background');
  assert.equal(teamContract.backgrounds.white.color, '#FFFFFF');
  assert.equal(catalogResponse.status, 200);
  const catalog = await catalogResponse.json();
  assert.equal(catalog.revision, 1);
  assert.equal(catalog.pricing.backgrounds.clay.color, '#FAF3ED');
  assert.equal(catalog.pricing.accents.forest.color, '#005333');
  assert.equal(catalog.faq.icons.backpack, 'Mochila');

  const price = {
    title: 'Valor del retiro', amountMinor: 49500000, currency: 'ARS', unit: 'por persona', highlighted: true,
    badge: 'Valor sugerido', features: ['Todas las comidas', 'Tres jornadas'],
    colors: { background: 'clay', accent: 'terracotta', button: 'forest' },
    action: { label: 'Consultar', href: 'https://wa.me/5493516765820' },
  };
  const faq = { question: '¿Qué llevo?', answer: 'Ropa cómoda.', icon: 'backpack' };
  const draft = { ...liveEvent, sections: [
    { id: 'inversion', type: 'pricing', title: 'Valores', items: [price] },
    { id: 'preguntas', type: 'faq', title: 'Preguntas frecuentes', items: [faq] },
  ] };
  const input = { kind: 'event', slug: 'retiro-con-opciones', draft };
  assert.equal((await invoke('validate', input)).status, 200);
  const createdResponse = await invoke('create', input);
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json();
  const next = structuredClone(created.draft);
  next.sections[0].items[0].colors.button = 'gold';
  next.sections[1].items[0].icon = 'help';
  const savedResponse = await invoke('save', { ...action(created), draft: next });
  assert.equal(savedResponse.status, 200);
  const saved = await savedResponse.json();
  assert.equal((await invoke('publish', action(saved))).status, 200);
  const openedResponse = await invoke('lookup', { kind: 'event', slug: input.slug });
  assert.equal(openedResponse.status, 200);
  const opened = await openedResponse.json();
  assert.deepEqual(opened.draft.sections[0].items[0].colors, { background: 'clay', accent: 'terracotta', button: 'gold' });
  assert.deepEqual(opened.draft.sections[0].items[0].features, price.features);
  assert.equal(opened.draft.sections[0].items[0].badge, price.badge);
  assert.equal(opened.draft.sections[1].items[0].icon, 'help');
});

test('shared draft previews are private, version-bound, and expire at the requested time', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const f = fixture();
  const { Cookie } = await team(f);
  const { Authorization } = await serviceKey(f);
  const send = (name, data) => call(f.env, name, data, { Cookie });
  const redeem = (token, { home = origin, requestOrigin = home } = {}) => sharedPreview.onRequestPost({
    env: f.env, params: {}, request: new Request(home + '/vista-previa', {
      method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
    }),
  });
  const draft = await (await send('create', { kind: 'event', slug: 'sendero', draft: liveEvent })).json();
  const quote = await (await send('create', { kind: 'proposal', slug: 'retiro', draft: liveProposal })).json();

  assert.equal((await call(f.env, 'preview-link', action(draft))).status, 401);
  assert.equal((await serviceCall(f.env, 'preview-link', action(draft))).status, 401);
  assert.equal((await send('preview-link', { id: draft.id, version: draft.version + 1 })).status, 409);
  const issued = await send('preview-link', action(draft));
  assert.equal(issued.status, 200);
  const { link, expiresAt } = await issued.json();
  assert.equal(new Date(expiresAt).getTime(), Math.floor(Date.now() / 1000) * 1000 + 86_400_000);
  const url = new URL(link, origin);
  assert.equal(url.pathname, '/vista-previa');
  assert.equal(url.search, '');
  const token = url.hash.slice(1);
  const shell = sharedPreview.onRequestGet();
  assert.equal(shell.status, 200);
  assert.match(shell.headers.get('X-Robots-Tag'), /noindex/);
  assert.doesNotMatch(await shell.text(), /Caminata de prueba/);
  assert.equal((await redeem('')).status, 404);
  assert.equal((await redeem(token.slice(0, -1) + (token.endsWith('0') ? '1' : '0'))).status, 404);
  assert.equal((await redeem(token, { home: 'https://other.test' })).status, 404);
  assert.equal((await redeem(token, { requestOrigin: 'https://other.test' })).status, 404);
  const preview = await redeem(token);
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get('Cache-Control'), /private, no-store/);
  assert.match(preview.headers.get('Content-Security-Policy'), /img-src 'self' data:/);
  assert.equal(preview.headers.get('Referrer-Policy'), 'no-referrer');
  assert.match(await preview.text(), /Caminata de prueba/);
  assert.equal((await event.onRequestGet(context(f.env, '/eventos/sendero', { slug: 'sendero' }))).status, 404);

  const quoteShare = await serviceCall(f.env, 'preview-link', action(quote), { Authorization });
  assert.equal(quoteShare.status, 200);
  const quoteToken = new URL((await quoteShare.json()).link, origin).hash.slice(1);
  assert.match(await (await redeem(quoteToken)).text(), /Cliente privado de prueba/);

  const shareFor = ttlSeconds => serviceCall(f.env, 'preview-link', { ...action(quote), ttlSeconds }, { Authorization });
  for (const invalid of [0, -10, 0.5, '60', null, Number.MAX_SAFE_INTEGER]) {
    const rejected = await shareFor(invalid);
    assert.equal(rejected.status, 400);
    assert.ok((await rejected.json()).fields.ttlSeconds);
  }
  const seconds = 7_200;
  const custom = await shareFor(seconds);
  assert.equal(custom.status, 200);
  const customLink = await custom.json();
  const shortToken = new URL(customLink.link, origin).hash.slice(1);
  assert.equal(Date.parse(customLink.expiresAt), Math.floor(Date.now() / 1000) * 1000 + seconds * 1000);
  t.mock.timers.tick((seconds - 1) * 1000);
  assert.equal((await redeem(shortToken)).status, 200);
  t.mock.timers.tick(1000);
  assert.equal((await redeem(shortToken)).status, 404);
  assert.equal((await redeem(quoteToken)).status, 200);

  const saved = await send('save', { ...action(draft), draft: { ...liveEvent, title: 'Borrador nuevo' } });
  assert.equal(saved.status, 200);
  assert.equal((await redeem(token)).status, 404);
  t.mock.timers.tick((86_400 - seconds) * 1000);
  assert.equal((await redeem(quoteToken)).status, 404);
});

test('service API rejects browser origins, cookies, personal keys, unknown keys, and revoked keys', async () => {
  const f = fixture();
  const human = await team(f);
  const { key, digest, Authorization } = await serviceKey(f);
  const anon = await serviceCall(f.env, 'list');
  assert.equal(anon.status, 401);
  assert.match(anon.headers.get('WWW-Authenticate'), /^Bearer/);
  assert.match(anon.headers.get('Cache-Control'), /no-store/);
  assert.equal(anon.headers.has('Access-Control-Allow-Origin'), false);
  assert.equal((await serviceCall(f.env, 'list', { key }, { Cookie: human.Cookie })).status, 401);
  assert.equal((await serviceCall(f.env, 'list', {}, { Authorization: 'Bearer pmcms_' + 'de'.repeat(32) })).status, 401);
  assert.equal((await serviceCall(f.env, 'list', {}, { Authorization: 'Bearer pmcms_api_' + 'ff'.repeat(32) })).status, 401);
  assert.equal((await call(f.env, 'login', { key })).status, 401);
  assert.equal((await serviceCall(f.env, 'list', {}, { Authorization, Origin: origin })).status, 403);
  assert.equal((await serviceCall(f.env, 'list', {}, { Authorization, 'Sec-Fetch-Site': 'same-origin' })).status, 403);
  const insecure = await service.onRequest({
    ...context(f.env, '/api/v1/cms/service/list', { action: 'list' }),
    request: new Request('http://site.test/api/v1/cms/service/list', { method: 'POST', headers: { Authorization } }),
  });
  assert.equal(insecure.status, 403);
  assert.equal((await service.onRequest(context(f.env, '/api/v1/cms/service/list', { action: 'list' },
    { method: 'OPTIONS' }))).status, 405);
  assert.equal((await serviceCall(f.env, 'login', { key }, { Authorization })).status, 404);
  const allowed = await serviceCall(f.env, 'list', {}, { Authorization });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.has('Set-Cookie'), false);
  assert.equal((await allowed.json()).actor, 'API: Staff Panel');
  f.sqlite.prepare('UPDATE cms_keys SET revoked_at=? WHERE digest=?').run(Date.now(), digest);
  assert.equal((await serviceCall(f.env, 'list', {}, { Authorization })).status, 401);
});

test('preview links snapshot public event images in private storage and bind each copy to the link lifetime', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const f = fixture();
  const { Authorization } = await serviceKey(f);
  const invoke = (name, input) => serviceCall(f.env, name, input, { Authorization });
  const bytes = Uint8Array.of(255, 216, 255, 224, 42);
  const objects = new Map();
  f.env.CMS_PREVIEW_MEDIA = {
    head: async key => objects.get(key),
    list: async ({ prefix }) => ({ objects: [...objects.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) }),
    put: async (key, body, options) => {
      assert.equal(options.onlyIf.etagDoesNotMatch, '*');
      if (!objects.has(key)) objects.set(key, { bytes: body, httpMetadata: options.httpMetadata });
    },
    get: async key => {
      const object = objects.get(key);
      return object ? { body: new Response(object.bytes).body, httpMetadata: object.httpMetadata } : null;
    },
  };
  const outbound = [];
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    assert.equal(new Headers(options.headers).has('Authorization'), false);
    assert.equal(options.redirect, 'manual');
    if (url.hostname === 'cloudflare-dns.com' || url.hostname === 'dns.google') {
      const host = url.searchParams.get('name');
      if (host === 'photos.example.com' && url.hostname === 'cloudflare-dns.com') return new Response(null, { status: 503 });
      const Answer = url.searchParams.get('type') === 'AAAA' ? [] : [
        { type: 1, data: host === 'private-origin.example.com' ? '10.0.0.1' : '93.184.215.14' },
      ];
      return Response.json({ Status: 0, Answer });
    }
    outbound.push(url.hostname);
    if (url.hostname === 'photos.example.com') return Response.redirect('https://cdn.example.com/photo');
    if (url.hostname === 'cdn.example.com') return new Response(bytes);
    if (url.hostname === 'redirect.example.com') return Response.redirect('https://private-origin.example.com/photo');
    throw new Error('The importer reached an unexpected destination.');
  });

  const photo = 'https://photos.example.com/photo';
  const draft = { ...liveEvent, image: photo, sections: [{ ...liveEvent.sections[0], image: photo }] };
  const entry = await (await invoke('create', { kind: 'event', slug: 'foto-privada', draft })).json();
  const issue = () => invoke('preview-link', { ...action(entry), ttlSeconds: 7200 });
  const issued = await issue();
  assert.equal(issued.status, 200);
  assert.equal((await issue()).status, 200);
  assert.equal(objects.size, 1);
  assert.deepEqual(outbound, ['photos.example.com', 'cdn.example.com']);
  const token = new URL((await issued.json()).link, origin).hash.slice(1);
  const shared = await sharedPreview.onRequestPost(context(f.env, '/vista-previa', {}, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
  }));
  assert.equal(shared.status, 200);
  const markup = await shared.text();
  assert.doesNotMatch(markup, /photos\.example\.com/);
  const path = markup.match(/src="(\/vista-previa\/media\/[^"]+)"/)?.[1];
  assert.ok(path);
  assert.ok(!path.includes(token));
  const ticket = path.split('/').at(-1);
  const image = await previewImage.onRequestGet(context(f.env, path, { ticket }));
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('Content-Type'), 'image/jpeg');
  assert.match(image.headers.get('Cache-Control'), /private, no-store/);
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()), bytes);
  assert.equal((await previewImage.onRequestGet(context(f.env, path, { ticket: token }))).status, 404);
  assert.equal((await previewImage.onRequestGet({ ...context(f.env, path, { ticket }),
    request: new Request('https://other.test' + path) })).status, 404);

  const bad = await (await invoke('create', { kind: 'event', slug: 'foto-restringida',
    draft: { ...liveEvent, image: 'https://redirect.example.com/photo' } })).json();
  const rejected = await invoke('preview-link', action(bad));
  assert.equal(rejected.status, 422);
  assert.equal((await rejected.json()).code, 'image_import_failed');
  assert.deepEqual(outbound, ['photos.example.com', 'cdn.example.com', 'redirect.example.com']);
  t.mock.timers.tick(7_200_000);
  assert.equal((await previewImage.onRequestGet(context(f.env, path, { ticket }))).status, 404);
});

test('service API exposes the editorial lifecycle, retry lookup, and audit actor', async () => {
  const f = fixture();
  const { Authorization } = await serviceKey(f);
  const callService = (a, payload) => serviceCall(f.env, a, payload, { Authorization });
  const body = { kind: 'event', slug: 'api-test', draft: liveEvent };
  const created = await callService('create', body);
  assert.equal(created.status, 201);
  const draft = await created.json();
  assert.equal(draft.isPublished, false);
  const sameSlug = await callService('create', body);
  assert.equal(sameSlug.status, 409);
  assert.equal((await sameSlug.json()).code, 'slug_in_use');
  assert.equal((await (await callService('lookup', { kind: body.kind, slug: body.slug })).json()).id, draft.id);
  assert.deepEqual(await (await callService('open', { id: draft.id })).json(), draft);
  const saved = await (await callService('save', { ...action(draft), draft: { ...liveEvent, title: 'Nueva versión' } })).json();
  const stale = await callService('publish', action(draft));
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, 'version_conflict');
  const preview = await (await callService('preview', { id: draft.id })).json();
  assert.match(preview.markup, /Nueva versión/);
  const published = await (await callService('publish', action(saved))).json();
  assert.equal(published.link, '/eventos/api-test');
  assert.equal((await (await callService('suggest-copy-slug', { kind: body.kind, slug: body.slug })).json()).slug, 'api-test-copia');
  const withdrawn = await (await callService('unpublish', action(published))).json();
  assert.equal(withdrawn.isPublished, false);
  const activity = await (await callService('activity', { id: draft.id })).json();
  assert.deepEqual(activity.items.map(row => row.action), ['unpublish', 'publish', 'save', 'create']);
  assert.ok(activity.items.every(row => row.label === 'API: Staff Panel'));
  const proposal = await (await callService('create', {
    kind: 'proposal', slug: 'api-proposal', draft: liveProposal, publish: true,
  })).json();
  const renewed = await (await callService('rotate-link', action(proposal))).json();
  assert.match(renewed.link, /^\/presupuestos\/cms\//);
  assert.notEqual(renewed.link, proposal.link);
});

test('issuer registers only the hash of a distinct service key and marks the audit label', async () => {
  const script = new URL('../cms/key.mjs', import.meta.url);
  const path = (await import('node:url')).fileURLToPath(script);
  const lines = execFileSync(process.execPath, [path, 'issue-service', "Asistente d'Equipo"], { encoding: 'utf8' }).trim().split(/\r?\n/);
  const key = lines[0].split(': ')[1];
  assert.match(key, /^pmcms_api_[a-f0-9]{64}$/);
  const digest = await hash(key);
  assert.equal(lines[2], "INSERT INTO cms_keys(digest,label) VALUES ('" + digest + "','API: Asistente d''Equipo');");
  assert.equal(lines[2].includes(key), false);
});

test('service API returns machine-readable field paths for validation and collisions', async () => {
  const f = fixture();
  const { Authorization } = await serviceKey(f);
  const payload = { kind: 'event', slug: 'fields-test', draft: { ...liveEvent, location: '', ctaUrl: 'http://example.test' } };
  const invalid = await serviceCall(f.env, 'validate', payload, { Authorization });
  assert.equal(invalid.status, 400);
  const body = await invalid.json();
  assert.equal(body.code, 'invalid_input');
  assert.match(body.fields.ctaUrl, /HTTPS/);
  assert.match(body.fields.location, /dónde/);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM cms_entries').get().n, 0);
  const fixed = { ...payload, draft: liveEvent };
  assert.equal((await serviceCall(f.env, 'create', fixed, { Authorization })).status, 201);
  const collision = await (await serviceCall(f.env, 'create', fixed, { Authorization })).json();
  assert.equal(collision.code, 'slug_in_use');
  assert.match(collision.fields.slug, /en uso/);
});

test('no binding leaves existing site usable and CMS writes disabled', async () => {
  const response = editor.onRequestGet(context({}, '/admin/contenido'));
  assert.equal(response.status, 503);
  assert.deepEqual(await (await call({}, 'calendar')).json(), { cards: [] });
  assert.equal((await call({}, 'login')).status, 503);
});

test('only the CMS editor shell allows the two Staff Portal origins to frame it', () => {
  const { env } = fixture();
  const frameAncestors = (response) => response.headers.get('Content-Security-Policy')
    ?.split(';').map((directive) => directive.trim()).find((directive) => directive.startsWith('frame-ancestors '));

  const shell = editor.onRequestGet(context(env, '/admin/contenido'));
  assert.equal(shell.status, 200);
  assert.equal(frameAncestors(shell), 'frame-ancestors https://magico-staff-portal-dev.dev-pueblomagico.workers.dev https://admin.experienciamagico.com');
  assert.equal(shell.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(frameAncestors(editor.onRequestGet(context({}, '/admin/contenido'))), "frame-ancestors 'none'");
  assert.equal(frameAncestors(draftPreviewShell()), "frame-ancestors 'none'");
  assert.equal(frameAncestors(proposalShell()), "frame-ancestors 'none'");
});

test('session is rejected without auth, across origins, after logout and after key revocation', async () => {
  const f = fixture();
  assert.equal((await call(f.env, 'list')).status, 401);
  assert.equal((await call(f.env, 'list', {}, { Origin: 'https://other.test' })).status, 403);
  const { digest, Cookie } = await team(f);
  assert.equal((await call(f.env, 'list', {}, { Cookie })).status, 200);
  assert.equal((await call(f.env, 'logout', {}, { Cookie })).status, 200);
  assert.equal((await call(f.env, 'list', {}, { Cookie })).status, 401);
  f.sqlite.prepare('DELETE FROM cms_keys WHERE digest=?').run(digest);
  const second = await team(f);
  f.sqlite.prepare('UPDATE cms_keys SET revoked_at=? WHERE digest=?').run(Date.now(), second.digest);
  assert.equal((await call(f.env, 'list', {}, { Cookie: second.Cookie })).status, 401);
});

test('public events see published snapshots only; stale editor saves fail; publication is auditable', async () => {
  const f = fixture();
  const { Cookie } = await team(f);
  const send = (a, p) => call(f.env, a, p, { Cookie });
  const landing = () => event.onRequestGet(context(f.env, '/eventos/test', { slug: 'test' }));
  const list = async () => (await (await call(f.env, 'calendar')).json()).cards;
  const result = await send('create', { kind: 'event', slug: 'test', draft: liveEvent });
  assert.equal(result.status, 201);
  const draft = await result.json();
  assert.equal((await send('create', { kind: 'event', slug: 'test', draft: liveEvent })).status, 409);
  assert.equal((await landing()).status, 404);
  assert.deepEqual(await list(), []);
  assert.equal(api.onRequestGet().status, 405);
  assert.equal((await call(f.env, 'preview', { id: draft.id })).status, 401);
  const privatePreview = await send('preview', { id: draft.id });
  assert.match(privatePreview.headers.get('X-Robots-Tag'), /noindex/);
  assert.match((await privatePreview.json()).markup, /Caminata de prueba/);
  const published = await (await send('publish', action(draft))).json();
  assert.equal(published.link, '/eventos/test');
  const [calendarCard] = await list();
  assert.equal(calendarCard.title, liveEvent.title);
  assert.equal(calendarCard.date, '2–3 enero 2099');
  assert.equal(calendarCard.startDate, liveEvent.start);
  assert.equal(calendarCard.endDate, liveEvent.end);
  const publicPage = await landing();
  assert.match(await publicPage.text(), /rel="canonical" href="https:\/\/site\.test\/eventos\/test"/);
  const changed = await (await send('save', { ...action(published), draft: { ...liveEvent, title: 'Cambio sin publicar' } })).json();
  assert.equal(changed.hasUnpublishedChanges, true);
  assert.equal((await send('save', { ...action(published), draft: liveEvent })).status, 409);
  assert.doesNotMatch(await (await landing()).text(), /Cambio sin publicar/);
  assert.equal((await send('unpublish', action(changed))).status, 200);
  assert.deepEqual(await list(), []);
  assert.equal((await landing()).status, 404);
  const trail = await (await send('activity', action(draft))).json();
  assert.deepEqual(trail.items.map(i => i.action), ['unpublish', 'save', 'publish', 'create']);
  assert.ok(trail.items.every(i => i.label === 'Editora de prueba'));
});

test('proposal access is private, expires, and rejects replaced and withdrawn links', async () => {
  const f = fixture();
  const { Cookie } = await team(f);
  const send = (a, p) => call(f.env, a, p, { Cookie });
  const draft = await (await send('create', { kind: 'proposal', slug: 'prueba', draft: liveProposal })).json();
  const published = await (await send('publish', action(draft))).json();
  const [path, token] = published.link.split('#');
  const get = () => proposal.onRequestGet(context(f.env, path, { id: draft.id }));
  const view = (token) => proposal.onRequestPost(context(f.env, path, { id: draft.id },
    { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }));
  const shell = await get();
  assert.doesNotMatch(await shell.text(), /Cliente privado de prueba/);
  assert.match(shell.headers.get('Cache-Control'), /no-store/);
  assert.equal(shell.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal((await view('00'.repeat(32))).status, 404);
  assert.match(await (await view(token)).text(), /Cliente privado de prueba/);
  assert.match(await (await view(token)).text(), /6\.151,50/);
  const next = await (await send('rotate-link', action(published))).json();
  const nextToken = next.link.split('#')[1];
  assert.equal((await view(token)).status, 404);
  assert.equal((await view(nextToken)).status, 200);
  f.sqlite.prepare('UPDATE cms_entries SET published=json_set(published,?,?) WHERE id=?')
    .run('$.validThrough', '2000-01-01', draft.id);
  assert.equal((await view(nextToken)).status, 404);
  assert.equal((await send('unpublish', action(next))).status, 200);
  assert.equal((await view(nextToken)).status, 404);
  assert.deepEqual(await (await call(f.env, 'calendar')).json(), { cards: [] });
});

test('proposal access can switch among public, password and rotated tokens without exposing the draft', async () => {
  const f = fixture();
  const { Cookie } = await team(f);
  const { Authorization } = await serviceKey(f);
  const create = await (await call(f.env, 'create', { kind: 'proposal', slug: 'clean-proposal', draft: liveProposal }, { Cookie })).json();
  const change = (entry, mode, extra = {}) => serviceCall(f.env, 'set-proposal-access',
    { ...action(entry), mode, ...extra }, { Authorization });
  const draftPublic = await (await change(create, 'public')).json();
  const path = '/presupuestos/clean-proposal';
  const route = (payload, requestOrigin = origin, ip = '192.0.2.4') => ({
    ...context(f.env, path, { slug: 'clean-proposal' }, payload === undefined ? {} : {
      method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify(payload),
    }), next: async () => new Response('fallback', { status: 404 }),
  });
  assert.equal((await proposalBySlug.onRequestGet(route())).status, 404);
  assert.equal((await serviceCall(f.env, 'set-proposal-access', { ...action(draftPublic), mode: 'public' })).status, 401);
  const published = await (await call(f.env, 'publish', action(draftPublic), { Cookie })).json();
  assert.equal(published.link, path);
  assert.match(await (await proposalBySlug.onRequestGet(route())).text(), /Cliente privado de prueba/);
  const edited = await (await call(f.env, 'save', { ...action(published), draft: { ...liveProposal, client: 'Cambio reservado' } }, { Cookie })).json();
  assert.doesNotMatch(await (await proposalBySlug.onRequestGet(route())).text(), /Cambio reservado/);
  const tokenized = await (await change(edited, 'token')).json();
  const token = tokenized.link.split('#')[1];
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal((await change(edited, 'public')).status, 409);
  assert.doesNotMatch(await (await proposalBySlug.onRequestGet(route())).text(), /Cliente privado de prueba/);
  const originalIdContext = { ...route({ token }), params: { id: tokenized.id } };
  assert.equal((await proposal.onRequestPost(originalIdContext)).status, 200);
  const credentials = { username: 'colegio', password: 'fixture-long-password' };
  const protectedEntry = await (await change(tokenized, 'password', credentials)).json();
  assert.equal(protectedEntry.link, path);
  assert.deepEqual(protectedEntry.proposalAccess, { mode: 'password', username: 'colegio' });
  assert.doesNotMatch(JSON.stringify(protectedEntry), /fixture-long-password|digest|salt/);
  const stored = f.sqlite.prepare('SELECT proposal_access FROM cms_entries WHERE id=?').get(protectedEntry.id).proposal_access;
  assert.doesNotMatch(stored, /fixture-long-password/);
  const gate = await proposalBySlug.onRequestGet(route());
  assert.match(await gate.text(), /cms-proposal-login/);
  assert.equal((await proposalBySlug.onRequestPost(route({ token }))).status, 404);
  assert.equal((await proposalBySlug.onRequestPost(route(credentials, 'https://other.test'))).status, 404);
  assert.equal((await proposalBySlug.onRequestPost(route({ ...credentials, username: 'otra' }))).status, 404);
  assert.match(await (await proposalBySlug.onRequestPost(route(credentials))).text(), /Cliente privado de prueba/);
  for (let i = 0; i < 10; i++) {
    assert.equal((await proposalBySlug.onRequestPost(route({ ...credentials, password: 'no' }, origin, '192.0.2.5'))).status, 404);
  }
  assert.equal((await proposalBySlug.onRequestPost(route(credentials, origin, '192.0.2.5'))).status, 429);
  const renewed = await (await change(protectedEntry, 'token')).json();
  assert.notEqual(renewed.link.split('#')[1], token);
  assert.equal((await proposalBySlug.onRequestPost(route(credentials))).status, 404);
  assert.equal((await proposalBySlug.onRequestPost(route({ token }))).status, 404);
});

test('D1 audit changes are not conflicts; duplicate suggestions and draft URLs are safe', async () => {
  const f = fixture();
  const { Cookie } = await team(f);
  const send = (a, p) => call(f.env, a, p, { Cookie });
  const create = slug => send('create', { kind: 'event', slug, draft: liveEvent });
  const start = await create('original');
  assert.equal(start.status, 201);
  const original = await start.json();
  assert.equal(original.slugLocked, false);
  assert.equal((await create('original')).status, 409);
  const first = await (await send('suggest-copy-slug', { kind: 'event', slug: 'original' })).json();
  assert.equal(first.slug, 'original-copia');
  const copy = await (await create(first.slug)).json();
  const second = await (await send('suggest-copy-slug', { kind: 'event', slug: 'original' })).json();
  assert.equal(second.slug, 'original-copia-2');
  const collision = await send('save', { ...action(copy), slug: 'original', draft: liveEvent });
  assert.equal(collision.status, 409);
  assert.match((await collision.json()).error, /ya está en uso/);
  const renamed = await (await send('save', { ...action(copy), slug: 'nueva-url', draft: liveEvent })).json();
  assert.equal(renamed.slug, 'nueva-url');
  const stale = await send('save', { ...action(copy), slug: 'otra-url', draft: liveEvent });
  assert.equal(stale.status, 409);
  assert.match((await stale.json()).error, /Otra persona cambió/);
  const published = await (await send('publish', action(renamed))).json();
  assert.equal(published.slugLocked, true);
  const withdrawn = await (await send('unpublish', action(published))).json();
  assert.equal(withdrawn.slugLocked, true);
  const reopened = await (await send('open', { id: copy.id })).json();
  assert.equal(reopened.slugLocked, true);
  assert.equal((await send('save', { ...action(reopened), slug: 'no-romper-enlace', draft: liveEvent })).status, 400);
});

test('publishing validates the current form before writing new or existing entries', async () => {
  const f = fixture();
  const { Cookie } = await team(f);
  const send = (a, p) => call(f.env, a, p, { Cookie });
  const invalid = { ...liveEvent, location: '' };
  const newEvent = await send('create', { kind: 'event', slug: 'checked', draft: invalid, publish: true });
  assert.equal(newEvent.status, 400);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM cms_entries').get().n, 0);
  const created = await (await send('create', { kind: 'event', slug: 'checked', draft: liveEvent })).json();
  assert.equal((await send('publish', { ...action(created), slug: 'renamed', draft: invalid })).status, 400);
  const untouched = await (await send('open', { id: created.id })).json();
  assert.equal(untouched.version, created.version);
  assert.equal(untouched.slug, 'checked');
  assert.equal(untouched.isPublished, false);
  const published = await (await send('publish', { ...action(created), slug: 'renamed', draft: liveEvent })).json();
  assert.equal(published.link, '/eventos/renamed');
  const direct = await (await send('create', { kind: 'event', slug: 'directo', draft: liveEvent, publish: true })).json();
  assert.equal(direct.link, '/eventos/directo');
  assert.equal(direct.slugLocked, true);
});

test('two simultaneous saves of the same version produce one real conflict', async () => {
  const f = fixture();
  const { Cookie } = await team(f);
  const send = (a, p) => call(f.env, a, p, { Cookie });
  const entry = await (await send('create', { kind: 'event', slug: 'simultaneo', draft: liveEvent })).json();
  const saves = await Promise.all(['Uno', 'Dos'].map(title =>
    send('save', { ...action(entry), draft: { ...liveEvent, title } })));
  assert.deepEqual(saves.map(r => r.status).sort(), [200, 409]);
  const opened = await (await send('open', { id: entry.id })).json();
  assert.equal(opened.version, entry.version + 1);
});

test('invalid content cannot publish; no raw HTML, mixed currencies or unsafe URLs', async () => {
  assert.throws(() => normalize('event', { ...liveEvent, start: '2026-02-31' }), /fecha inválida/);
  assert.throws(() => normalize('event', { ...liveEvent, ctaUrl: 'javascript:alert(1)' }), /HTTPS/);
  assert.throws(() => normalize('proposal', { ...liveProposal, image: 'https://example.test/foo.jpg' }), /uploads/);
  assert.throws(() => normalize('proposal', { ...liveProposal, currency: 'BTC' }), /ARS o USD/);
  assert.throws(() => publishable(normalize('proposal', liveProposal), '2099-02-01'),
    error => /vigencia/.test(error.fields?.validThrough ?? ''));
  assert.equal(totalMinor(normalize('proposal', liveProposal)), 615150);
  const f = fixture();
  const { Cookie } = await team(f);
  const draft = await (await call(f.env, 'create', { kind: 'event', slug: 'escape', draft: {
    ...liveEvent, intro: '<p>texto</p>',
  } }, { Cookie })).json();
  assert.equal((await call(f.env, 'publish', action(draft), { Cookie })).status, 200);
  const rendered = await event.onRequestGet(context(f.env, '/eventos/escape', { slug: 'escape' }));
  assert.match(await rendered.text(), /&lt;p&gt;texto&lt;\/p&gt;/);
});

test('validation reports all fields by name and row without changing editorial data', async () => {
  const f = fixture();
  const { Cookie } = await team(f);
  const check = (input) => call(f.env, 'validate', input, { Cookie });
  const eventResponse = await check({ kind: 'event', slug: 'camino', draft: {
    title: '', intro: 'Introducción', start: '2099-02-10', end: '2099-02-09',
    ctaUrl: 'http://example.test/form', sections: [{ title: 'Programa', image: '/uploads/mapa.webp' }, {}],
  } });
  assert.equal(eventResponse.status, 400);
  const { fields: eventFields } = await eventResponse.json();
  assert.deepEqual(Object.keys(eventFields).sort(),
    ['ctaLabel', 'ctaUrl', 'end', 'image', 'location', 'sections.0.alt', 'sections.1.text', 'sections.1.title', 'title']);
  assert.match(eventFields.ctaUrl, /HTTPS/);
  const proposal = await check({ kind: 'proposal', slug: 'presupuesto', draft: {
    ...liveProposal, validThrough: '2001-01-01',
    lines: [{ label: 'Estadía', quantity: 0, amountMinor: null }, { label: '', quantity: 1, amountMinor: 0 }],
  } });
  assert.equal(proposal.status, 400);
  const { fields: proposalFields } = await proposal.json();
  assert.deepEqual(Object.keys(proposalFields).sort(),
    ['lines.0.amountMinor', 'lines.0.quantity', 'lines.1.label', 'validThrough']);
  assert.equal((await check({ kind: 'event', slug: 'URL Inválida', draft: liveEvent })).status, 400);
  const collision = { kind: 'event', slug: 'camino', draft: liveEvent };
  assert.equal((await check(collision)).status, 200);
  assert.equal(f.sqlite.prepare('SELECT count(*) AS count FROM cms_entries').get().count, 0);
  assert.equal((await call(f.env, 'create', collision, { Cookie })).status, 201);
  const duplicate = await call(f.env, 'create', collision, { Cookie });
  assert.equal(duplicate.status, 409);
  assert.match((await duplicate.json()).fields.slug, /ya está en uso/);
});

test('login rate-limit uses an atomic counter and rejects additional attempts', async () => {
  const f = fixture();
  for (let i = 1; i <= 16; i++) {
    const r = await call(f.env, 'login', { key: 'pmcms_' + 'ff'.repeat(32) }, { 'CF-Connecting-IP': '192.0.2.1' });
    assert.equal(r.status, i === 16 ? 429 : 401);
  }
});

const composedQuote = {
  title: 'Encuentro del equipo', intro: 'Una experiencia en las sierras.', client: 'Grupo de prueba',
  currency: 'ARS', validThrough: '2099-04-01', terms: 'Fechas sujetas a coordinación.',
  image: '/uploads/refu.webp', alt: 'Eco-refugio',
  composer: {
    preset: 'corporate', status: 'firm', linkExpiresOn: '2099-04-15',
    options: [
      { id: 'noche', title: 'Una noche', duration: '2 días', pricing: { mode: 'per_person', amountMinor: 1250000, quantity: 18, advanceMinor: 4000000 },
        scope: { included: ['Cena y estadía'], excluded: ['Transporte'], optional: ['Caminata guiada'] },
        itinerary: [{ title: 'Primer día', text: 'Llegada y merienda.' }] },
      { id: 'dos-noches', title: 'Dos noches', duration: '3 días', recommended: true, pricing: { mode: 'group', amountMinor: 34500000 } },
    ],
    blocks: [{ id: 'espacios', type: 'gallery', title: 'El lugar', items: [{ src: '/uploads/domos_2.jpg', alt: 'Domos de Pueblo Mágico', caption: 'Vista del predio' }] }],
    contact: { label: 'Coordinar el encuentro', href: 'https://wa.me/54912345' },
  },
};

test('proposal schema and composed quote work end-to-end through the service API', async () => {
  const f = fixture();
  const { Authorization } = await serviceKey(f);
  const invoke = (name, body = {}) => serviceCall(f.env, name, body, { Authorization });
  assert.equal((await serviceCall(f.env, 'proposal-schema')).status, 401);
  const schema = await (await invoke('proposal-schema')).json();
  assert.equal(schema.revision, 6);
  assert.deepEqual(schema.draftSchema.properties.composer.properties.servicesLayout.enum, ['per_offer', 'below_offers']);
  const textBlock = schema.draftSchema.properties.composer.properties.blocks.items.oneOf.find(block => block.properties.type.const === 'text');
  assert.deepEqual(textBlock.properties.textAlign.enum, ['start', 'center']);
  assert.deepEqual(Object.keys(schema.presets), ['retreat', 'corporate', 'aula-verde-school', 'aula-verde-empresa', 'retreat-default', 'retreat-premium']);
  assert.match(schema.draftSchema.$schema, /2020-12/);
  const body = { kind: 'proposal', slug: 'cotizacion-prueba', draft: composedQuote };
  const totals = [
    { id: 'noche', totalMinor: 22500000, balanceMinor: 18500000 },
    { id: 'dos-noches', totalMinor: 34500000, balanceMinor: null },
  ];
  const validation = await invoke('validate', body);
  assert.equal(validation.status, 200);
  assert.deepEqual(await validation.json(), { ok: true, quoteTotals: totals });
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM cms_entries').get().n, 0);
  const created = await invoke('create', body);
  assert.equal(created.status, 201);
  const draft = await created.json();
  assert.deepEqual(draft.quoteTotals, totals);
  const preview = await (await invoke('preview', { id: draft.id })).json();
  assert.match(preview.markup, /Comparación de opciones/);
  assert.match(preview.markup, /Seña a cuenta/);
  assert.match(preview.markup, /185\.000,00/);
  assert.match(preview.markup, /Domos de Pueblo Mágico/);
  assert.match(preview.markup, /id="opcion-noche"/);
  const published = await (await invoke('publish', action(draft))).json();
  const link = new URL(published.link, origin);
  const open = async (token, method = 'POST') => (method === 'POST' ? proposal.onRequestPost : proposal.onRequestGet)(
    context(f.env, link.pathname, { id: published.id }, method === 'POST' ? {
      method, headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
    } : {}));
  const shell = await open('', 'GET');
  assert.doesNotMatch(await shell.text(), /Grupo de prueba/);
  assert.equal((await open('')).status, 404);
  const page = await open(link.hash.slice(1));
  assert.equal(page.status, 200);
  assert.match(page.headers.get('Cache-Control'), /no-store/);
  assert.match(await page.text(), /Encuentro del equipo/);
  const later = await (await invoke('save', { ...action(published), draft: { ...composedQuote, title: 'Cambios no publicados' } })).json();
  assert.doesNotMatch(await (await open(link.hash.slice(1))).text(), /Cambios no publicados/);
  const rotated = await (await invoke('rotate-link', action(later))).json();
  assert.equal((await open(link.hash.slice(1))).status, 404);
  const token = new URL(rotated.link, origin).hash.slice(1);
  assert.equal((await open(token)).status, 200);
  const row = f.sqlite.prepare('SELECT published FROM cms_entries WHERE id=?').get(published.id);
  const snapshot = JSON.parse(row.published);
  snapshot.validThrough = '2000-01-01';
  f.sqlite.prepare('UPDATE cms_entries SET published=? WHERE id=?').run(JSON.stringify(snapshot), published.id);
  assert.match(await (await open(token)).text(), /Vigencia comercial vencida/);
  snapshot.composer.linkExpiresOn = '2000-01-01';
  f.sqlite.prepare('UPDATE cms_entries SET published=? WHERE id=?').run(JSON.stringify(snapshot), published.id);
  assert.equal((await open(token)).status, 404);
});

test('Aula Verde renders a branded private proposal with an open itinerary', async () => {
  const f = fixture();
  const { Authorization } = await serviceKey(f);
  const invoke = (name, body) => serviceCall(f.env, name, body, { Authorization });
  const draft = await (await invoke('create', { kind: 'proposal', slug: 'british-aires', draft: {
    ...composedQuote, title: 'Aula Verde para British Aires', client: 'British Aires', image: '/uploads/domos_2.jpg',
    dates: 'Agosto de 2027 · fechas a confirmar', guests: '50 estudiantes y 15 adultos acompañantes',
    terms: 'Adultos acompañantes bonificados al 100%. Presupuesto válido por 15 días desde su fecha de emisión.',
    composer: { ...composedQuote.composer, preset: 'aula-verde-empresa', status: 'preliminary',
      blocks: [{ id: 'vigencia', type: 'text', title: 'Vigencia', body: 'Válido por 15 días.', textAlign: 'center' }], options: [{
      id: 'explorar-y-convivir', title: 'Explorar y convivir', duration: '4 días · 3 noches',
      pricing: { mode: 'per_person', amountMinor: 45_000_000, quantity: 50 },
      scope: { included: ['Alojamiento'], excluded: ['Transporte'] },
      itinerary: ['Llegar', 'Trekking guiado en inglés', 'Aprender', 'Regresar'].map(title => ({ title, text: title })),
    }, {
      id: 'investigar-y-crear', title: 'Investigar y crear', duration: '5 días · 4 noches',
      pricing: { mode: 'per_person', amountMinor: 54_000_000, quantity: 50, advanceMinor: 100_000_000 },
      scope: { included: ['Alojamiento', 'Jornada adicional de investigación'], excluded: ['Transporte'], optional: ['Observación astronómica'] },
      itinerary: ['Llegar', 'Trekking guiado en inglés', 'Investigar', 'Crear', 'Regresar'].map(title => ({ title, text: title })),
    }] },
  } })).json();
  assert.equal(draft.isPublished, false);
  assert.deepEqual(draft.quoteTotals.map(option => option.totalMinor), [2_250_000_000, 2_700_000_000]);
  const preview = await (await invoke('preview', { id: draft.id })).json();
  assert.match(preview.markup, /<header class="av-header">.*<nav aria-label="Secciones de la propuesta">/s);
  assert.match(preview.markup, /<section id="inicio" class="av-hero">/);
  assert.match(preview.markup, /<div class="av-facts".*4 días · 3 noches.*50 estudiantes/s);
  assert.match(preview.markup, /<section id="itinerario".*id="jornadas-1".*Trekking guiado en inglés.*id="jornadas-2".*Trekking guiado en inglés/s);
  assert.doesNotMatch(preview.markup, /<summary>Ver itinerario/);
  assert.match(preview.markup, /450\.000/);
  assert.match(preview.markup, /540\.000/);
  assert.match(preview.markup, /Seña a cuenta: ARS 1\.000\.000 · Saldo: ARS 26\.000\.000/);
  const cards = /<div class="av-rate-grid">(.*?)<div class="quote-services-below">/s.exec(preview.markup)[1];
  assert.doesNotMatch(cards, /<h4>(Incluye|No incluye)<\/h4>/);
  assert.match(preview.markup, /class="quote-services-below".*En todas las opciones.*Incluye.*Alojamiento.*No incluye.*Transporte.*Investigar y crear.*Jornada adicional de investigación/s);
  assert.match(preview.markup, /Opcionales.*Observación astronómica/s);
  assert.match(preview.markup, /Adultos acompañantes bonificados al 100%/);
  assert.match(preview.markup, /15 días desde su fecha de emisión/);
  assert.match(preview.markup, /<footer class="av-footer">.*Aula Verde × British Aires/s);
  const previewLink = await (await invoke('preview-link', { id: draft.id, version: draft.version })).json();
  const shared = await sharedPreview.onRequestPost(context(f.env, '/vista-previa', {}, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: new URL(previewLink.link, origin).hash.slice(1) }),
  }));
  assert.equal(shared.status, 200);
  const markup = await shared.text();
  assert.match(markup, /<title>Aula Verde para British Aires · Pueblo Mágico<\/title>/);
  assert.match(markup, /href="about:srcdoc#itinerario"/);
  assert.match(markup, /id="elegir-jornadas-1" aria-controls="jornadas-1" checked><label[^>]*>Programa A/);
  assert.match(markup, /id="elegir-jornadas-2" aria-controls="jornadas-2"><label[^>]*>Programa B/);
  assert.doesNotMatch(markup, /href="(?:about:srcdoc)?#jornadas-/);
  assert.match(markup, /id="vigencia"><div class="quote-text-centered"><h2>Vigencia<\/h2>/);
  assert.match(markup, /noindex,nofollow,noarchive,nosnippet/);
  const proposalRoute = (slug, token) => ({
    ...context(f.env, '/presupuestos/' + slug, { slug }, token === undefined ? {} : {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
    }),
    next: async () => new Response('static fallback'),
  });
  assert.equal(await (await proposalBySlug.onRequestGet(proposalRoute('british-aires'))).text(), 'static fallback');
  assert.equal(await (await proposalBySlug.onRequestGet(proposalRoute('aulas-verdes-360-travel'))).text(), 'static fallback');
  const released = await (await invoke('publish', action(draft))).json();
  const sharedLink = new URL(released.link, origin);
  assert.equal(sharedLink.pathname, '/presupuestos/british-aires');
  const shell = await proposalBySlug.onRequestGet(proposalRoute('british-aires'));
  assert.match(shell.headers.get('Content-Security-Policy'), /; font-src 'self';/);
  assert.doesNotMatch(await shell.text(), /British Aires/);
  assert.equal((await proposalBySlug.onRequestPost(proposalRoute('british-aires', 'invalid'))).status, 404);
  const redeemed = await proposalBySlug.onRequestPost(proposalRoute('british-aires', sharedLink.hash.slice(1)));
  assert.equal(redeemed.status, 200);
  assert.match(redeemed.headers.get('Content-Security-Policy'), /; font-src 'self';/);
  assert.match(await redeemed.text(), /Aula Verde × British Aires/);

  const inCards = await invoke('save', { ...action(released), slug: released.slug,
    draft: { ...draft.draft, composer: { ...draft.draft.composer, servicesLayout: 'per_offer' } } });
  assert.equal(inCards.status, 200);
  assert.equal((await inCards.json()).draft.composer.servicesLayout, 'per_offer');
  const inCardsPreview = await (await invoke('preview', { id: draft.id })).json();
  assert.doesNotMatch(inCardsPreview.markup, /class="quote-services-below"/);
  assert.equal((inCardsPreview.markup.match(/<h4>Incluye<\/h4>/g) ?? []).length, 2);
  assert.equal((inCardsPreview.markup.match(/<h4>No incluye<\/h4>/g) ?? []).length, 2);
});

test('proposal options reject invalid prices, duplicate anchors and remote private media; preliminary can leave price pending', async () => {
  const f = fixture();
  const { Authorization } = await serviceKey(f);
  const invalid = structuredClone(composedQuote);
  invalid.composer.options[1].id = 'noche';
  invalid.composer.options[0].pricing.advanceMinor = 30000000;
  invalid.composer.options[1].pricing = { mode: 'pending' };
  invalid.composer.blocks[0].items[0].src = 'https://images.example.test/p.jpg';
  const response = await serviceCall(f.env, 'validate', { kind: 'proposal', slug: 'invalid', draft: invalid }, { Authorization });
  const { fields } = await response.json();
  assert.equal(response.status, 400);
  for (const path of ['composer.options.0.id','composer.options.1.id','composer.options.0.pricing.advanceMinor','composer.options.1.pricing.mode','composer.blocks.0.items.0.src']) {
    assert.ok(fields[path], path);
  }
  const pending = structuredClone(composedQuote);
  pending.validThrough = '';
  pending.composer.status = 'preliminary';
  pending.composer.preset = 'retreat';
  pending.composer.options = [{ id: 'propuesta', title: 'A coordinar', pricing: { mode: 'pending' } }];
  const valid = await serviceCall(f.env, 'validate', { kind: 'proposal', slug: 'pending', draft: pending }, { Authorization });
  assert.equal(valid.status, 200);
  assert.deepEqual((await valid.json()).quoteTotals, [{ id: 'propuesta', totalMinor: null, balanceMinor: null }]);
});
