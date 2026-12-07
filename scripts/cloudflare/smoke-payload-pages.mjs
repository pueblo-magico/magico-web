import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { websiteCookieName } from '../../functions/_lib/websiteAuthCookies.ts';
import { sealWebsiteValue } from '../../functions/_lib/websiteAuthCrypto.ts';
import { cmsIdentity } from '../../cms/identity.ts';
import { sharedEditorPilot } from '../../cms/payload-shared-paths.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const stage = resolve(process.argv[2]);
const wrangler = resolve(root, 'payload-cms/node_modules/wrangler/bin/wrangler.js');
const origin = 'http://127.0.0.1:3127';
const issuer = 'https://auth.example.test';
const editorSubject = 'editora-compartida';
const editorDigest = 'oidc:' + createHash('sha256').update(cmsIdentity(issuer, editorSubject)).digest('hex');
const persist = '.wrangler/smoke';
const compatibilityDate = '2026-11-10';
const databases = ['PAYLOAD_D1', 'CMS_DB'].map((binding, i) => ({
  binding, database_name: binding, database_id: '00000000-0000-4000-8000-00000000010' + i,
}));
const configFile = 'smoke-databases.json';
await writeFile(resolve(stage, configFile), JSON.stringify({ name: 'pueblo-payload-pages-smoke',
  compatibility_date: compatibilityDate, d1_databases: databases }));

// Use the same Payload schema and Website migrations as the isolated DEV databases.
const initial = await readFile(resolve(root, 'payload-cms/src/migrations/20261207_122419_first_installation.ts'), 'utf8');
const up = initial.split('export async function down(')[0];
const statements = [...up.matchAll(/await db\.run\(sql`((?:\\`|[^`])*)`\)/g)].map(item => item[1].replaceAll('\\`', '`'));
assert.ok(statements.length > 0);
assert.equal(statements.length, [...up.matchAll(/await db\.run/g)].length);
await writeFile(resolve(stage, 'smoke-payload-schema.sql'), statements.join('\n') + `
INSERT INTO users (name, email, role, active, oidc_issuer, oidc_subject)
  VALUES ('Editora compartida', 'editora@example.test', 'editor', 1, '${issuer}', '${editorSubject}');
`);
await writeFile(resolve(stage, 'smoke-cms-schema.sql'), await readFile(resolve(root, 'cms/migrations/0001_editorial.sql'), 'utf8')
  + '\n' + await readFile(resolve(root, 'cms/migrations/0002_proposal_access.sql'), 'utf8') + `
INSERT INTO cms_keys (digest, label) VALUES ('${editorDigest}', 'Editora compartida');
`);
await writeFile(resolve(stage, 'functions/__payload-smoke-request.js'), `
export function onRequest() {
  const options = { cache: 'no-store' };
  new Request('https://example.test', options);
  return Response.json(options);
}
`);
// This fixture forwards into the real middleware with the exact pilot Host.
// The test runner and both database bindings stay on loopback.
await mkdir(resolve(stage, 'functions/__payload-shared-smoke'), { recursive: true });
await writeFile(resolve(stage, 'functions/__payload-shared-smoke/[[path]].js'), `
import { onRequest as payload } from '../../payload-cms/cloudflare-pages/middleware.mjs';
export function onRequest(context) {
  const url = new URL(context.request.url);
  const origin = ${JSON.stringify(sharedEditorPilot)};
  const target = new URL(url.pathname.replace('/__payload-shared-smoke/', '/payload-dev/') + url.search, origin);
  const headers = new Headers(context.request.headers);
  headers.set('Host', target.host);
  const request = new Request(target, new Request(context.request, { headers }));
  return payload({ ...context, request, env: { ...context.env, PAYLOAD_ORIGIN: origin,
    WEBSITE_BASE_URL: origin, CMS_AUTH_ORIGIN: origin, CMS_PAYLOAD_SHARED_EDITOR_ENABLED: 'true', CMS_PAYLOAD_BUILDER_ENABLED: 'true',
    PAYLOAD_STAFF_API_ENABLED: 'true', PAYLOAD_STAFF_SERVICE_KEY: 'fixture-only-draft-service-key-not-live' } });
}
`);
for (const [binding, file] of [['PAYLOAD_D1', 'smoke-payload-schema.sql'], ['CMS_DB', 'smoke-cms-schema.sql']]) {
  const result = spawnSync(process.execPath, [wrangler, 'd1', 'execute', binding, '--local', '--config', configFile,
    '--persist-to', persist, '--file', file], { cwd: stage, encoding: 'utf8', timeout: 30_000 });
  assert.equal(result.status, 0, result.error?.message ?? result.stderr);
}

const processArgs = [wrangler, 'pages', 'dev', 'dist', '--compatibility-date', compatibilityDate,
  '--compatibility-flag', 'nodejs_compat', '--ip', '127.0.0.1', '--port', '3127', '--persist-to', persist,
  ...databases.flatMap(({ binding, database_id }) => ['--d1', binding + '=' + database_id]),
  '--r2', 'PAYLOAD_R2=smoke-payload-media'];
const bindings = {
  CMS_PAYLOAD_DEV_ENABLED: 'true', CMS_LINK_SECRET: 'a'.repeat(64), PAYLOAD_ORIGIN: origin,
  WEBSITE_BASE_URL: origin, MAGICO_AUTH_ISSUER: issuer, MAGICO_AUTH_CLIENT_ID: 'local-shared-website-client',
  WEBSITE_SESSION_SECRET: 'local-website-session-secret-fixture-only',
  PAYLOAD_SECRET: 'local-payload-editorial-secret-fixture-only',
  PAYLOAD_AUTH_SESSION_SECRET: 'local-payload-session-secret-fixture-only',
};
const server = spawn(process.execPath, [...processArgs,
  ...Object.entries(bindings).flatMap(([key, value]) => ['--binding', key + '=' + value])], { cwd: stage });
let output = '';
for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { output = (output + chunk).slice(-12_000); });
try {
  for (let i = 0; i < 60; i++) {
    assert.equal(server.exitCode, null, output);
    if (output.includes('Ready on ')) break;
    await pause(1000);
  }
  const request = (path, options) => fetch(origin + path, { signal: AbortSignal.timeout(15_000), ...options });
  assert.equal((await request('/admin/contenido')).status, 200);
  const websiteRequestOptions = async () => (await request('/__payload-smoke-request')).json();
  assert.deepEqual(await websiteRequestOptions(), { cache: 'no-store' });
  for (const path of ['/payload-dev/admin', '/payload-dev/admin/collections/experiences']) {
    const entry = await request(path, { redirect: 'manual' });
    assert.equal(entry.status, 303, path);
    assert.equal(entry.headers.get('location'), '/payload-dev/admin/login');
  }
  const admin = await request('/payload-dev/admin/login');
  const html = await admin.text();
  assert.equal(admin.status, 200);
  assert.match(html, /\/payload-dev\/api\/v1\/auth\/login/);
  assert.deepEqual(await websiteRequestOptions(), { cache: 'no-store' });
  const transaction = { codeVerifier: 'fixture-verifier', createdAt: Math.floor(Date.now() / 1_000),
    nonce: 'fixture-nonce', state: 'payload-fixture-state' };
  const payloadCookie = websiteCookieName('transaction', new URL(origin), 'magico_payload') + '='
    + await sealWebsiteValue(transaction, bindings.PAYLOAD_AUTH_SESSION_SECRET);
  const websiteCookie = websiteCookieName('transaction', new URL(origin)) + '='
    + await sealWebsiteValue({ ...transaction, state: 'website-fixture-state' }, bindings.WEBSITE_SESSION_SECRET);
  const callback = state => request('/api/v1/auth/callback?' + new URLSearchParams({ state, error: 'access_denied' }), {
    redirect: 'manual', headers: { Cookie: payloadCookie + '; ' + websiteCookie },
  });
  const payloadCallback = await callback(transaction.state);
  assert.equal(payloadCallback.status, 303);
  assert.equal(payloadCallback.headers.get('location'), '/payload-dev/admin/login?acceso=error');
  assert.equal((await callback('website-fixture-state')).status, 401);
  assert.equal((await request('/payload-dev/api/v1/auth/callback')).status, 404);
  const asset = html.match(/\/payload-dev\/_next\/static\/[^" ]+\.(?:js|css)/)?.[0];
  assert.ok(asset);
  assert.equal((await request(asset)).status, 200, asset);
  const shared = '/__payload-shared-smoke';
  const editorSession = { subject: editorSubject, issuer, displayName: 'Editora compartida',
    email: 'editora@example.test', expiresAt: Math.floor(Date.now() / 1000) + 900 };
  const editorCookie = websiteCookieName('session', new URL(sharedEditorPilot), 'magico_payload') + '='
    + await sealWebsiteValue(editorSession, bindings.PAYLOAD_AUTH_SESSION_SECRET);
  const sharedHeaders = { Cookie: editorCookie, Origin: sharedEditorPilot, 'Content-Type': 'application/json' };
  const sharedScreen = '/admin/contenido-compartido';
  assert.equal((await request('/payload-dev' + sharedScreen)).status, 404);
  const signedInAdmin = await request(shared + '/admin', { headers: sharedHeaders, redirect: 'manual' });
  assert.equal(signedInAdmin.status, 200);
  assert.match(await signedInAdmin.text(), /Contenido compartido/);
  const sharedShell = await request(shared + sharedScreen, { headers: sharedHeaders, redirect: 'manual' });
  assert.equal(sharedShell.status, 200, await sharedShell.clone().text());
  assert.match(await sharedShell.text(), /Contenido compartido.*data-can-publish="false"/s);
  const sharedList = await request(shared + '/api/v1/shared-cms/list', {
    method: 'POST', headers: sharedHeaders, body: '{}',
  });
  assert.equal(sharedList.status, 200, await sharedList.clone().text());
  assert.equal((await sharedList.json()).actor, 'Editora compartida');
  const layoutShell = await request(shared + '/admin/constructor', { headers: sharedHeaders, redirect: 'manual' });
  assert.equal(layoutShell.status, 200, await layoutShell.clone().text());
  assert.match(await layoutShell.text(), /Constructor de páginas/);
  assert.equal((await request(shared + '/admin/constructor', { redirect: 'manual' })).status, 303);
  assert.equal((await request('/payload-dev/admin/constructor', { redirect: 'manual' })).status, 404);
  const builder = (action, input) => request(shared + '/api/v1/shared-cms/' + action, {
    method: 'POST', headers: sharedHeaders, body: JSON.stringify(input),
  });
  for (const [recipe, heading, kind] of [['raiz-sonora', 'RAÍZ', 'event'], ['huella-sonora', 'HUELLA SONORA', 'event'],
    ['retiro-estandar', 'Jorgelina Asís', 'proposal']]) {
    const created = await builder('layout-create', { recipe, slug: 'test-' + recipe });
    assert.equal(created.status, 201, await created.clone().text());
    const entry = await created.json();
    assert.equal(entry.kind, kind);
    assert.equal(entry.isPublished, false);
    assert.ok(entry.draft.pageLayout.sections.every(section => section.type === 'section'));
    const previewPath = shared + '/admin/constructor-preview/' + entry.id;
    const preview = await request(previewPath, { headers: sharedHeaders });
    assert.equal(preview.status, 200);
    assert.match(preview.headers.get('x-robots-tag'), /noindex/);
    assert.match(await preview.text(), new RegExp(heading));
    assert.equal((await request(previewPath, { redirect: 'manual' })).status, 303);
    const layout = structuredClone(entry.draft.pageLayout);
    layout.sections.push({ id: 'new-section', type: 'section', props: {}, children: [
      { id: 'new-grid', type: 'grid', props: { columns: '2' }, children: [
        { id: 'new-card', type: 'card', props: { title: 'Una tarjeta' }, children: [
          { id: 'new-text', type: 'richText', props: { text: 'Cambio local en el árbol' } },
          { id: 'new-video', type: 'video', props: { url: 'https://youtu.be/dQw4w9WgXcQ' } },
        ] },
      ] },
    ] });
    const saved = await builder('layout-save', { id: entry.id, version: entry.version, layout });
    assert.equal(saved.status, 200, await saved.clone().text());
    const edited = await saved.json();
    assert.equal(edited.version, entry.version + 1);
    assert.deepEqual((await (await builder('open', { id: entry.id })).json()).draft, edited.draft);
    assert.equal((await builder('layout-save', { id: entry.id, version: entry.version, layout })).status, 409);
    const html = await (await request(previewPath, { headers: sharedHeaders })).text();
    assert.match(html, /Cambio local en el árbol/);
    assert.match(html, /www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
    const { pageLayout, ...legacyDraft } = edited.draft;
    const sharedSaved = await builder('save', { id: entry.id, version: edited.version, draft: { ...legacyDraft, intro: 'Texto del editor compartido' } });
    assert.equal(sharedSaved.status, 200, await sharedSaved.clone().text());
    assert.deepEqual((await sharedSaved.json()).draft.pageLayout, pageLayout);
    assert.equal((await request('/eventos/test-' + recipe)).status, 404);
  }
  const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3W0AAAAASUVORK5CYII=', 'base64');
  const uploaded = await request(shared + '/api/v1/shared-cms/layout-upload', { method: 'POST', headers: sharedHeaders, body: tinyPng });
  assert.equal(uploaded.status, 201, await uploaded.clone().text());
  const mediaPath = (await uploaded.json()).src.replace('/payload-dev', shared);
  const mediaResponse = await request(mediaPath, { headers: sharedHeaders });
  assert.equal(mediaResponse.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await mediaResponse.arrayBuffer()), tinyPng);
  assert.equal((await request(mediaPath, { redirect: 'manual' })).status, 303);
  assert.equal((await request(shared + '/api/v1/shared-editor-grant', { headers: sharedHeaders })).status, 404);
  const feed = await request('/payload-dev/api/v1/published/events?installation=pueblo-magico&prefix=payload-dev-rehearsal-01-&limit=100');
  const published = await feed.json();
  assert.equal(feed.status, 200, JSON.stringify(published));
  assert.deepEqual(published, { version: 1, installation: 'pueblo-magico', next: null, items: [] });
  for (const basePath of ['', '/payload-dev']) {
    const calendar = await request(basePath + '/api/v1/cms/calendar', { method: 'POST', headers: { Origin: origin } });
    const cards = await calendar.json();
    assert.equal(calendar.status, 200, JSON.stringify(cards));
    assert.deepEqual(cards, { cards: [] });
  }
  const preview = await request('/payload-dev/vista-previa/proposals/1');
  assert.equal(preview.status, 404);
  assert.match(preview.headers.get('X-Robots-Tag') ?? '', /noindex/);
  const staffApi = await request('/payload-dev/api/v1/payload/editorial/open', { method: 'POST' });
  assert.equal(staffApi.status, 404);
  assert.deepEqual(await staffApi.json(), { error: 'payload_entry_not_found' });
  assert.equal((await request('/payload-dev/vista-previa')).status, 404);
  const staffPilotApi = await request(shared + '/api/v1/payload/editorial/open', { method: 'POST' });
  assert.equal(staffPilotApi.status, 403);
  assert.deepEqual(await staffPilotApi.json(), { error: 'staff_editor_required' });
  const staffPilotPreview = await request(shared + '/vista-previa');
  assert.equal(staffPilotPreview.status, 200);
  assert.match(await staffPilotPreview.text(), /Vista previa de Payload/);
  console.log('Verified both CMSes, namespaced assets, published feed, calendars, and private previews on one Pages origin.');
} catch (error) {
  console.error(output);
  throw error;
} finally {
  if (server.exitCode === null) {
    server.kill();
    await Promise.race([once(server, 'exit'), pause(3000)]);
  }
}
