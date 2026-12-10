// Segunda mitad del flujo de login de Decap CMS (ver functions/auth.ts).
// GitHub redirige acá con ?code=...&state=...; canjeamos el code por un
// access_token y se lo pasamos de vuelta a la ventana del CMS via postMessage.

import { unsealWebsiteValue } from './_lib/websiteAuthCrypto.ts';

const oauthTransactionCookie = '__Host-cms_oauth_transaction';

interface OAuthTransaction {
  readonly origin: string;
  readonly state: string;
}

function readCookie(request: any, name: string): string | null {
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? match[1] : null;
}

function parseTransaction(value: unknown): OAuthTransaction | null {
  if (!value || typeof value !== 'object') return null;
  const transaction = value as Record<string, unknown>;
  if (typeof transaction.origin !== 'string' || typeof transaction.state !== 'string' || !transaction.state) return null;
  try {
    if (new URL(transaction.origin).origin !== transaction.origin) return null;
  } catch {
    return null;
  }
  return { origin: transaction.origin, state: transaction.state };
}

async function readTransaction(request: any, secret: unknown): Promise<OAuthTransaction | null> {
  const sealed = readCookie(request, oauthTransactionCookie);
  if (!sealed || typeof secret !== 'string' || !secret) return null;
  try {
    return parseTransaction(await unsealWebsiteValue(sealed, secret));
  } catch {
    return null;
  }
}

function renderResult(
  provider: string,
  payload: Record<string, unknown>,
  status: 'success' | 'error',
  expectedOrigin: string,
) {
  const message = `authorization:${provider}:${status}:${JSON.stringify(payload)}`;
  return `<!doctype html><html><body>
<script>
  (function() {
    const expectedOrigin = ${JSON.stringify(expectedOrigin)};
    const opener = window.opener;
    if (!opener) return;
    function receiveMessage(event) {
      if (event.source !== opener || event.origin !== expectedOrigin) return;
      opener.postMessage(${JSON.stringify(message)}, expectedOrigin);
      window.removeEventListener('message', receiveMessage, false);
    }
    window.addEventListener('message', receiveMessage, false);
    opener.postMessage('authorizing:${provider}', expectedOrigin);
  })();
</script>
</body></html>`;
}

export async function onRequestGet({ request, env }: any) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const transaction = await readTransaction(request, env.GITHUB_CLIENT_SECRET);
  const expectedOrigin = transaction?.origin === url.origin ? transaction.origin : url.origin;

  if (!code || !state || !transaction || state !== transaction.state || transaction.origin !== url.origin) {
    return new Response(renderResult('github', { message: 'Estado inválido — reintentá el login.' }, 'error', expectedOrigin), {
      headers: { 'Content-Type': 'text/html' },
    });
  }

  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });

  const tokenData = await tokenRes.json() as { access_token?: string; error_description?: string };

  if (!tokenData.access_token) {
    return new Response(
      renderResult(
        'github',
        { message: tokenData.error_description || 'No se pudo obtener el token de GitHub.' },
        'error',
        expectedOrigin,
      ),
      { headers: { 'Content-Type': 'text/html' } }
    );
  }

  return new Response(
    renderResult('github', { token: tokenData.access_token, provider: 'github' }, 'success', expectedOrigin),
    {
      headers: {
        'Content-Type': 'text/html',
        'Set-Cookie': `${oauthTransactionCookie}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
      },
    }
  );
}
