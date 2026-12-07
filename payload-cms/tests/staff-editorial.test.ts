import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { getPayload } from 'payload';
import { websiteCookieName } from '../../functions/_lib/websiteAuthCookies.ts';
import { sealWebsiteValue } from '../../functions/_lib/websiteAuthCrypto.ts';
import { editHuellaLayout, huellaPilotSlug, initialHuellaLayout } from '../../src/huella-sonora/layout.ts';

test('signed Staff Portal requests work against native Payload drafts and private previews', async (t) => {
  const origin = 'https://cms-dev-pilot.pueblo-magico-web-2pw.pages.dev';
  const issuer = 'https://auth.example.test';
  const installation = 'pueblo-magico';
  const secret = 'fixture-only-independent-staff-draft-bearer';
  const sessionSecret = 'fixture-only-independent-payload-session-secret';
  const slug = 'payload-dev-rehearsal-01-evento';
  const conversation = '72c40f0c-5a15-8c75-89e2-7c5eaef77e15';
  const key = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  Object.assign(process.env, {
    NEXT_PUBLIC_PAYLOAD_BASE_PATH: '/payload-dev',
    PAYLOAD_LOCAL_EPHEMERAL: '1',
    PAYLOAD_WORKER_RUNTIME: '0',
    PAYLOAD_SECRET: 'fixture-only-payload-internal-secret',
    PAYLOAD_AUTH_SESSION_SECRET: sessionSecret,
    PAYLOAD_ORIGIN: origin,
    PAYLOAD_MAGICO_AUTH_ISSUER: issuer,
    PAYLOAD_MAGICO_AUTH_CLIENT_ID: 'fixture-client',
    PAYLOAD_STAFF_API_ENABLED: 'true',
    PAYLOAD_STAFF_SERVICE_KEY: secret,
    PAYLOAD_STAFF_PUBLIC_KEY: Buffer.from(await crypto.subtle.exportKey('raw', key.publicKey)).toString('base64url'),
  });

  const { closeLocalPersistence, persistence } = await import('../src/runtime.ts');
  try {
    const { default: config } = await import('../src/payload.config.ts');
    const { POST } = await import('../src/app/api/v1/payload/editorial/[action]/route.ts');
    const { POST: native } = await import('../src/app/api/v1/native-huella/editorial/[action]/route.ts');
    const { GET: shell, POST: redeem } = await import('../src/app/vista-previa/route.ts');
    const { requireStaffEditor, saveStaffDraft } = await import('../src/staff-drafts.ts');
    const payload = await getPayload({ config });
    await payload.db.migrate();
    const { D1 } = await persistence();
    const grants = await Promise.all((['editor', 'publisher', 'reader'] as const).map(role => payload.create({
      collection: 'users', data: { name: role, active: true, role, oidcIssuer: issuer, oidcSubject: role, email: role + '@example.test' },
    })));
    const [editor, publisher] = grants;
    const content = { category: 'event' as const, slug, title: 'Versión pública', intro: 'Introducción publicada',
      start: '2099-12-02T00:00:00.000Z', location: 'Pueblo Mágico', showInAgenda: true, _status: 'published' as const,
      image: '/uploads/events/colibri/pueblo-magico-aereo.jpg', alt: 'Vista aérea del predio',
      ctaLabel: 'Reservar', ctaUrl: 'https://wa.me/543536569598',
      sections: [{ title: 'Programa', text: 'Contenido independiente' }] };
    const event = await payload.create({ collection: 'experiences', overrideAccess: false, draft: false,
      user: { ...publisher!, collection: 'users' }, data: content });
    const id = String(event.id);
    const nativeDraft = await payload.update({ collection: 'experiences', id, overrideAccess: false, draft: true,
      user: { ...editor!, collection: 'users' }, data: { intro: 'Introducción del editor' } });

    function cookie(subject: string) {
      return sealWebsiteValue({
        issuer, subject, email: subject + '@example.test', displayName: subject,
        expiresAt: Math.floor(Date.now() / 1000) + 900,
      }, sessionSecret).then(token => websiteCookieName('session', new URL(origin), 'magico_payload') + '=' + token);
    }
    const api = async (action: string, input: object = {}, options: {
      subject?: string; time?: number; origin?: string; proofOrigin?: string; alter?: boolean;
      action?: string; bearer?: string; browserOrigin?: string; huella?: boolean;
    } = {}) => {
      const body = JSON.stringify({ version: 1, installation, conversation: options.huella ? conversation.replace('8c75', '8c77') : conversation,
        slug: options.huella ? huellaPilotSlug : slug, actor: 'staff-' + (options.subject ?? 'editor'),
        action, ...input });
      const claims = [options.proofOrigin ?? origin, installation, issuer, options.subject ?? 'editor', 'Fixture',
        Math.floor(Date.now() / 1000) + (options.time ?? 0), createHash('sha256').update(body).digest('hex')];
      const proof = 'cms-staff-draft-v1.' + Buffer.from(JSON.stringify(claims)).toString('base64url');
      const signature = await crypto.subtle.sign('Ed25519', key.privateKey, new TextEncoder().encode(proof));
      const route = options.action ?? action;
      return (options.huella ? native : POST)(new Request((options.origin ?? origin) + '/payload-dev/api/v1/' +
        (options.huella ? 'native-huella' : 'payload') + '/editorial/' + route, {
        method: 'POST', body: options.alter ? body + ' ' : body,
        headers: { Authorization: 'Bearer ' + (options.bearer ?? secret), 'Content-Type': 'application/json',
          'X-CMS-Staff-Draft': proof + '.' + Buffer.from(signature).toString('base64url'),
          ...(options.browserOrigin ? { Origin: options.browserOrigin } : {}) },
      }), { params: Promise.resolve({ action: route }) });
    };
    const load = async () => {
      const response = await api('open', { id });
      assert.equal(response.status, 200, await response.clone().text());
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
      return (await response.json()).entry;
    };
    const redeemAs = async (url: string, subject?: string) => redeem(new Request(url.split('#')[0]!, {
      method: 'POST', body: JSON.stringify({ token: new URL(url).hash.slice(1) }),
      headers: { Origin: origin, 'Content-Type': 'application/json', ...(subject ? { Cookie: await cookie(subject) } : {}) },
    }));

    const original = await load();
    assert.equal(original.draft.intro, nativeDraft.intro);
    assert.equal(original.draft.title, event.title);
    assert.ok(original.publishedRevision);
    assert.equal((await api('open', { slug: 'ordinary-event' })).status, 400);
    assert.equal((await api('open', {}, { subject: 'reader' })).status, 403);
    assert.equal((await api('open', {}, { subject: 'unlinked' })).status, 403);
    assert.equal((await api('open', {}, { time: -61 })).status, 403);
    assert.equal((await api('open', {}, { time: 16 })).status, 403);
    assert.equal((await api('open', {}, { alter: true })).status, 403);
    assert.equal((await api('open', {}, { bearer: 'incorrect' })).status, 403);
    assert.equal((await api('open', {}, { proofOrigin: 'https://experienciamagico.com' })).status, 403);
    assert.equal((await api('open', {}, { browserOrigin: origin })).status, 403);
    assert.equal((await api('open', {}, { origin: 'https://experienciamagico.com' })).status, 404);
    assert.equal((await api('open', { id }, { action: 'access' })).status, 400);
    assert.equal((await api('publish', { id })).status, 404);
    assert.equal((await api('access', { id })).status, 200);

    const edit = (current = original, title = 'Título para revisar') => ({ id, expectedRevision: current.revision,
      expectedPublishedRevision: current.publishedRevision, operationId: crypto.randomUUID(), patch: { title } });
    assert.equal((await api('save', { ...edit(), expectedPublishedRevision: null })).status, 409);
    assert.equal((await api('save', { ...edit(), patch: { title: 'Nuevo', intro: 'Otra edición' } })).status, 400);
    const change = edit();
    const competing = edit(original, 'Otra edición');
    const replies = await Promise.all([api('save', change), api('save', competing)]);
    assert.deepEqual(replies.map(response => response.status).sort(), [200, 409]);
    const winning = replies[0]!.ok ? change : competing;
    const saved = await load();
    assert.deepEqual(saved.draft, { ...original.draft, title: winning.patch.title });
    assert.equal(saved.publishedRevision, original.publishedRevision);
    assert.ok(saved.revision > original.revision);
    assert.equal(saved.lastOperationId, winning.operationId);
    const retry = await api('save', winning);
    assert.equal(retry.status, 200, await retry.clone().text());
    assert.deepEqual((await retry.json()).entry, saved);
    assert.equal((await api('save', { ...winning, conversation: conversation.replace(/.$/, 'a') })).status, 409);
    assert.equal((await api('save', { ...winning, patch: { title: 'Otro contenido' } })).status, 409);
    assert.equal((await payload.findByID({ collection: 'experiences', id, draft: true, depth: 0 })).lastEditedBy, editor!.id);
    const audit = await D1.prepare('SELECT actor, conversation, subject FROM payload_staff_operations WHERE operation_id = ?')
      .bind(winning.operationId).first();
    assert.deepEqual(audit, { actor: 'staff-editor', conversation, subject: 'editor' });
    const visible = await payload.findByID({ collection: 'experiences', id, draft: false });
    assert.equal(visible.title, content.title);
    assert.equal(visible.intro, content.intro);

    const previewResponse = await api('preview', { id, revision: saved.revision, ttlSeconds: 900 });
    assert.equal(previewResponse.status, 200);
    const { preview } = await previewResponse.json();
    assert.match(preview.url, /^https:\/\/cms-dev-pilot\.pueblo-magico-web-2pw\.pages\.dev\/payload-dev\/vista-previa#/);
    assert.ok(Math.abs(Date.parse(preview.expiresAt) - Date.now() - 900_000) < 1500);
    assert.equal(shell(new Request(preview.url)).status, 200);
    assert.equal((await redeemAs(preview.url)).status, 401);
    assert.equal((await redeemAs(preview.url, 'publisher')).status, 404);
    const redeemed = await redeemAs(preview.url, 'editor');
    assert.equal(redeemed.status, 200, await redeemed.clone().text());
    assert.match(await redeemed.text(), /Contenido independiente/);
    const now = Date.now;
    const clock = t.mock.method(Date, 'now', () => now() + 901_000);
    assert.equal((await redeemAs(preview.url, 'editor')).status, 404);
    clock.mock.restore();

    const stale = edit(saved);
    await payload.update({ collection: 'experiences', id, overrideAccess: false, draft: true,
      user: { ...editor!, collection: 'users' }, data: { intro: 'Edición en el editor nativo' } });
    assert.equal((await api('save', stale)).status, 409);
    assert.equal((await redeemAs(preview.url, 'editor')).status, 404);
    const latest = await load();
    assert.equal(latest.draft.title, winning.patch.title);
    assert.equal(latest.draft.intro, 'Edición en el editor nativo');

    // An admin save and a Staff Portal save create revisions of the exact same native Payload document.
    const actor = { ...editor!, collection: 'users' as const };
    const pilot = await payload.create({ collection: 'experiences', draft: true, user: actor, overrideAccess: false,
      data: { title: 'Huella Sonora', slug: huellaPilotSlug, category: 'retreat', showInAgenda: false, layoutSections: initialHuellaLayout() } });
    const pilotId = String(pilot.id);
    const huella = (action: string, body: object = {}) => api(action, body, { huella: true });
    const pilotRead = await huella('open');
    assert.equal(pilotRead.status, 200, await pilotRead.clone().text());
    const beforeAdmin = (await pilotRead.json()).entry;
    assert.equal(beforeAdmin.id, pilotId);
    assert.equal((await api('open', { slug: huellaPilotSlug })).status, 404);
    assert.equal((await api('open', {}, { huella: true, subject: 'reader' })).status, 403);
    assert.equal((await huella('open', { id })).status, 404);
    const adminChange = editHuellaLayout(beforeAdmin.layout, [
      { op: 'move', id: 'program', parent: null, index: 2 },
      { op: 'set', id: 'explore-items-1', property: 'src', value: '/exe6.jpeg' },
    ]).layout;
    await payload.update({ collection: 'experiences', id: pilotId, draft: true, overrideAccess: false, user: actor,
      data: { layoutSections: adminChange } });
    const afterAdmin = (await (await huella('open', { id: pilotId })).json()).entry;
    assert.ok(afterAdmin.revision > beforeAdmin.revision);
    assert.deepEqual(afterAdmin.layout, adminChange);
    const proposed = await huella('amend', { id: pilotId, revision: afterAdmin.revision, operations: [
      { op: 'set', id: 'explore-items-1', property: 'title', value: 'Escucha en grupo' },
    ] });
    assert.equal(proposed.status, 200, await proposed.clone().text());
    const { candidate } = await proposed.json();
    const input = { id: pilotId, revision: afterAdmin.revision, operationId: crypto.randomUUID(), layout: candidate.layout };
    assert.equal((await huella('save', { ...input, revision: beforeAdmin.revision })).status, 409);
    assert.deepEqual((await payload.findByID({ collection: 'experiences', id: pilotId, draft: true })).layoutSections, adminChange);
    const committedHuella = await huella('save', input);
    assert.equal(committedHuella.status, 200, await committedHuella.clone().text());
    assert.equal((await huella('save', input)).status, 200);
    const versionHistory = await payload.findVersions({ collection: 'experiences', where: { parent: { equals: pilot.id } } });
    assert.ok(versionHistory.docs.some(version => JSON.stringify(version.version.layoutSections) === JSON.stringify(candidate.layout)));
    const reread = (await (await huella('open', { id: pilotId })).json()).entry;
    assert.equal(reread.lastOperationId, input.operationId);
    assert.deepEqual(reread.layout, candidate.layout);
    assert.equal((await huella('preview', { id: pilotId, revision: beforeAdmin.revision })).status, 409);
    const previewLink = (await (await huella('preview', { id: pilotId, revision: reread.revision })).json()).preview;
    assert.equal(previewLink.url, `${origin}/payload-dev/vista-previa/experiences/${pilotId}?revision=${reread.revision}`);
    await assert.rejects(payload.update({ collection: 'experiences', id: pilotId, draft: false, overrideAccess: false,
      user: { ...publisher!, collection: 'users' }, data: { _status: 'published', layoutSections: adminChange } }), { status: 403 });

    const identity = { issuer, subject: 'editor' };
    const grantBeforeRevocation = await requireStaffEditor(payload, identity);
    const interrupted = edit(latest);
    const dbWithRevocation = {
      ...D1, prepare: D1.prepare.bind(D1),
      async batch(statements: Parameters<typeof D1.batch>[0]) {
        await payload.update({ collection: 'users', id: editor!.id, data: { active: false } });
        return D1.batch(statements);
      },
    } as typeof D1;
    await assert.rejects(saveStaffDraft(payload, dbWithRevocation, grantBeforeRevocation, {
      ...identity, ...interrupted, slug, conversation, actor: 'staff-editor', action: 'save',
      requestHash: 'fixture', patch: { field: 'title', value: interrupted.patch.title },
    }), { status: 403 });
    assert.equal(await D1.prepare('SELECT 1 FROM payload_staff_operations WHERE operation_id = ?')
      .bind(interrupted.operationId).first(), null);
    assert.equal((await api('save', edit(latest))).status, 403);
    assert.equal((await api('access', { id })).status, 403);
    process.env.PAYLOAD_STAFF_API_ENABLED = 'false';
    assert.equal((await api('open')).status, 404);
    assert.equal(shell(new Request(preview.url)).status, 404);
    assert.equal((await payload.findByID({ collection: 'experiences', id, draft: true })).intro, latest.draft.intro);
  } finally { await closeLocalPersistence(); }
});
