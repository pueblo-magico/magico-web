import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getPayload } from 'payload';
import { websiteCookieName } from '../../functions/_lib/websiteAuthCookies.ts';
import { sealWebsiteValue } from '../../functions/_lib/websiteAuthCrypto.ts';

test('Payload administers events, retreats and private proposals with current Mágico Auth grants', async () => {
  Object.assign(process.env, {
    PAYLOAD_LOCAL_EPHEMERAL: '1',
    PAYLOAD_WORKER_RUNTIME: '0',
    PAYLOAD_SECRET: 'isolated-payload-test-secret-not-for-live-use',
    PAYLOAD_AUTH_SESSION_SECRET: 'isolated-oidc-test-secret-not-for-live-use',
    PAYLOAD_ORIGIN: 'https://payload-fixture.dev-pueblomagico.workers.dev',
    PAYLOAD_MAGICO_AUTH_ISSUER: 'https://auth.example.test',
    PAYLOAD_MAGICO_AUTH_CLIENT_ID: 'fixture-client',
    PAYLOAD_BOOTSTRAP_SUBJECTS: 'administrator',
  });
  const { closeLocalPersistence, authConfig, matchesOrigin } = await import('../src/runtime.ts');
  try {
    const auth = authConfig();
    const loopback = new Request('http://localhost:3100/cuenta', { headers: { Host: '127.0.0.1:3100' } });
    assert.equal(matchesOrigin(loopback, new URL('http://127.0.0.1:3100')), true);
    assert.equal(matchesOrigin(loopback, auth.appBaseUrl), false);
    const { default: config } = await import('../src/payload.config.ts');
    const { getAdminGrant } = await import('../src/access.ts');
    const { GET: feed } = await import('../src/app/api/v1/published/events/route.ts');
    const { GET: publicCover } = await import('../src/app/api/v1/published/cover/[slug]/route.ts');
    const { GET: preview } = await import('../src/app/vista-previa/[collection]/[id]/route.ts');
    const payload = await getPayload({ config });
    await payload.db.migrate();
    const session = (subject: string, issuer = auth.issuer) => ({ subject, issuer, email: subject + '@example.test',
      displayName: subject, expiresAt: Math.floor(Date.now() / 1_000) + 900 });
    const cookie = async (subject: string, issuer?: string) => {
      const token = await sealWebsiteValue(session(subject, issuer), auth.sessionSecret);
      return new Headers({ Cookie: `${websiteCookieName('session', auth.appBaseUrl)}=${token}` });
    };
    const getUser = async (subject: string) => {
      const { user } = await payload.auth({ headers: await cookie(subject) });
      assert.ok(user);
      return user;
    };
    assert.equal(await getAdminGrant(payload, session('uninvited')), null);
    const grant = await getAdminGrant(payload, session('administrator'));
    assert.equal(grant?.role, 'admin');
    const admin = await getUser('administrator');
    for (const role of ['editor', 'publisher', 'reader'] as const) {
      await payload.create({ collection: 'users', overrideAccess: false, user: admin, data: {
        name: role, email: session(role).email, oidcSubject: role, oidcIssuer: 'https://ignored.example.test', active: true, role,
      } });
    }
    assert.equal((await payload.auth({ headers: await cookie('editor', 'https://wrong.example.test') })).user, null);
    const editor = await getUser('editor');
    const publisher = await getUser('publisher');
    const reader = await getUser('reader');
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aKtoAAAAASUVORK5CYII=', 'base64');
    const cover = await payload.create({ collection: 'media', user: editor, overrideAccess: false,
      data: { alt: 'Portada guardada en R2' }, file: { data: image, mimetype: 'image/png', name: 'pilot.png', size: image.length } });
    const item = { slug: 'payload-dev-rehearsal-01-evento', title: 'Evento publicado', intro: 'Introducción pública',
      category: 'event' as const, start: '2099-12-02T00:00:00.000Z', location: 'Pueblo Mágico', showInAgenda: true,
      cover: cover.id, ctaLabel: 'Reservar', ctaUrl: 'https://reservas.example.test/retiro',
      sections: [{ title: 'Programa', text: 'Información del retiro' }] };
    const coverPath = new URL('/api/v1/published/cover/' + item.slug, auth.appBaseUrl);
    const readCover = () => publicCover(new Request(coverPath), { params: Promise.resolve({ slug: item.slug }) });
    await assert.rejects(payload.create({ collection: 'experiences', overrideAccess: false, user: reader, data: item, draft: true }));
    await assert.rejects(payload.create({ collection: 'experiences', overrideAccess: false, user: editor, data: { ...item, slug: 'out-of-scope' }, draft: true }));
    const event = await payload.create({ collection: 'experiences', overrideAccess: false, user: editor, data: item, draft: true });
    assert.equal((await readCover()).status, 404);
    await assert.rejects(payload.update({ collection: 'experiences', overrideAccess: false, user: editor, id: event.id,
      data: { _status: 'published' }, draft: false }));
    await assert.rejects(payload.update({ collection: 'experiences', overrideAccess: false, user: editor, id: event.id,
      data: { _status: 'published' }, draft: true }));
    await payload.update({ collection: 'experiences', overrideAccess: false, user: publisher, id: event.id,
      data: { ...item, _status: 'published' }, draft: false });
    const publishedCover = await readCover();
    assert.equal(publishedCover.headers.get('Content-Type'), 'image/png');
    assert.deepEqual(Buffer.from(await publishedCover.arrayBuffer()), image);
    await payload.update({ collection: 'experiences', overrideAccess: false, user: editor, id: event.id,
      data: { intro: 'Borrador privado más nuevo' }, draft: true });
    await payload.create({ collection: 'experiences', overrideAccess: false, user: publisher,
      data: { ...item, _status: 'published', category: 'retreat', slug: 'payload-dev-rehearsal-01-retiro', showInAgenda: false } });
    await payload.create({ collection: 'experiences', overrideAccess: false, user: editor,
      data: { ...item, slug: 'payload-dev-rehearsal-01-solo-borrador' }, draft: true });
    const proposal = await payload.create({ collection: 'proposals', overrideAccess: false, user: editor, draft: true, data: {
      title: 'Propuesta privada', slug: 'payload-dev-rehearsal-01-presupuesto', intro: 'Oferta para revisión',
      client: 'Grupo sintético', currency: 'ARS', lines: [{ label: 'Pensión completa', quantity: 2, amountMinor: 25_000 }],
    } });

    const feedURL = new URL('/api/v1/published/events?installation=pueblo-magico&prefix=payload-dev-rehearsal-01-&limit=100', auth.appBaseUrl);
    const response = await feed(new Request(feedURL));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.items.map((entry: { slug: string }) => entry.slug), ['payload-dev-rehearsal-01-evento', 'payload-dev-rehearsal-01-retiro']);
    assert.equal(body.items[0].content.intro, 'Introducción pública');
    assert.equal(body.items[0].content.image, coverPath.href);
    assert.equal(body.items[1].content.showInAgenda, false);
    assert.equal((await feed(new Request(feedURL.href.replace('pueblo-magico&', 'otra-instalacion&')))).status, 400);

    const endpoint = (collection: string, id: string | number, headers?: Headers) => preview(new Request(
      new URL(`/vista-previa/${collection}/${id}`, auth.appBaseUrl), { headers }), { params: Promise.resolve({ collection, id: String(id) }) });
    assert.equal((await endpoint('proposals', proposal.id)).status, 404);
    const editorHeaders = await cookie('editor');
    assert.match(await (await endpoint('proposals', proposal.id, editorHeaders)).text(), /Propuesta privada/);
    assert.match(await (await endpoint('experiences', event.id, editorHeaders)).text(), /Borrador privado más nuevo/);
    await assert.rejects(payload.update({ collection: 'experiences', overrideAccess: false, user: editor, id: event.id,
      data: { _status: 'draft' }, draft: false }));
    await payload.update({ collection: 'experiences', overrideAccess: false, user: publisher, id: event.id,
      data: { _status: 'draft' }, draft: false });
    assert.doesNotMatch(JSON.stringify(await (await feed(new Request(feedURL))).json()), /rehearsal-01-evento/);
    assert.equal((await readCover()).status, 404);
    await payload.update({ collection: 'users', overrideAccess: false, user: admin, id: editor.id, data: { active: false } });
    assert.equal((await payload.auth({ headers: editorHeaders })).user, null);
    assert.equal((await endpoint('experiences', event.id, editorHeaders)).status, 404);
  } finally {
    await closeLocalPersistence();
  }
});
