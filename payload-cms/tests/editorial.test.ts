import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getPayload, ValidationError } from 'payload';
import { websiteCookieName } from '../../functions/_lib/websiteAuthCookies.ts';
import { sealWebsiteValue } from '../../functions/_lib/websiteAuthCrypto.ts';

test('Payload administers events, retreats and private proposals with current Mágico Auth grants', async (t) => {
  const reservasOrigin = 'https://reservas.example.test';
  const token = '1'.repeat(32);
  const bookingUrl = reservasOrigin + '/retiros/' + token;
  const bookingIssue = (message: RegExp) => (error: unknown) => error instanceof ValidationError
    && error.data.errors.some(field => field.path === 'layoutSections.0.bookingUrl' && message.test(field.message));
  const offersRead: string[] = [];
  const fetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(reservasOrigin + '/api/v1/public/eventos/')) return fetch(input, init);
    offersRead.push(url);
    if (!url.endsWith('/' + token)) return Promise.resolve(new Response(null, { status: 404 }));
    return Promise.resolve(Response.json({ meta: { version: 'v1' }, data: { evento: {
      nombre: 'Oferta piloto', fecha_desde: '2099-12-02', fecha_hasta: '2099-12-04', moneda: 'ARS',
      opciones_precio: [{ codigo: 'general', nombre: 'General', precio_centavos: 20_000, descripcion: [],
        sugerida: false, cupos_disponibles: 10, checkout_url: bookingUrl + '?opcion=general' }],
    } } }));
  });
  Object.assign(process.env, {
    PAYLOAD_LOCAL_EPHEMERAL: '1',
    PAYLOAD_WORKER_RUNTIME: '0',
    PAYLOAD_SECRET: 'isolated-payload-test-secret-not-for-live-use',
    PAYLOAD_AUTH_SESSION_SECRET: 'isolated-oidc-test-secret-not-for-live-use',
    PAYLOAD_ORIGIN: 'https://payload-fixture.dev-pueblomagico.workers.dev',
    PAYLOAD_MAGICO_AUTH_ISSUER: 'https://auth.example.test',
    PAYLOAD_MAGICO_AUTH_CLIENT_ID: 'fixture-client',
    PAYLOAD_BOOTSTRAP_SUBJECTS: 'administrator',
    RESERVAS_PUBLIC_ORIGIN: reservasOrigin,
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
    const linkedPricing = { id: 'precios', type: 'pricing', title: 'Precios', source: 'reservas', bookingUrl };
    const coverPath = new URL('/api/v1/published/cover/' + item.slug, auth.appBaseUrl);
    const readCover = () => publicCover(new Request(coverPath), { params: Promise.resolve({ slug: item.slug }) });
    await assert.rejects(payload.create({ collection: 'experiences', overrideAccess: false, user: reader, data: item, draft: true }));
    await assert.rejects(payload.create({ collection: 'experiences', overrideAccess: false, user: editor, data: { ...item, slug: 'out-of-scope' }, draft: true }));
    const event = await payload.create({ collection: 'experiences', overrideAccess: false, user: editor, data: item, draft: true });
    await assert.rejects(payload.update({ collection: 'experiences', overrideAccess: false, user: editor, id: event.id,
      data: { layoutSections: [{ ...linkedPricing, bookingUrl: 'https://otra-reserva.example.test/retiros/' + token }] }, draft: true }),
      bookingIssue(/este ambiente/));
    assert.deepEqual(offersRead, []);
    assert.equal((await readCover()).status, 404);
    await assert.rejects(payload.update({ collection: 'experiences', overrideAccess: false, user: editor, id: event.id,
      data: { _status: 'published' }, draft: false }));
    await assert.rejects(payload.update({ collection: 'experiences', overrideAccess: false, user: editor, id: event.id,
      data: { _status: 'published' }, draft: true }));
    await payload.update({ collection: 'experiences', overrideAccess: false, user: publisher, id: event.id,
      data: { ...item, layoutSections: [linkedPricing], _status: 'published' }, draft: false });
    assert.deepEqual(offersRead, [reservasOrigin + '/api/v1/public/eventos/' + token]);
    await payload.update({ collection: 'experiences', overrideAccess: false, user: publisher, id: event.id,
      data: { _status: 'published' }, draft: false });
    assert.equal(offersRead.length, 1);
    await assert.rejects(payload.update({ collection: 'experiences', overrideAccess: false, user: publisher, id: event.id,
      data: { _status: 'published', layoutSections: [{ ...linkedPricing, bookingUrl: reservasOrigin + '/retiros/' + '2'.repeat(32) }] },
      draft: false }), bookingIssue(/comprobar la inscripción/));
    assert.equal(offersRead.length, 2);
    const publishedCover = await readCover();
    assert.equal(publishedCover.headers.get('Content-Type'), 'image/png');
    assert.deepEqual(Buffer.from(await publishedCover.arrayBuffer()), image);
    await payload.update({ collection: 'experiences', overrideAccess: false, user: editor, id: event.id,
      data: { intro: 'Borrador privado más nuevo' }, draft: true });
    const newSlug = 'payload-dev-rehearsal-01-otra-ruta';
    await assert.rejects(payload.update({ collection: 'experiences', overrideAccess: false, user: editor, id: event.id,
      data: { slug: newSlug }, draft: true }), /Retirá la publicación/);
    await assert.rejects(payload.update({ collection: 'experiences', overrideAccess: false, user: publisher, id: event.id,
      data: { slug: newSlug, _status: 'published' }, draft: false }), /Retirá la publicación/);
    await payload.create({ collection: 'experiences', overrideAccess: false, user: publisher,
      data: { ...item, _status: 'published', category: 'retreat', slug: 'payload-dev-rehearsal-01-retiro', showInAgenda: false } });
    await payload.create({ collection: 'experiences', overrideAccess: false, user: editor,
      data: { ...item, slug: 'payload-dev-rehearsal-01-solo-borrador' }, draft: true });
    const proposal = await payload.create({ collection: 'proposals', overrideAccess: false, user: editor, draft: true, data: {
      title: 'Propuesta privada', slug: 'payload-dev-rehearsal-01-presupuesto', intro: 'Oferta para revisión',
      client: 'Grupo sintético', currency: 'ARS', lines: [{ label: 'Pensión completa', quantity: 2, amountMinor: 25_000 }],
    } });
    const composed = await payload.create({ collection: 'proposals', overrideAccess: false, user: editor, draft: true, data: {
      title: 'Propuesta compuesta', slug: 'payload-dev-rehearsal-01-propuesta-compuesta', currency: 'ARS',
      composer: { preset: 'retreat-default', options: [{
        id: 'retiro', title: 'Opción de retiro', pricing: { mode: 'per_person', amountMinor: 250_000, quantity: 2, advanceMinor: 100_000 },
        scope: { included: ['Pensión y alojamiento'] }, itinerary: [{ title: 'Llegada al predio', text: 'Encuentro del grupo' }],
      }], blocks: [
        { id: 'lugar', type: 'text', title: 'El lugar', body: '**Texto del presupuesto**', image: { src: '/uploads/lugar.jpg', alt: 'El predio' } },
        { id: 'servicios', type: 'composition', title: 'Servicios', blocks: [{ type: 'card', title: 'Caminata guiada', text: 'Por las sierras' }] },
      ] },
    } });

    const feedURL = new URL('/api/v1/published/events?installation=pueblo-magico&prefix=payload-dev-rehearsal-01-&limit=100', auth.appBaseUrl);
    const response = await feed(new Request(feedURL));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.items.map((entry: { slug: string }) => entry.slug), ['payload-dev-rehearsal-01-evento', 'payload-dev-rehearsal-01-retiro']);
    assert.equal(body.items[0].content.intro, 'Introducción pública');
    assert.equal(body.items[0].content.image, coverPath.href);
    assert.equal(body.items[0].content.sections[0].bookingUrl, bookingUrl);
    assert.equal(body.items[1].content.showInAgenda, false);
    assert.equal((await feed(new Request(feedURL.href.replace('pueblo-magico&', 'otra-instalacion&')))).status, 400);

    const endpoint = (collection: string, id: string | number, headers?: Headers, search = '') => preview(new Request(
      new URL(`/vista-previa/${collection}/${id}${search}`, auth.appBaseUrl), { headers }), { params: Promise.resolve({ collection, id: String(id) }) });
    const signedOut = await endpoint('proposals', proposal.id);
    assert.equal(signedOut.status, 401);
    assert.equal(signedOut.headers.get('Cache-Control'), 'private, no-store');
    const signInPage = await signedOut.text();
    assert.match(signInPage, /Continuar con Mágico Auth/);
    assert.ok(signInPage.includes('returnTo=' + encodeURIComponent('/vista-previa/proposals/' + proposal.id)));
    assert.doesNotMatch(signInPage, /Pensión completa/);
    assert.equal((await endpoint('proposals', composed.id)).status, 401);
    const versioned = await endpoint('experiences', event.id, undefined, '?revision=3680000000000000');
    assert.equal(versioned.status, 401);
    assert.ok((await versioned.text()).includes('returnTo=' + encodeURIComponent('/vista-previa/experiences/' + event.id + '?revision=3680000000000000')));
    const editorHeaders = await cookie('editor');
    const frameRequest = new Headers(editorHeaders);
    frameRequest.set('Sec-Fetch-Site', 'same-origin');
    frameRequest.set('Sec-Fetch-Dest', 'iframe');
    const panel = await endpoint('proposals', proposal.id, frameRequest, '?panel=1');
    assert.equal(panel.status, 200);
    assert.equal(panel.headers.get('X-Frame-Options'), 'SAMEORIGIN');
    assert.match(panel.headers.get('Content-Security-Policy') ?? '', /frame-ancestors 'self'/);
    assert.equal(panel.headers.get('Cache-Control'), 'private, no-store');
    assert.match(await panel.text(), /Pensión completa/);
    const normalPreview = await endpoint('proposals', proposal.id, editorHeaders);
    assert.match(normalPreview.headers.get('Content-Security-Policy') ?? '', /frame-ancestors 'none'/);
    assert.equal((await endpoint('proposals', proposal.id, editorHeaders, '?panel=1')).status, 404);

    frameRequest.set('Sec-Fetch-Site', 'cross-site');
    const crossSite = await endpoint('proposals', proposal.id, frameRequest, '?panel=1');
    assert.equal(crossSite.status, 404);
    assert.doesNotMatch(await crossSite.text(), /Pensión completa/);
    frameRequest.set('Sec-Fetch-Site', 'same-origin');
    frameRequest.delete('Cookie');
    const panelSignIn = await endpoint('proposals', proposal.id, frameRequest, '?panel=1');
    assert.equal(panelSignIn.status, 401);
    const panelSignInHtml = await panelSignIn.text();
    assert.match(panelSignInHtml, /target="_blank"/);
    assert.doesNotMatch(panelSignInHtml, /panel|Pensión completa/);
    assert.match(await (await endpoint('proposals', proposal.id, editorHeaders)).text(), /Pensión completa/);
    const composedResponse = await endpoint('proposals', composed.id, editorHeaders);
    assert.equal(composedResponse.headers.get('Cache-Control'), 'private, no-store');
    const composedHTML = await composedResponse.text();
    for (const value of ['Opción de retiro', '2.500,00', '5.000,00', '1.000,00', '4.000,00', 'Pensión y alojamiento',
      'Llegada al predio', 'Caminata guiada', '<strong>Texto del presupuesto</strong>', 'https://experienciamagico.com/uploads/lugar.jpg']) {
      assert.ok(composedHTML.includes(value), 'Missing composed preview content: ' + value);
    }
    assert.match(await (await endpoint('experiences', event.id, editorHeaders)).text(), /Borrador privado más nuevo/);
    await assert.rejects(payload.update({ collection: 'experiences', overrideAccess: false, user: editor, id: event.id,
      data: { _status: 'draft' }, draft: false }));
    await payload.update({ collection: 'experiences', overrideAccess: false, user: publisher, id: event.id,
      data: { _status: 'draft' }, draft: false });
    assert.doesNotMatch(JSON.stringify(await (await feed(new Request(feedURL))).json()), /rehearsal-01-evento/);
    assert.equal((await readCover()).status, 404);
    const oldVersions = await payload.findVersions({ collection: 'experiences', user: publisher, overrideAccess: false,
      where: { parent: { equals: event.id }, 'version._status': { equals: 'published' } } });
    assert.ok(oldVersions.docs[0]);
    await payload.update({ collection: 'experiences', overrideAccess: false, user: publisher, id: event.id,
      data: { slug: newSlug, _status: 'published' }, draft: false });
    await assert.rejects(payload.restoreVersion({ collection: 'experiences', id: oldVersions.docs[0].id,
      user: publisher, overrideAccess: false }), /Retirá la publicación/);
    await payload.update({ collection: 'users', overrideAccess: false, user: admin, id: editor.id, data: { active: false } });
    assert.equal((await payload.auth({ headers: editorHeaders })).user, null);
    assert.equal((await endpoint('experiences', event.id, editorHeaders)).status, 403);
  } finally {
    await closeLocalPersistence();
  }
});
