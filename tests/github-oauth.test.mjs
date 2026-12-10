import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { onRequestGet as beginGithubOAuth } from '../functions/auth.ts';
import { onRequestGet as completeGithubOAuth } from '../functions/callback.ts';
import { unsealWebsiteValue } from '../functions/_lib/websiteAuthCrypto.ts';

const origin = 'https://experienciamagico.com';
const env = {
  GITHUB_CLIENT_ID: 'github-client',
  GITHUB_CLIENT_SECRET: 'github-client-secret',
};

async function beginTransaction() {
  const response = await beginGithubOAuth({ request: new Request(origin + '/auth'), env });
  const location = new URL(response.headers.get('Location'));
  const cookie = response.headers.get('Set-Cookie');
  const cookiePair = cookie.split(';', 1)[0];
  const sealedTransaction = cookiePair.slice(cookiePair.indexOf('=') + 1);
  return { cookie, cookiePair, location, response, sealedTransaction };
}

test('GitHub OAuth seals its state and exact CMS origin in a host-only transaction', async () => {
  const transaction = await beginTransaction();

  assert.equal(transaction.response.status, 302);
  assert.equal(transaction.location.origin, 'https://github.com');
  assert.equal(transaction.location.searchParams.get('redirect_uri'), origin + '/callback');
  assert.equal(transaction.location.searchParams.get('scope'), 'repo,user');
  assert.match(transaction.cookie, /^__Host-cms_oauth_transaction=/);
  assert.match(transaction.cookie, /; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=600$/);
  assert.deepEqual(await unsealWebsiteValue(transaction.sealedTransaction, env.GITHUB_CLIENT_SECRET), {
    origin,
    state: transaction.location.searchParams.get('state'),
  });
});

test('GitHub OAuth only hands its token to the initiating CMS origin and window', async t => {
  const transaction = await beginTransaction();
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(JSON.parse(options.body).code, 'valid-code');
    return Response.json({ access_token: 'repository-token' });
  });
  const callback = new Request(origin + '/callback?' + new URLSearchParams({
    code: 'valid-code',
    state: transaction.location.searchParams.get('state'),
  }), { headers: { Cookie: transaction.cookiePair } });
  const response = await completeGithubOAuth({ request: callback, env });
  const html = await response.text();
  const script = html.match(/<script>([\s\S]+)<\/script>/)[1];
  const posts = [];
  const listeners = new Map();
  const opener = { postMessage: (...args) => posts.push(args) };
  vm.runInNewContext(script, { window: {
    addEventListener: (name, listener) => listeners.set(name, listener),
    opener,
    removeEventListener: (name) => listeners.delete(name),
  } });

  assert.deepEqual(posts, [['authorizing:github', origin]]);
  listeners.get('message')({ origin: 'https://attacker.example', source: opener });
  listeners.get('message')({ origin, source: {} });
  assert.equal(posts.length, 1);
  listeners.get('message')({ origin, source: opener });
  assert.deepEqual(posts, [
    ['authorizing:github', origin],
    ['authorization:github:success:{"token":"repository-token","provider":"github"}', origin],
  ]);
  assert.equal(listeners.has('message'), false);
  assert.doesNotMatch(html, /postMessage\([^)]*,\s*['"]\*['"]\)/);
});

test('GitHub OAuth rejects a transaction replayed on another callback origin', async t => {
  const transaction = await beginTransaction();
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('A mismatched transaction must not exchange a code.');
  });
  const callback = new Request('https://preview.example/callback?' + new URLSearchParams({
    code: 'valid-code',
    state: transaction.location.searchParams.get('state'),
  }), { headers: { Cookie: transaction.cookiePair } });
  const response = await completeGithubOAuth({ request: callback, env });
  const html = await response.text();

  assert.equal(fetch.mock.callCount(), 0);
  assert.match(html, /authorization:github:error:/);
  assert.match(html, /const expectedOrigin = "https:\/\/preview\.example";/);
  assert.doesNotMatch(html, /repository-token/);
});
