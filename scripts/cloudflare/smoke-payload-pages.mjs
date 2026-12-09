import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { websiteCookieName } from '../../functions/_lib/websiteAuthCookies.ts';
import { sealWebsiteValue } from '../../functions/_lib/websiteAuthCrypto.ts';
import { cmsIdentity } from '../../cms/identity.ts';
import { layoutStaffApi, sharedEditorPilot } from '../../cms/payload-shared-paths.ts';
import { huellaPilotSeed } from './huella-pilot-fixture.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const stage = resolve(process.argv[2]);
const wrangler = resolve(root, 'payload-cms/node_modules/wrangler/bin/wrangler.js');
const origin = 'http://127.0.0.1:3127';
const issuer = 'https://auth.example.test';
const editorSubject = 'editora-compartida';
const publisherSubject = 'publicadora-payload';
const editorDigest = 'oidc:' + createHash('sha256').update(cmsIdentity(issuer, editorSubject)).digest('hex');
const staffKey = 'fixture-only-draft-service-key-not-live';
const layoutSigning = generateKeyPairSync('ed25519');
const layoutPublicKey = layoutSigning.publicKey.export({ format: 'jwk' }).x;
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
const staffMigration = (await readFile(resolve(root, 'payload-cms/src/migrations/20261207_140000_staff_editorial.ts'), 'utf8')).split('export async function down(')[0];
const staffStatements = [...staffMigration.matchAll(/await db\.run\(sql`((?:\\`|[^`])*)`\)/g)].map(item => item[1].replaceAll('\\`', '`'));
assert.ok(staffStatements.length > 0);
const builderMigration = (await readFile(resolve(root, 'payload-cms/src/migrations/20261208_100000_native_builder.ts'), 'utf8')).split('export async function down(')[0];
const builderStatements = [...builderMigration.matchAll(/await db\.run\(sql`([^`]*)`\)/g)].map(item => item[1]);
assert.equal(builderStatements.length, 8);
await writeFile(resolve(stage, 'smoke-payload-schema.sql'), [...statements, ...staffStatements, ...builderStatements].map(statement => statement.trim().replace(/;$/, '') + ';').join('\n') + `
INSERT INTO users (name, email, role, active, oidc_issuer, oidc_subject)
  VALUES ('Editora compartida', 'editora@example.test', 'editor', 1, '${issuer}', '${editorSubject}'),
         ('Publicadora', 'pub@example.test', 'publisher', 1, '${issuer}', '${publisherSubject}');
` + huellaPilotSeed({ issuer, subject: editorSubject, timestamp: '2026-12-07T10:00:00.000Z' }));
// CI's combined Worker job validates the preview response via an asset fixture.
// Local release smoke also supplies the compiled Website preview and assets.
await writeFile(resolve(stage, 'dist/cms-huella-preview.html'), '<html><head><title>Huella Sonora · Vista previa</title></head><body><!-- HUELLA_DRAFT --></body></html>', { flag: 'wx' })
  .catch(error => { if (error.code !== 'EEXIST') throw error; });
await writeFile(resolve(stage, 'smoke-cms-schema.sql'), await readFile(resolve(root, 'cms/migrations/0001_editorial.sql'), 'utf8')
  + '\n' + await readFile(resolve(root, 'cms/migrations/0002_proposal_access.sql'), 'utf8') + `
INSERT INTO cms_keys (digest, label) VALUES ('${editorDigest}', 'Editora compartida');
INSERT INTO cms_entries (id, kind, slug, draft, version, updated_at, actor, action) VALUES
  ('3b993f17-2375-490a-a324-d8c7ba591775', 'event', 'brangio-cordoiuzin', '{"title":"Brangio Cordoiuzin","intro":"Texto del CMS de Brangio","image":"https://experienciamagico.com/uploads/events/brangio-cordoiuzin/portada.jpg"}', 9, 1, '${editorDigest}', 'create'),
  ('3b993f17-2375-490a-a324-d8c7ba591776', 'event', 'tambor-medicina', '{"title":"Tambor Medicina","intro":"Texto del CMS de Tambor","image":"https://images.unsplash.com/photo-1741243781186-fee59344ea4f?q=80"}', 10, 1, '${editorDigest}', 'create'),
  ('3b993f17-2375-490a-a324-d8c7ba591777', 'event', 'una-nueva-experiencia', '{"title":"Una nueva experiencia"}', 1, 1, '${editorDigest}', 'create'),
  ('3b993f17-2375-490a-a324-d8c7ba591778', 'proposal', 'presupuesto-privado', '{"title":"Presupuesto privado"}', 1, 1, '${editorDigest}', 'create');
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
import { onRequestGet as event } from '../../functions/payload-dev/eventos/[slug].ts';
import { onRequestPost as calendar } from '../../functions/payload-dev/api/v1/cms/calendar.ts';
export function onRequest(context) {
  const url = new URL(context.request.url);
  const origin = ${JSON.stringify(sharedEditorPilot)};
  const target = new URL(url.pathname.replace('/__payload-shared-smoke/', '/payload-dev/') + url.search, origin);
  const headers = new Headers(context.request.headers);
  headers.set('Host', target.host);
  const request = new Request(target, new Request(context.request, { headers }));
  const forwarded = { ...context, request, env: { ...context.env, PAYLOAD_ORIGIN: origin,
    WEBSITE_BASE_URL: origin, CMS_AUTH_ORIGIN: origin, CMS_PAYLOAD_SHARED_EDITOR_ENABLED: 'true', CMS_PAYLOAD_BUILDER_ENABLED: 'true',
    PAYLOAD_STAFF_API_ENABLED: 'true', PAYLOAD_STAFF_SERVICE_KEY: ${JSON.stringify(staffKey)},
    PAYLOAD_STAFF_PUBLIC_KEY: ${JSON.stringify(layoutPublicKey)} } };
  return payload({ ...forwarded, next: () => target.pathname.startsWith('/payload-dev/eventos/')
    ? event({ ...forwarded, params: { slug: target.pathname.split('/').at(-1) } })
    : target.pathname === '/payload-dev/api/v1/cms/calendar' ? calendar(forwarded) : context.next() });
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
  for (let i = 0; i < 120; i++) {
    assert.equal(server.exitCode, null, output);
    if (output.includes('Ready on ')) break;
    await pause(1000);
  }
  assert.ok(output.includes('Ready on '), 'Pages fixture did not start.\n' + output);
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
  const publisherCookie = websiteCookieName('session', new URL(sharedEditorPilot), 'magico_payload') + '='
    + await sealWebsiteValue({ ...editorSession, subject: publisherSubject, email: 'pub@example.test' }, bindings.PAYLOAD_AUTH_SESSION_SECRET);
  const publisherHeaders = { ...sharedHeaders, Cookie: publisherCookie };
  const publish = (collection, id, headers) => request(shared + '/api/' + collection + '/' + id + '?draft=false', {
    method: 'PATCH', headers, body: JSON.stringify({ _status: 'published' }),
  });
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
  const builder = (action, input) => request(shared + '/api/v1/layout/browser/' + action, {
    method: 'POST', headers: sharedHeaders, body: JSON.stringify(input),
  });
  assert.equal((await request(shared + '/api/v1/shared-cms/layout-create', {
    method: 'POST', headers: sharedHeaders, body: '{"recipe":"raiz-sonora"}',
  })).status, 404);
  const eventReferences = [
    ['raiz-sonora', 'RAÍZ'],
    ['huella-sonora', 'HUELLA SONORA'],
    ['despertar-del-colibri', 'El Despertar del Colibrí'],
    ['brote', 'BROTE'],
    ['familion', 'Familión'],
    ['despertar', 'DESPERTAR'],
    ['ciclo-vital-femenino', 'Capítulo Muerte'],
    ['achala-viva', 'Achala Viva'],
    ['vuelo-del-condor', 'El Vuelo del Cóndor'],
    ['gondorbows', 'Despertá tu instinto'],
    ['inti-raymi', 'Solsticio'],
    ['pachamama-fest', 'Pachamama'],
    ['killa-raymi', 'Primavera en la'],
    ['alma-de-lobo', 'Alma'],
    ['sunset-y-rio', 'Sunset'],
    ['cms-brangio-cordoiuzin', 'Brangio Cordoiuzin'],
    ['cms-tambor-medicina', 'Tambor Medicina'],
    ['cms-una-nueva-experiencia', 'Una nueva experiencia'],
  ];
  const pickerCatalog = (await (await builder('documentation', {})).json()).recipes;
  assert.deepEqual(pickerCatalog.filter(recipe => recipe.kind === 'event').map(recipe => recipe.id), eventReferences.map(([id]) => id));
  for (const [recipe, heading, kind] of [...eventReferences.slice(0, 5).map(reference => [...reference, 'event']),
    ['retiro-estandar', 'Jorgelina Asís', 'proposal']]) {
    const created = await builder('create', { recipe, slug: 'test-' + recipe });
    assert.equal(created.status, 201, await created.clone().text());
    const { entry } = await created.json();
    assert.equal(entry.kind, kind);
    assert.equal(entry.isPublished, false);
    assert.ok(entry.layout.sections.every(section => section.type === 'section'));
    const previewPath = entry.previewUrl.replace('/payload-dev', shared);
    const preview = await request(previewPath, { headers: sharedHeaders });
    assert.equal(preview.status, 200);
    assert.match(preview.headers.get('x-robots-tag'), /noindex/);
    const referenceHtml = await preview.text();
    assert.match(referenceHtml, new RegExp(heading));
    if (recipe === 'familion') {
      assert.match(referenceHtml, /<img[^>]+src="\/uploads\/portada%20familion.webp"/);
      assert.match(referenceHtml, /<iframe[^>]+src="https:\/\/www\.youtube-nocookie\.com\/embed\//);
    }
    const signIn = await request(previewPath, { redirect: 'manual' });
    assert.equal(signIn.status, 401);
    assert.match(await signIn.text(), /Continuar con Mágico Auth/);
    const layout = structuredClone(entry.layout);
    layout.sections.push({ id: 'new-section', type: 'section', props: {}, children: [
      { id: 'new-grid', type: 'grid', props: { columns: '2' }, children: [
        { id: 'new-card', type: 'card', props: { title: 'Una tarjeta' }, children: [
          { id: 'new-text', type: 'richText', props: { text: '<!--pm-rich-v1--><strong onclick="bad()">Cambio local en el árbol</strong><ul><li>Detalle</li></ul><img src=x onerror=bad()>' } },
          { id: 'new-video', type: 'video', props: { url: 'https://youtu.be/dQw4w9WgXcQ' } },
        ] },
      ] },
    ] });
    const saved = await builder('save', { id: entry.id, revision: entry.revision, layout });
    assert.equal(saved.status, 200, await saved.clone().text());
    const { entry: edited } = await saved.json();
    assert.ok(edited.revision > entry.revision);
    assert.deepEqual((await (await builder('open', { id: entry.id })).json()).entry.layout, edited.layout);
    assert.equal((await builder('save', { id: entry.id, revision: entry.revision, layout })).status, 409);
    assert.equal((await request(previewPath, { headers: sharedHeaders })).status, 409);
    const html = await (await request(edited.previewUrl.replace('/payload-dev', shared), { headers: sharedHeaders })).text();
    assert.match(html, /<strong>Cambio local en el árbol<\/strong><ul><li>Detalle<\/li><\/ul>/);
    assert.doesNotMatch(html, /onclick="bad\(\)"|onerror=bad\(\)/);
    assert.match(html, /www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
    const collection = kind === 'event' ? 'experiences' : 'proposals';
    const changed = await request(shared + '/api/' + collection + '/' + entry.id.split('-')[1] + '?draft=true', {
      method: 'PATCH', headers: sharedHeaders, body: JSON.stringify({ title: 'Título desde Payload', intro: 'Texto del formulario nativo' }),
    });
    assert.equal(changed.status, 200, await changed.clone().text());
    const reopened = (await (await builder('open', { id: entry.id })).json()).entry;
    assert.equal(reopened.title, 'Título desde Payload');
    assert.deepEqual(reopened.layout, edited.layout);
    assert.equal((await builder('save', { id: entry.id, revision: edited.revision, layout })).status, 409);
    assert.equal((await request('/eventos/test-' + recipe)).status, 404);
    const path = shared + '/' + (kind === 'event' ? 'eventos' : 'presupuestos') + '/' + reopened.slug;
    const docId = entry.id.split('-')[1];
    assert.equal((await publish(collection, docId, sharedHeaders)).status, 403);
    assert.equal((await request(path, { headers: publisherHeaders })).status, 404);
    const publication = await publish(collection, docId, publisherHeaders);
    assert.equal(publication.status, 200, await publication.clone().text());
    if (kind === 'proposal') assert.equal((await request(path)).status, 404);
    const publishedPage = await request(path, kind === 'event' ? undefined : { headers: publisherHeaders });
    assert.equal(publishedPage.status, 200, await publishedPage.clone().text());
    assert.match(await publishedPage.text(), /<strong>Cambio local en el árbol<\/strong>/);
    const publishedEntry = (await (await builder('open', { id: entry.id })).json()).entry;
    assert.equal(publishedEntry.isPublished, true);
    const updated = structuredClone(publishedEntry.layout);
    updated.sections.at(-1).children[0].children[0].children[0].props.text = 'Cambio privado más nuevo';
    assert.equal((await builder('save', { id: entry.id, revision: publishedEntry.revision, layout: updated })).status, 200);
    const unchanged = await (await request(path, { headers: publisherHeaders })).text();
    assert.match(unchanged, /Cambio local en el árbol/);
    assert.doesNotMatch(unchanged, /Cambio privado más nuevo/);
  }
  const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3W0AAAAASUVORK5CYII=', 'base64');
  const uploaded = await request(shared + '/api/v1/layout/browser/upload', {
    method: 'POST', headers: { ...sharedHeaders, 'Content-Type': 'application/octet-stream' }, body: tinyPng,
  });
  assert.equal(uploaded.status, 201, await uploaded.clone().text());
  const { src: uploadedSrc } = await uploaded.json();
  const mediaPath = uploadedSrc.replace('/payload-dev', shared);
  const mediaResponse = await request(mediaPath, { headers: sharedHeaders });
  assert.equal(mediaResponse.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await mediaResponse.arrayBuffer()), tinyPng);
  assert.ok([401, 403, 404].includes((await request(mediaPath, { redirect: 'manual' })).status));
  const galleryPage = (await (await builder('create', { kind: 'event', title: 'Galería de prueba', slug: 'prueba-imagen-publicada' })).json()).entry;
  const galleryDesign = { ...galleryPage.layout, sections: [{ id: 'gallery', type: 'section', props: {}, children: [
    { id: 'photograph', type: 'image', props: { src: uploadedSrc, alt: 'Imagen exclusiva de la galería' } },
  ] }] };
  const imageSave = await builder('save', { id: galleryPage.id, revision: galleryPage.revision, layout: galleryDesign });
  assert.equal(imageSave.status, 200, await imageSave.clone().text());
  const publicImage = shared + '/api/v1/published/cover/' + galleryPage.slug + '?archivo=' + uploadedSrc.split('/').at(-1);
  assert.equal((await request(publicImage)).status, 404);
  const galleryPublication = await publish('experiences', galleryPage.id.split('-')[1], publisherHeaders);
  assert.equal(galleryPublication.status, 200, await galleryPublication.clone().text());
  const gallery = await request(shared + '/eventos/' + galleryPage.slug);
  assert.equal(gallery.status, 200);
  assert.ok((await gallery.text()).includes(publicImage.replace(shared, '/payload-dev')));
  const publicImageResponse = await request(publicImage);
  assert.equal(publicImageResponse.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await publicImageResponse.arrayBuffer()), tinyPng);
  const galleryEntry = (await (await builder('open', { id: galleryPage.id })).json()).entry;
  galleryDesign.sections[0].children[0].props.src = '/uploads/reforestacion/montana-hero.webp';
  assert.equal((await builder('save', { id: galleryPage.id, revision: galleryEntry.revision, layout: galleryDesign })).status, 200);
  assert.equal((await request(publicImage)).status, 200);
  assert.equal((await publish('experiences', galleryPage.id.split('-')[1], publisherHeaders)).status, 200);
  assert.equal((await request(publicImage)).status, 404);
  const layoutApi = layoutStaffApi.replace('/payload-dev', shared);
  const staff = (action, input = {}, options = {}) => {
    const tag = options.nativeHuella ? '8c77' : '8c76';
    const body = JSON.stringify({ version: 1, action, installation: 'pueblo-magico', actor: 'fixture-actor',
      conversation: `477d514f-04ca-${tag}-a860-3d8203baa18a`, ...input });
    const identity = JSON.stringify([sharedEditorPilot, 'pueblo-magico', issuer, options.subject ?? editorSubject, 'Fixture',
      Math.floor(Date.now() / 1_000), createHash('sha256').update(body).digest('hex')]);
    const proof = 'cms-staff-draft-v1.' + Buffer.from(identity).toString('base64url');
    const route = options.nativeHuella ? shared + '/api/v1/native-huella/editorial/' : layoutApi;
    return request(route + action, { method: 'POST', body: options.tamper ? body.replace('fixture-actor','other-actor') : body,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + staffKey,
        'X-CMS-Staff-Draft': proof + '.' + sign(null, Buffer.from(proof), layoutSigning.privateKey).toString('base64url'), ...options.headers } });
  };
  assert.equal((await staff('access', {}, { tamper: true })).status, 403);
  assert.equal((await staff('access', {}, { subject: 'fixture-revoked' })).status, 403);
  assert.equal((await staff('access', {}, { headers: { Origin: sharedEditorPilot } })).status, 403);
  assert.equal((await staff('publish')).status, 404);
  assert.equal((await staff('access')).status, 200);
  const docs = await (await staff('documentation')).json();
  assert.ok(docs.components.section.container);
  assert.deepEqual(docs.recipes, pickerCatalog);
  const publisherCatalog = await (await staff('documentation', {}, { subject: publisherSubject })).json();
  assert.equal(publisherCatalog.recipes.some(recipe => recipe.id.startsWith('cms-')), false);
  assert.equal((await staff('open', { recipe: 'cms-tambor-medicina' }, { subject: publisherSubject })).status, 400);
  assert.equal((await staff('compose', { recipe: 'cms-tambor-medicina', title: 'Copia sin permiso', slug: 'una-copia' },
    { subject: publisherSubject })).status, 400);
  const brangio = (await (await builder('open', { recipe: 'cms-brangio-cordoiuzin' })).json()).template;
  const brangioHero = brangio.layout.sections[0].children[0];
  assert.equal(brangioHero.props.src, '/uploads/events/brangio-cordoiuzin/portada.jpg');
  assert.equal(brangioHero.props.description, 'Texto del CMS de Brangio');
  const editedCopy = await staff('compose', { recipe: 'cms-brangio-cordoiuzin', slug: 'test-edited-reference', title: 'Otra portada',
    operations: [{ op: 'set', id: brangioHero.id, property: 'title', value: 'Nueva portada' }] });
  assert.equal(editedCopy.status, 200, await editedCopy.clone().text());
  assert.equal((await editedCopy.json()).candidate.layout.sections[0].children[0].props.title, 'Nueva portada');
  for (const [recipe, heading] of eventReferences) {
    const slug = 'assistant-' + recipe;
    const title = 'Nuevo evento basado en ' + heading;
    const proposal = await staff('compose', { recipe, slug, title });
    assert.equal(proposal.status, 200, recipe + ': ' + await proposal.clone().text());
    const { candidate } = await proposal.json();
    assert.equal(candidate.title, title);
    assert.equal(candidate.kind, 'event');
    assert.deepEqual(candidate.layout, (await (await builder('open', { recipe })).json()).template.layout);
    assert.equal((await staff('open', { kind: 'event', slug })).status, 404);
    const confirm = await staff('create', { ...candidate, operationId: crypto.randomUUID() });
    assert.equal(confirm.status, 201, await confirm.clone().text());
    const { entry } = await confirm.json();
    assert.equal(entry.isPublished, false);
    assert.equal(entry.agenda.showInAgenda, false);
    const preview = await request(entry.previewUrl.replace('/payload-dev', shared), { headers: sharedHeaders });
    assert.equal(preview.status, 200);
    const previewHtml = await preview.text();
    assert.match(previewHtml, new RegExp(heading));
    if (recipe === 'cms-tambor-medicina') {
      assert.match(previewHtml, /https:\/\/images\.unsplash\.com\/photo-1741243781186-fee59344ea4f\?q=80/);
      assert.match(preview.headers.get('content-security-policy'), /img-src[^;]*https:\/\/images\.unsplash\.com/);
    }
  }
  assert.deepEqual((await (await builder('open', { recipe: 'cms-brangio-cordoiuzin' })).json()).template, brangio);
  const composed = await (await staff('compose', { kind: 'proposal', slug: 'test-staff-layout', title: 'Retiro de comparación', operations: [
    { op: 'add', parent: null, block: { id: 'section-test', type: 'section', props: { title: 'Servicios' }, children: [
      { id: 'card-test', type: 'card', props: { title: 'Programa' } },
    ] } },
  ] })).json();
  assert.equal((await staff('open', { kind: 'proposal', slug: 'test-staff-layout' })).status, 404);
  const created = await staff('create', { ...composed.candidate, operationId: crypto.randomUUID() });
  assert.equal(created.status, 201, await created.clone().text());
  const createdEntry = (await created.json()).entry;
  const panePath = createdEntry.previewUrl.replace('/payload-dev', shared) + '&panel=1';
  const pane = await request(panePath, { headers: { ...sharedHeaders, 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'iframe' } });
  assert.equal(pane.status, 200, await pane.clone().text());
  assert.equal(pane.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.match(pane.headers.get('content-security-policy') ?? '', /frame-ancestors 'self'/);
  assert.match(await pane.text(), /Retiro de comparación/);
  const blockedPane = await request(panePath, { headers: { ...sharedHeaders, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'iframe' } });
  assert.equal(blockedPane.status, 404);
  assert.equal(blockedPane.headers.get('x-frame-options'), 'DENY');
  assert.equal(createdEntry.isPublished, false);
  const proposalDesign = await request(createdEntry.editorUrl.replace('/payload-dev', shared) + '/diseno', { headers: sharedHeaders });
  assert.equal(proposalDesign.status, 200);
  assert.match(await proposalDesign.text(), new RegExp('data-page="' + createdEntry.id + '"'));
  const focusedPath = shared + '/admin/constructor?pagina=' + createdEntry.id + '&vista=pagina';
  const focusedEditor = await request(focusedPath, { headers: sharedHeaders });
  assert.equal(focusedEditor.status, 200);
  assert.match(await focusedEditor.text(), new RegExp('data-page="' + createdEntry.id + '"'));
  assert.equal((await request(focusedPath, { redirect: 'manual' })).status, 303);
  const proposalEdit = await request(createdEntry.editorUrl.replace('/payload-dev', shared), { headers: sharedHeaders });
  assert.equal(proposalEdit.status, 200);
  assert.match(await proposalEdit.text(), new RegExp('data-native-builder="' + createdEntry.id + '"'));
  const read = await (await staff('open', { id: createdEntry.id })).json();
  const plan = await (await staff('amend', { id: read.entry.id, revision: read.entry.revision, operations: [
    { op: 'set', id: 'card-test', property: 'title', value: 'Programa confirmado' },
  ] })).json();
  assert.equal(plan.changes[0].after, 'Programa confirmado');
  assert.equal((await (await staff('open', { id: createdEntry.id })).json()).entry.layout.sections[0].children[0].props.title, 'Programa');
  const edit = { id: createdEntry.id, revision: read.entry.revision, layout: plan.candidate.layout, operationId: crypto.randomUUID() };
  assert.equal((await staff('save', edit)).status, 200);
  assert.equal((await staff('save', edit)).status, 200);
  assert.equal((await staff('save', { ...edit, operationId: crypto.randomUUID() })).status, 409);
  const draft = (await (await staff('open', { id: createdEntry.id })).json()).entry;
  assert.equal(draft.lastOperationId, edit.operationId);
  assert.deepEqual((await (await builder('open', { id: createdEntry.id })).json()).entry.layout, draft.layout);
  const privateLink = (await (await staff('preview', { id: draft.id, revision: draft.revision })).json()).preview.url;
  const path = privateLink.replace(sharedEditorPilot + '/payload-dev', shared);
  const staffSignIn = await request(path, { redirect: 'manual' });
  assert.equal(staffSignIn.status, 401);
  assert.match(await staffSignIn.text(), /Continuar con Mágico Auth/);
  assert.match(await (await request(path, { headers: sharedHeaders })).text(), /Programa confirmado/);
  assert.equal((await request(path.replace(String(draft.revision), String(edit.revision)), { headers: sharedHeaders })).status, 409);
  const proposalId = draft.id.split('-')[1];
  const withDetails = await request(shared + '/api/proposals/' + proposalId + '?draft=true', {
    method: 'PATCH', headers: sharedHeaders, body: JSON.stringify({ sections: [{ title: 'Detalle preservado', text: 'Descripción privada' }],
      lines: [{ label: 'Tarifa', quantity: 2, amountMinor: 9000 }] }),
  });
  assert.equal(withDetails.status, 200, await withDetails.clone().text());
  const publishRequest = { id: draft.id, revision: (await (await staff('open', { id: draft.id })).json()).entry.revision, operationId: crypto.randomUUID() };
  const publisher = { subject: publisherSubject };
  assert.equal((await staff('publish', publishRequest)).status, 403);
  assert.equal((await staff('publish', { ...publishRequest, revision: draft.revision }, publisher)).status, 409);
  assert.equal((await (await staff('publication', publishRequest, publisher)).json()).publication, null);
  const publications = await Promise.all([staff('publish', publishRequest, publisher), staff('publish', publishRequest, publisher)]);
  const receipt = { ...publishRequest, kind: 'proposal', slug: draft.slug,
    url: sharedEditorPilot + '/payload-dev/presupuestos/' + draft.slug };
  for (const result of publications) {
    assert.equal(result.status, 200, await result.clone().text());
    assert.deepEqual((await result.json()).publication, receipt);
  }
  const proposalUrl = receipt.url.replace(sharedEditorPilot + '/payload-dev', shared);
  assert.equal((await request(proposalUrl)).status, 404);
  assert.match(await (await request(proposalUrl, { headers: sharedHeaders })).text(), /Programa confirmado/);
  const persistedProposal = (await (await request(shared + '/api/proposals/' + proposalId + '?draft=false', { headers: sharedHeaders })).json());
  assert.deepEqual(persistedProposal.sections.map(section => section.title), ['Detalle preservado']);
  assert.deepEqual(persistedProposal.lines.map(line => line.amountMinor), [9000]);
  assert.deepEqual((await (await staff('publication', publishRequest, publisher)).json()).publication, receipt);
  assert.equal((await staff('publish', { ...publishRequest, operationId: crypto.randomUUID() }, publisher)).status, 409);
  const agendaUrl = shared + '/api/v1/cms/calendar';
  const agendaCards = async () => {
    const result = await request(agendaUrl, { method: 'POST', headers: { Origin: sharedEditorPilot } });
    assert.equal(result.status, 200, await result.clone().text());
    return (await result.json()).cards;
  };
  const calendarEntry = (await (await builder('open', { id: galleryPage.id })).json()).entry;
  const dateRequired = await staff('amend_agenda', { id: calendarEntry.id, revision: calendarEntry.revision, changes: { category: 'event', showInAgenda: true } });
  assert.equal(dateRequired.status, 200, await dateRequired.clone().text());
  assert.equal((await dateRequired.json()).requiresSchedule, true);
  const agenda = { category: 'event', showInAgenda: true, start: '2099-05-12', end: '2099-05-13',
    location: 'Los Gigantes', intro: 'Una experiencia en la montaña', image: '/uploads/reforestacion/montana-hero.webp',
    alt: 'Montaña en Los Gigantes', ctaLabel: 'Inscripciones', ctaUrl: 'https://wa.me/5493510000000' };
  const plannedAgenda = await staff('amend_agenda', { id: calendarEntry.id, revision: calendarEntry.revision, changes: agenda });
  assert.equal(plannedAgenda.status, 200, await plannedAgenda.clone().text());
  const { patch } = await plannedAgenda.json();
  assert.equal(patch.start, '2099-05-12');
  assert.deepEqual(await agendaCards(), []);
  const editAgenda = { id: calendarEntry.id, revision: calendarEntry.revision, changes: patch, operationId: crypto.randomUUID() };
  const savedAgenda = await staff('save_agenda', editAgenda);
  assert.equal(savedAgenda.status, 200, await savedAgenda.clone().text());
  const { entry: newAgenda } = await savedAgenda.json();
  assert.deepEqual(newAgenda.layout, calendarEntry.layout);
  assert.equal(newAgenda.agenda.showInAgenda, true);
  assert.equal(newAgenda.agenda.start, '2099-05-12');
  assert.equal((await staff('save_agenda', editAgenda)).status, 200);
  assert.equal((await staff('save_agenda', { ...editAgenda, operationId: crypto.randomUUID() })).status, 409);
  assert.deepEqual(await agendaCards(), []);
  const publishAgenda = await staff('publish', { id: newAgenda.id, revision: newAgenda.revision, operationId: crypto.randomUUID() }, publisher);
  assert.equal(publishAgenda.status, 200, await publishAgenda.clone().text());
  assert.deepEqual((await agendaCards()).map(({ title, startDate, link }) => ({ title, startDate, link })),
    [{ title: newAgenda.title, startDate: '2099-05-12', link: '/payload-dev/eventos/' + newAgenda.slug }]);
  const publishedDraft = (await (await staff('open', { id: newAgenda.id })).json()).entry;
  const combinedInput = { id: publishedDraft.id, revision: publishedDraft.revision,
    changes: { category: 'retreat', start: '2099-06-22', end: '2099-06-25' },
    operations: [{ op: 'add', parent: null, block: { id: 'combined-section', type: 'section', props: { title: 'Tu ritmo, tu encuentro, tu huella' } } }],
  };
  const plannedCombined = await staff('amend_page', combinedInput);
  assert.equal(plannedCombined.status, 200, await plannedCombined.clone().text());
  const { candidate: combined } = await plannedCombined.json();
  assert.equal(combined.agenda.category, 'retreat');
  assert.equal(combined.layout.sections.at(-1).id, 'combined-section');
  const readUnchanged = (await (await staff('open', { id: newAgenda.id })).json()).entry;
  assert.equal(readUnchanged.revision, publishedDraft.revision);
  const saveCombined = { id: publishedDraft.id, revision: publishedDraft.revision, layout: combined.layout,
    changes: combined.agenda, operationId: crypto.randomUUID() };
  const savedCombined = await staff('save_page', saveCombined);
  assert.equal(savedCombined.status, 200, await savedCombined.clone().text());
  const { entry: combinedEntry } = await savedCombined.json();
  assert.equal(combinedEntry.agenda.start, '2099-06-22');
  assert.equal(combinedEntry.layout.sections.at(-1).props.title, 'Tu ritmo, tu encuentro, tu huella');
  assert.equal(combinedEntry.lastOperationId, saveCombined.operationId);
  assert.equal((await staff('save_page', saveCombined)).status, 200);
  assert.equal((await staff('save_page', { ...saveCombined, operationId: crypto.randomUUID() })).status, 409);
  assert.deepEqual((await agendaCards()).map(({ startDate }) => startDate), ['2099-05-12']);
  const full = (await (await builder('open_draft', { id: combinedEntry.id })).json()).entry;
  assert.equal(full.document.title, combinedEntry.title);
  assert.ok(full.fields.sections);
  const prepare = { id: full.id, revision: full.revision, fields: { title: 'Retiro · edición completa', location: 'Refugio',
    start: '2099-07-22', end: '2099-07-25', sections: [{ title: 'Información adicional', text: 'Texto editorial' }] },
    operations: [{ op: 'set', id: 'combined-section', property: 'title', value: 'Nuevo título visible' }] };
  const review = await builder('prepare_draft', prepare);
  assert.equal(review.status, 200, await review.clone().text());
  const prepared = await review.json();
  assert.ok(prepared.changes.some(change => change.field === 'title' && change.before === combinedEntry.title && change.after === prepare.fields.title));
  assert.ok(prepared.changes.some(change => change.after === 'Nuevo título visible'));
  assert.equal((await (await builder('open_draft', { id: full.id })).json()).entry.revision, full.revision);
  const save = { id: full.id, revision: full.revision, ...prepared.candidate, confirmation: prepared.confirmation };
  assert.equal((await staff('save_draft', save)).status, 403);
  assert.equal((await builder('save_draft', { ...save, fields: { ...save.fields, title: 'Otro valor' } })).status, 403);
  const competing = (await (await builder('prepare_draft', { id: full.id, revision: full.revision, fields: { title: 'Otra propuesta' } })).json());
  const savedFull = await builder('save_draft', save);
  assert.equal(savedFull.status, 200, await savedFull.clone().text());
  const savedDocument = (await savedFull.json()).entry;
  assert.equal(savedDocument.title, prepare.fields.title);
  assert.equal(savedDocument.document.sections[0].text, 'Texto editorial');
  assert.equal(savedDocument.document.category, 'retreat');
  assert.equal(savedDocument.document.start, '2099-07-22');
  assert.equal(savedDocument.layout.sections.at(-1).props.title, 'Nuevo título visible');
  assert.equal(savedDocument.lastOperationId, prepared.operationId);
  assert.equal((await builder('save_draft', save)).status, 200);
  assert.equal((await builder('save_draft', { id: full.id, revision: full.revision, ...competing.candidate, confirmation: competing.confirmation })).status, 409);
  assert.deepEqual((await agendaCards()).map(({ startDate }) => startDate), ['2099-05-12']);
  const inlinePreview = await staff('render_draft', { id: full.id });
  assert.equal(inlinePreview.status, 200, await inlinePreview.clone().text());
  assert.match((await inlinePreview.json()).html, /Nuevo título visible/);
  assert.equal((await builder('render_draft', { id: full.id })).status, 404);

  const quote = (await (await staff('open_draft', { id: createdEntry.id })).json()).entry;
  const quoteReview = await staff('prepare_draft', { id: quote.id, revision: quote.revision, fields: {
    client: 'Cliente de revisión íntegra', guests: '15 personas', currency: 'USD', lines: [{ label: 'Estadía', quantity: 2, amountMinor: 44000 }],
  } });
  assert.equal(quoteReview.status, 200, await quoteReview.clone().text());
  const quoteCandidate = await quoteReview.json();
  const quoteSave = await staff('save_draft', { id: quote.id, revision: quote.revision, ...quoteCandidate.candidate, confirmation: quoteCandidate.confirmation });
  assert.equal(quoteSave.status, 200, await quoteSave.clone().text());
  const quoteSaved = (await quoteSave.json()).entry;
  assert.equal(quoteSaved.document.client, 'Cliente de revisión íntegra');
  assert.equal(quoteSaved.document.lines[0].amountMinor, 44000);
  assert.deepEqual(quoteSaved.layout, quote.layout);

  const huella = (action, input) => staff(action, input, { nativeHuella: true });
  const nativeOpened = await huella('open');
  assert.equal(nativeOpened.status, 200, await nativeOpened.clone().text());
  const nativeDraft = (await nativeOpened.json()).entry;
  assert.equal(nativeDraft.title, 'Huella Sonora');
  assert.equal(nativeDraft.layout.sections.length, 13);
  const fromBuilder = (await (await builder('open', { id: 'event-' + nativeDraft.id })).json()).entry;
  assert.deepEqual(fromBuilder.layout, nativeDraft.layout);
  const amendment = await huella('amend', { id: nativeDraft.id, revision: nativeDraft.revision, operations: [
    { op: 'set', id: 'explore-items-1', property: 'title', value: 'Huella interconectada' },
  ] });
  assert.equal(amendment.status, 200, await amendment.clone().text());
  const { candidate } = await amendment.json();
  const nativeSave = await huella('save', { id: nativeDraft.id, revision: nativeDraft.revision, operationId: crypto.randomUUID(), layout: candidate.layout });
  assert.equal(nativeSave.status, 200, await nativeSave.clone().text());
  const nativeVersion = (await nativeSave.json()).entry.revision;
  const nativeDoc = shared + '/admin/collections/experiences/' + nativeDraft.id;
  const nativeAdmin = await request(nativeDoc, { headers: sharedHeaders });
  assert.equal(nativeAdmin.status, 200, await nativeAdmin.clone().text());
  const adminHtml = await nativeAdmin.text();
  assert.match(adminHtml, /Huella Sonora/);
  assert.match(adminHtml, new RegExp('data-native-builder="event-' + nativeDraft.id + '"'));
  assert.match(adminHtml, /Constructor de página/);
  assert.ok(/<a\b(?=[^>]*\baria-label="Diseño")(?=[^>]*\bhref="[^"]*\/experiences\/\d+\/diseno")[^>]*>/.test(adminHtml),
    'The native document header links to the Diseño tab.');
  const designTab = await request(nativeDoc + '/diseno', { headers: sharedHeaders, redirect: 'manual' });
  assert.equal(designTab.status, 200, (await designTab.clone().text()).slice(0, 500));
  const designHtml = await designTab.text();
  assert.match(designHtml, new RegExp('data-page="event-' + nativeDraft.id + '"'));
  assert.match(designHtml, /aria-label="Constructor de la página"/);
  assert.equal((await request(nativeDoc + '/diseno', { redirect: 'manual' })).status, 303);
  const previewResult = await huella('preview', { id: nativeDraft.id, revision: nativeVersion });
  assert.equal(previewResult.status, 200, await previewResult.clone().text());
  const nativePreview = (await previewResult.json()).preview.url.replace(sharedEditorPilot + '/payload-dev', shared);
  assert.equal((await request(nativePreview)).status, 401);
  const nativeRendered = await request(nativePreview, { headers: sharedHeaders });
  assert.equal(nativeRendered.status, 200, await nativeRendered.clone().text());
  assert.match(await nativeRendered.text(), /huella-draft-data[\s\S]*Huella interconectada/);
  assert.equal((await request(nativePreview.replace(String(nativeVersion), String(nativeDraft.revision)), { headers: sharedHeaders })).status, 409);
  if (process.env.PAYLOAD_SMOKE_BROWSER === '1') {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.route('**/*', async intercepted => {
        const outgoing = intercepted.request();
        const url = new URL(outgoing.url());
        if (url.origin !== sharedEditorPilot) return intercepted.abort();
        const path = url.pathname.replace(/^\/payload-dev(?=\/)/, shared) + url.search;
        const headers = { ...await outgoing.allHeaders(), Cookie: editorCookie };
        if (outgoing.method() !== 'GET') headers.Origin = sharedEditorPilot;
        const response = await intercepted.fetch({ url: origin + path, headers, maxRedirects: 0 });
        await intercepted.fulfill({ response });
      });
      await page.goto(sharedEditorPilot + '/payload-dev/admin/constructor');
      await page.getByRole('button', { name: 'Nuevo borrador', exact: true }).click();
      const createDialog = page.getByRole('dialog');
      const picker = createDialog.getByLabel('Plantilla o página de referencia');
      assert.deepEqual(await picker.locator('option').evaluateAll(options => options.filter(option => option.value).map(option => option.value)),
        pickerCatalog.map(recipe => recipe.id));
      await picker.selectOption('sunset-y-rio');
      await createDialog.getByText('Revisá las fechas, tarifas y enlaces', { exact: false }).waitFor();
      await createDialog.getByLabel('Título', { exact: true }).fill('Nuevo encuentro desde el selector');
      await createDialog.getByRole('button', { name: 'Crear borrador', exact: true }).click();
      await page.getByText('Borrador creado.', { exact: true }).waitFor();
      const { entry: picked } = await (await builder('open', { kind: 'event', slug: 'nuevo-encuentro-desde-el-selector' })).json();
      assert.equal(picked.title, 'Nuevo encuentro desde el selector');
      assert.equal(picked.layout.theme, 'sunset-y-rio');
      assert.equal(picked.isPublished, false);

      await page.goto(sharedEditorPilot + '/#eventos');
      await page.getByRole('heading', { name: newAgenda.title, exact: true }).waitFor();
      const id = 'event-' + nativeDraft.id;
      await page.goto(sharedEditorPilot + '/payload-dev/admin/collections/experiences/' + nativeDraft.id);
      const editor = page.locator(`[data-native-builder="${id}"]`);
      await editor.locator('button.collapsible__toggle').click();
      await editor.getByLabel('Título', { exact: true }).fill('Portada desde el editor nativo');
      await editor.getByRole('button', { name: 'Guardar diseño', exact: true }).click();
      await editor.getByText('Diseño guardado como borrador.', { exact: true }).waitFor();
      const sharedEntry = (await (await builder('open', { id })).json()).entry;
      assert.equal(sharedEntry.layout.sections[0].props.title, 'Portada desde el editor nativo');
      await editor.getByRole('button', { name: 'Mostrar vista previa', exact: true }).click();
      const previewFrame = editor.locator('iframe[title="Vista previa del borrador"]');
      await previewFrame.waitFor({ state: 'visible' });
      assert.equal(await previewFrame.getAttribute('src'), sharedEntry.previewUrl + '&panel=1');
      const previewLink = await editor.getByRole('link', { name: 'Abrir en otra pestaña', exact: true }).getAttribute('href');
      assert.equal(previewLink, sharedEntry.previewUrl);
      const html = await request(previewLink.replace('/payload-dev', shared), { headers: sharedHeaders });
      assert.match(await html.text(), /Portada desde el editor nativo/);
      assert.equal((await (await huella('open')).json()).entry.revision, sharedEntry.revision);

      await page.goto(sharedEditorPilot + createdEntry.editorUrl);
      const inlineProposal = page.locator(`[data-native-builder="${createdEntry.id}"]`);
      await inlineProposal.locator('button.collapsible__toggle').click();
      await inlineProposal.getByRole('combobox', { name: 'Componente nuevo' }).fill('Tarjeta');
      await page.getByRole('option', { name: 'Tarjeta', exact: true }).click();
      await inlineProposal.getByRole('button', { name: 'Agregar dentro', exact: true }).click();
      await inlineProposal.getByLabel('Título', { exact: true }).fill('Tarjeta desde Payload');
      const description = inlineProposal.getByRole('textbox', { name: 'Descripción', exact: true });
      await description.fill('Texto con formato desde el editor nativo');
      await description.press('Control+a');
      await inlineProposal.getByRole('button', { name: 'Negrita', exact: true }).click();
      await inlineProposal.getByRole('button', { name: 'Guardar diseño', exact: true }).click();
      await inlineProposal.getByText('Diseño guardado como borrador.', { exact: true }).waitFor();
      const browserProposal = (await (await builder('open', { id: createdEntry.id })).json()).entry;
      const nativeCard = browserProposal.layout.sections[0].children.find(child => child.props.title === 'Tarjeta desde Payload');
      assert.match(nativeCard?.props.description ?? '', /<strong>Texto con formato desde el editor nativo<\/strong>/);
      const fullEditorLink = await inlineProposal.getByRole('link', { name: 'Abrir editor en pantalla completa' }).getAttribute('href');
      await page.goto(sharedEditorPilot + fullEditorLink);
      await page.getByRole('heading', { name: 'Retiro de comparación', exact: true }).waitFor();
      assert.equal(await page.getByRole('link', { name: 'Volver a Payload' }).getAttribute('href'), createdEntry.editorUrl);
      const standaloneCard = page.getByRole('button', { name: /Tarjeta desde Payload/ });
      await standaloneCard.click();
      const standaloneDescription = page.getByRole('textbox', { name: 'Descripción', exact: true });
      assert.match(await standaloneDescription.innerHTML(), /<strong>Texto con formato desde el editor nativo<\/strong>/);
      await standaloneDescription.fill('Texto compartido desde el constructor');
      await standaloneDescription.press('Control+a');
      await page.getByRole('button', { name: 'Cursiva', exact: true }).click();
      await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await page.getByText('Borrador guardado en Payload.', { exact: true }).waitFor();
      const sharedProposal = (await (await builder('open', { id: createdEntry.id })).json()).entry;
      assert.match(sharedProposal.layout.sections[0].children.find(child => child.id === nativeCard.id)?.props.description ?? '',
        /<em>Texto compartido desde el constructor<\/em>/);
      console.log('Verified Chromium saves the inline event and nested proposal edits and reopens the same drafts through the shared API.');
    } finally { await browser.close(); }
  }
  const huellaPublishedPath = shared + '/eventos/' + nativeDraft.slug;
  assert.equal((await request(huellaPublishedPath)).status, 404);
  const currentHuella = (await (await huella('open')).json()).entry;
  const huellaPublication = await staff('publish', { id: nativeDraft.id, revision: currentHuella.revision, operationId: crypto.randomUUID() }, { subject: publisherSubject, nativeHuella: true });
  assert.equal(huellaPublication.status, 200, await huellaPublication.clone().text());
  assert.match(await (await request(huellaPublishedPath)).text(), /huella-draft-data[\s\S]*Huella interconectada/);
  assert.equal((await huella('open')).status, 200);
  assert.equal((await request(shared + '/api/v1/shared-editor-grant', { headers: sharedHeaders })).status, 404);
  const feed = await request('/payload-dev/api/v1/published/events?installation=pueblo-magico&prefix=payload-dev-rehearsal-01-&limit=100');
  const published = await feed.json();
  assert.equal(feed.status, 200, JSON.stringify(published));
  assert.deepEqual(published.items.map(({ slug }) => slug), [newAgenda.slug]);
  assert.equal(published.version, 1);
  for (const basePath of ['', '/payload-dev']) {
    const calendar = await request(basePath + '/api/v1/cms/calendar', { method: 'POST', headers: { Origin: origin } });
    const cards = await calendar.json();
    assert.equal(calendar.status, 200, JSON.stringify(cards));
    assert.deepEqual(cards.cards.map(({ title }) => title), basePath === '/payload-dev' ? [newAgenda.title] : []);
  }
  const preview = await request('/payload-dev/vista-previa/proposals/1');
  assert.equal(preview.status, 401);
  assert.match(preview.headers.get('X-Robots-Tag') ?? '', /noindex/);
  assert.match(await preview.text(), /Continuar con Mágico Auth/);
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
