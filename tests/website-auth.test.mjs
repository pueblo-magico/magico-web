import test from 'node:test';
import assert from 'node:assert/strict';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

import { onRequestPost as logout } from '../functions/api/v1/auth/logout.ts';
import { onRequestGet as readWebsiteSessionResponse } from '../functions/api/v1/session.ts';
import { readWebsiteAuthConfig } from '../functions/_lib/websiteAuthConfig.ts';
import { previewReturnTo } from '../payload-cms/src/preview-auth.ts';
import { serializeWebsiteCookie, websiteCookieName } from '../functions/_lib/websiteAuthCookies.ts';
import { sealWebsiteValue, unsealWebsiteValue } from '../functions/_lib/websiteAuthCrypto.ts';
import {
  beginWebsiteLogin,
  cmsLoginDestination,
  completeWebsiteCallback,
  fetchWebsiteOidcUserInfo,
  parseWebsiteOidcProfile,
  readWebsiteSession,
  websiteLoginIsPopup,
} from '../functions/_lib/websiteOidc.ts';

const config = {
  appBaseUrl: new URL('https://dev.pueblo-magico-web.pages.dev'),
  clientId: 'website-client',
  issuer: 'https://magico-auth.example.com',
  sessionSecret: 'a-secure-website-session-secret-32-characters',
};

test('website auth config rejects unsafe URLs and short secrets', () => {
  assert.throws(() => readWebsiteAuthConfig({
    MAGICO_AUTH_CLIENT_ID: 'client',
    MAGICO_AUTH_ISSUER: 'https://magico-auth.example.com',
    WEBSITE_BASE_URL: 'https://dev.pueblo-magico-web.pages.dev?redirect=https://attacker.example',
    WEBSITE_SESSION_SECRET: config.sessionSecret,
  }), /invalid_website_base_url/);
  assert.throws(() => readWebsiteAuthConfig({
    MAGICO_AUTH_CLIENT_ID: 'client',
    MAGICO_AUTH_ISSUER: 'https://magico-auth.example.com',
    WEBSITE_BASE_URL: 'https://dev.pueblo-magico-web.pages.dev',
    WEBSITE_SESSION_SECRET: 'short',
  }), /invalid_website_session_secret/);
});

test('website session values are encrypted and tamper evident', async () => {
  const sealed = await sealWebsiteValue({ subject: 'user-1' }, config.sessionSecret);
  assert.doesNotMatch(sealed, /user-1/);
  assert.deepEqual(await unsealWebsiteValue(sealed, config.sessionSecret), { subject: 'user-1' });
  await assert.rejects(() => unsealWebsiteValue(`${sealed}x`, config.sessionSecret), /invalid_website_sealed_value/);
});

test('website login uses authorization code, PKCE and an HttpOnly transaction cookie', async (context) => {
  const originalFetch = globalThis.fetch;
  context.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({
    authorization_endpoint: 'https://magico-auth.example.com/oauth/v2/authorize',
    issuer: config.issuer,
    jwks_uri: 'https://magico-auth.example.com/oauth/v2/keys',
    token_endpoint: 'https://magico-auth.example.com/oauth/v2/token',
    userinfo_endpoint: 'https://magico-auth.example.com/oidc/v1/userinfo',
  }), { status: 200 });

  const response = await beginWebsiteLogin(config);
  const location = new URL(response.headers.get('Location'));
  assert.equal(response.status, 302);
  assert.equal(location.searchParams.get('response_type'), 'code');
  assert.equal(location.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(location.searchParams.get('redirect_uri'), 'https://dev.pueblo-magico-web.pages.dev/api/v1/auth/callback');
  assert.match(response.headers.get('Set-Cookie'), /__Host-magico_web_transaction=/);
  assert.match(response.headers.get('Set-Cookie'), /HttpOnly/);
  assert.match(response.headers.get('Set-Cookie'), /Secure/);
  assert.doesNotMatch(response.headers.get('Set-Cookie'), /codeVerifier/);

  const payload = await beginWebsiteLogin({ ...config, scope: {
    accountPath: '/payload-dev/cuenta', cookieNamespace: 'magico_payload',
  } });
  assert.equal(new URL(payload.headers.get('Location')).searchParams.get('redirect_uri'),
    'https://dev.pueblo-magico-web.pages.dev/api/v1/auth/callback');
  assert.match(payload.headers.get('Set-Cookie'), /__Host-magico_payload_transaction=/);
  assert.doesNotMatch(payload.headers.get('Set-Cookie'), /__Host-magico_web_transaction=/);
});

test('account switching requests provider account selection', async (context) => {
  const originalFetch = globalThis.fetch;
  context.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({
    authorization_endpoint: 'https://magico-auth.example.com/oauth/v2/authorize',
    issuer: config.issuer,
    jwks_uri: 'https://magico-auth.example.com/oauth/v2/keys',
    token_endpoint: 'https://magico-auth.example.com/oauth/v2/token',
    userinfo_endpoint: 'https://magico-auth.example.com/oidc/v1/userinfo',
  }), { status: 200 });
  const response = await beginWebsiteLogin(config, 'select_account');
  assert.equal(new URL(response.headers.get('Location')).searchParams.get('prompt'), 'select_account');
});

test('OIDC returns the editor to its original CMS page and rejects outside destinations', async t => {
  const { publicKey, privateKey } = await generateKeyPair('ES256');
  const jwk = { ...await exportJWK(publicKey), kid: 'local-key', alg: 'ES256' };
  const appOrigin = config.appBaseUrl.origin;
  const entry = '/admin/contenido?editar=333&vista=previa';
  const login = value => new Request(appOrigin + '/api/v1/auth/login?' + new URLSearchParams({ returnTo: value }));
  const destination = cmsLoginDestination(login(entry), appOrigin);
  assert.equal(destination, entry);
  assert.equal(cmsLoginDestination(login(entry), 'https://other.test'), undefined);
  assert.equal(cmsLoginDestination(login('//other.test/admin/contenido'), appOrigin), undefined);
  assert.equal(cmsLoginDestination(login('/admin/contenido/../../cuenta'), appOrigin), undefined);
  assert.equal(websiteLoginIsPopup(login(entry), config.appBaseUrl), false);
  const popup = new Request(appOrigin + '/api/v1/auth/login?popup=1');
  assert.equal(websiteLoginIsPopup(popup, config.appBaseUrl), true);
  assert.equal(websiteLoginIsPopup(popup, new URL('https://other.test')), false);
  let idToken;
  const expectedCallback = appOrigin + '/api/v1/auth/callback';
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin, config.issuer);
    switch (url.pathname) {
      case '/.well-known/openid-configuration': return Response.json({
        issuer: config.issuer,
        authorization_endpoint: config.issuer + '/authorize',
        token_endpoint: config.issuer + '/token',
        jwks_uri: config.issuer + '/keys',
        userinfo_endpoint: config.issuer + '/userinfo',
      });
      case '/token':
        assert.equal(options.body.get('redirect_uri'), expectedCallback);
        return Response.json({ id_token: idToken, access_token: 'local-access-token', expires_in: 3600 });
      case '/keys': return Response.json({ keys: [jwk] });
      case '/userinfo': return Response.json({ sub: 'editor-1', name: 'Test Editor' });
      default: throw new Error('Unexpected authorization endpoint.');
    }
  });
  for (const popup of [false, true]) {
    const start = await beginWebsiteLogin(config, undefined, destination, popup);
    const parameters = new URL(start.headers.get('Location')).searchParams;
    idToken = await new SignJWT({ nonce: parameters.get('nonce') }).setProtectedHeader({ alg: 'ES256', kid: 'local-key' })
      .setIssuer(config.issuer).setSubject('editor-1').setAudience(config.clientId).setExpirationTime('5m').sign(privateKey);
    const cookie = start.headers.get('Set-Cookie').split(';')[0];
    const callback = new Request(appOrigin + '/api/v1/auth/callback?' + new URLSearchParams({
      state: parameters.get('state'), code: 'local-code',
    }), { headers: { Cookie: cookie } });
    const completed = await completeWebsiteCallback(callback, config);
    assert.equal(completed.status, popup ? 200 : 302);
    assert.equal(completed.headers.get('Location'), popup ? null : appOrigin + entry);
    if (popup) {
      assert.match(await completed.text(), /data-website-auth-completed/);
      assert.equal(completed.headers.get('Cache-Control'), 'no-store');
    }
    const sessionCookie = completed.headers.getSetCookie().find(value => value.startsWith('__Host-magico_web_session=')).split(';')[0];
    const session = await readWebsiteSession(new Request(appOrigin + entry, { headers: { Cookie: sessionCookie } }), config);
    assert.equal(session.subject, 'editor-1');
  }
  const payloadConfig = { ...config, sessionSecret: 'a-separate-payload-session-secret-fixture', scope: {
    accountPath: '/payload-dev/cuenta', cookieNamespace: 'magico_payload',
  }, validateReturnTo: previewReturnTo };
  const preview = '/vista-previa/experiences/9?revision=3680000000000000';
  for (const target of ['//foreign.example/vista-previa', '/vista-previa/experiences/9?revision=2&next=/cuenta',
    '/vista-previa/../cuenta', '/vista-previa#private-fragment', '/vista-previa/experiences/9?revision=9999999999999999']) {
    assert.equal(previewReturnTo(target), undefined);
  }
  for (const [target, end] of [[undefined, '/payload-dev/cuenta'], [preview, preview], ['/vista-previa', '/vista-previa'],
    ['https://foreign.example/vista-previa', '/payload-dev/cuenta']]) {
    const start = await beginWebsiteLogin(payloadConfig, undefined, target);
    const parameters = new URL(start.headers.get('Location')).searchParams;
    assert.equal(parameters.has('returnTo'), false);
    idToken = await new SignJWT({ nonce: parameters.get('nonce') }).setProtectedHeader({ alg: 'ES256', kid: 'local-key' })
      .setIssuer(config.issuer).setSubject('editor-1').setAudience(config.clientId).setExpirationTime('5m').sign(privateKey);
    const callback = new Request(expectedCallback + '?' + new URLSearchParams({
      state: parameters.get('state'), code: 'local-code',
    }), { headers: { Cookie: start.headers.get('Set-Cookie').split(';')[0] } });
    const completed = await completeWebsiteCallback(callback, payloadConfig);
    assert.equal(completed.headers.get('Location'), appOrigin + end);
    const payloadCookie = completed.headers.getSetCookie().find(value => value.startsWith('__Host-magico_payload_session=')).split(';')[0];
    const request = new Request(appOrigin + end, { headers: { Cookie: payloadCookie } });
    assert.equal((await readWebsiteSession(request, payloadConfig)).subject, 'editor-1');
    assert.equal(await readWebsiteSession(request, config), null);
  }
});

test('the Website account only exposes Staff Portal after a positive membership response', async t => {
  const origin = 'https://staff.example.test';
  const token = 'w'.repeat(32);
  const env = {
    MAGICO_AUTH_ISSUER: config.issuer,
    MAGICO_AUTH_CLIENT_ID: config.clientId,
    WEBSITE_BASE_URL: config.appBaseUrl.origin,
    WEBSITE_SESSION_SECRET: config.sessionSecret,
    WEBSITE_STAFF_PORTAL_ORIGIN: origin,
    WEBSITE_STAFF_MEMBERSHIP_TOKEN: token,
  };
  const subject = 'verified-account';
  const session = await sealWebsiteValue({
    subject, issuer: config.issuer, displayName: 'Example Staff',
    expiresAt: Math.floor(Date.now() / 1000) + 600,
  }, config.sessionSecret);
  const request = new Request(config.appBaseUrl.origin + '/api/v1/session', {
    headers: { Cookie: '__Host-magico_web_session=' + session, Authorization: 'Bearer browser-value' },
  });
  let response = () => Response.json({ allowed: true });
  const requestStaff = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.toString(), origin + '/api/v1/integrations/website/staff-membership');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'manual');
    const headers = new Headers(options.headers);
    assert.equal(headers.get('Authorization'), 'Bearer ' + token);
    assert.equal(headers.has('Cookie') || headers.has('Origin'), false);
    assert.deepEqual(JSON.parse(options.body), { issuer: config.issuer, subject });
    return response();
  });
  const expected = { status: 'authenticated', canAccessStaffPortal: true, user: { displayName: 'Example Staff' } };
  const allowed = await readWebsiteSessionResponse({ request, env });
  assert.equal(allowed.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await allowed.json(), expected);
  for (response of [
    () => Response.json({ allowed: false }),
    () => Response.json({ allowed: 'true' }),
    () => Response.redirect('https://other.example'),
    () => new Response('', { status: 503 }),
    () => { throw new Error('unavailable'); },
  ]) {
    const denied = await readWebsiteSessionResponse({ request, env });
    assert.deepEqual(await denied.json(), { ...expected, canAccessStaffPortal: false });
  }
  const before = requestStaff.mock.callCount();
  const absent = await readWebsiteSessionResponse({ request, env: { ...env, WEBSITE_STAFF_MEMBERSHIP_TOKEN: undefined } });
  assert.deepEqual(await absent.json(), { ...expected, canAccessStaffPortal: false });
  const anonymous = await readWebsiteSessionResponse({ request: new Request(request.url), env });
  assert.equal(anonymous.status, 401);
  assert.equal(requestStaff.mock.callCount(), before);
});

test('hard logout clears both cookies and uses the verified browser logout endpoint', async t => {
  const origin = config.appBaseUrl.origin;
  const env = {
    MAGICO_AUTH_ISSUER: config.issuer,
    MAGICO_AUTH_CLIENT_ID: config.clientId,
    WEBSITE_BASE_URL: origin,
    WEBSITE_SESSION_SECRET: config.sessionSecret,
  };
  let providerEndpoint = config.issuer + '/oidc/v1/end_session';
  const discovery = {
    issuer: config.issuer,
    authorization_endpoint: config.issuer + '/authorize',
    token_endpoint: config.issuer + '/token',
    jwks_uri: config.issuer + '/keys',
    userinfo_endpoint: config.issuer + '/userinfo',
  };
  const discover = t.mock.method(globalThis, 'fetch', async input => {
    assert.equal(String(input), config.issuer + '/.well-known/openid-configuration');
    return Response.json({ ...discovery, end_session_endpoint: providerEndpoint });
  });
  const request = (query = '', from = origin) => new Request(origin + '/api/v1/auth/logout' + query, {
    method: 'POST', headers: { Origin: from },
  });
  assert.equal((await logout({ request: request('?hard=1', 'https://other.test'), env })).status, 403);
  assert.equal((await logout({ request: request(), env })).status, 204);
  assert.equal(discover.mock.callCount(), 0);
  const confirmed = await logout({ request: request('?hard=1'), env });
  assert.equal(confirmed.status, 200);
  assert.deepEqual(await confirmed.json(), { endSessionUrl: providerEndpoint });
  assert.deepEqual(confirmed.headers.getSetCookie().map(value => value.split(';')[0]), [
    '__Host-magico_web_session=', '__Host-magico_web_transaction=',
  ]);
  assert.equal(confirmed.headers.get('Cache-Control'), 'no-store');

  providerEndpoint = 'https://other.test/end_session';
  const retry = await logout({ request: request('?hard=1'), env });
  assert.equal(retry.status, 503);
  assert.ok(retry.headers.getSetCookie().every(value => value.includes('Max-Age=0')));
  assert.deepEqual(await retry.json(), { error: 'provider_logout_unavailable' });
});

test('website session rejects expired and modified cookies', async () => {
  const cookieName = websiteCookieName('session', config.appBaseUrl);
  const expired = await sealWebsiteValue({
    displayName: 'Jas',
    expiresAt: Math.floor(Date.now() / 1_000) - 1,
    issuer: config.issuer,
    subject: 'user-1',
  }, config.sessionSecret);
  const expiredCookie = serializeWebsiteCookie({ appBaseUrl: config.appBaseUrl, maxAge: 60, name: cookieName, value: expired });
  assert.equal(await readWebsiteSession(new Request(config.appBaseUrl, { headers: { Cookie: expiredCookie } }), config), null);
  const modifiedCookie = serializeWebsiteCookie({ appBaseUrl: config.appBaseUrl, maxAge: 60, name: cookieName, value: `${expired}x` });
  assert.equal(await readWebsiteSession(new Request(config.appBaseUrl, { headers: { Cookie: modifiedCookie } }), config), null);
});

test('website profile prefers the verified userinfo name over an email fallback', () => {
  assert.deepEqual(parseWebsiteOidcProfile({
    email: 'test@example.com',
    name: 'Jasper Meyer',
    picture: 'https://images.example.com/jasper.jpg',
    sub: 'user-1',
  }), {
    displayName: 'Jasper Meyer',
    email: 'test@example.com',
    pictureUrl: 'https://images.example.com/jasper.jpg',
  });
  assert.equal(parseWebsiteOidcProfile({
    email: 'test@example.com',
    family_name: 'Meyer',
    given_name: 'Jasper',
  }).displayName, 'Jasper Meyer');
});

test('website userinfo validates the authenticated subject', async (context) => {
  const originalFetch = globalThis.fetch;
  context.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (_input, init) => {
    assert.equal(init.headers.Authorization, 'Bearer access-token');
    return new Response(JSON.stringify({ name: 'Jasper Meyer', sub: 'user-1' }), { status: 200 });
  };
  await assert.doesNotReject(() => fetchWebsiteOidcUserInfo({
    accessToken: 'access-token',
    endpoint: 'https://magico-auth.example.com/oidc/v1/userinfo',
    expectedSubject: 'user-1',
  }));
  await assert.rejects(() => fetchWebsiteOidcUserInfo({
    accessToken: 'access-token',
    endpoint: 'https://magico-auth.example.com/oidc/v1/userinfo',
    expectedSubject: 'another-user',
  }), /invalid_website_oidc_userinfo/);
});

test('website login rejects discovery from another issuer', async (context) => {
  const originalFetch = globalThis.fetch;
  context.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({
    authorization_endpoint: 'https://attacker.example/authorize',
    issuer: 'https://attacker.example',
    jwks_uri: 'https://attacker.example/keys',
    token_endpoint: 'https://attacker.example/token',
    userinfo_endpoint: 'https://attacker.example/userinfo',
  }), { status: 200 });
  await assert.rejects(() => beginWebsiteLogin(config), /invalid_website_oidc_discovery/);
});
