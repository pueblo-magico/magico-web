import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSessionCsrfToken,
  createSessionToken,
  verifySessionCsrfToken,
} from '../functions/_lib/session.ts';
import {
  configuredAdminOrigin,
  validateAdminMutationRequest,
} from '../functions/_lib/adminMutation.ts';

const secret = 'static-test-secret-with-at-least-thirty-two-characters';
const expectedOrigin = 'https://experienciamagico.com';

function mutation(headers = {}) {
  return new Request(`${expectedOrigin}/api/admin/usuarios`, {
    method: 'POST',
    headers: {
      Origin: expectedOrigin,
      'Sec-Fetch-Site': 'same-origin',
      'Content-Type': 'application/json',
      'X-CSRF-Token': 'present',
      ...headers,
    },
    body: '{}',
  });
}

test('CSRF tokens are bound to one admin session', async () => {
  const session = await createSessionToken('admin@example.com', secret);
  const otherSession = await createSessionToken('other@example.com', secret);
  const csrfToken = await createSessionCsrfToken(session, secret);

  assert.equal(await verifySessionCsrfToken(csrfToken, session, secret), true);
  assert.equal(await verifySessionCsrfToken(csrfToken, otherSession, secret), false);
  assert.equal(await verifySessionCsrfToken('not-base64!', session, secret), false);
});

test('sibling-origin and non-JSON mutations are rejected', async () => {
  const sibling = mutation({ Origin: 'https://reservas.experienciamagico.com' });
  assert.equal(validateAdminMutationRequest(sibling, expectedOrigin)?.status, 403);

  const sameSite = mutation({ 'Sec-Fetch-Site': 'same-site' });
  assert.equal(validateAdminMutationRequest(sameSite, expectedOrigin)?.status, 403);

  const textPlain = mutation({ 'Content-Type': 'text/plain' });
  assert.equal(validateAdminMutationRequest(textPlain, expectedOrigin)?.status, 415);

  const missingCsrf = mutation({ 'X-CSRF-Token': '' });
  assert.equal(validateAdminMutationRequest(missingCsrf, expectedOrigin)?.status, 403);
});

test('same-origin JSON mutations and authenticated reads remain accepted', () => {
  assert.equal(validateAdminMutationRequest(mutation(), expectedOrigin), null);

  const read = new Request(`${expectedOrigin}/api/admin/usuarios`);
  assert.equal(validateAdminMutationRequest(read, expectedOrigin), null);
  assert.equal(configuredAdminOrigin({}), expectedOrigin);
  assert.equal(configuredAdminOrigin({ WEBSITE_BASE_URL: 'https://dev.pueblo-magico-web.pages.dev' }), 'https://dev.pueblo-magico-web.pages.dev');
  assert.equal(configuredAdminOrigin({ WEBSITE_BASE_URL: 'https://example.com/admin' }), null);
});
