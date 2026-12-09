import { randomBase64Url, sealWebsiteValue, unsealWebsiteValue } from '../../functions/_lib/websiteAuthCrypto.ts';
import { escape } from '../../cms/escape.ts';
import { previewLoginUrl } from './preview-auth.ts';
import { rehearsalSlug } from './content.ts';
import { payloadPath } from './paths.ts';
import { authConfig, pilotOrigin, privateHeaders } from './runtime.ts';
import { isRecord, missing, positive, previewTTL, type StaffInput } from './staff-proof.ts';

const previewPath = () => payloadPath('/vista-previa');
const purpose = 'payload-staff-preview-v1';
const tokenSecret = () => purpose + ':' + authConfig().sessionSecret;

export async function createStaffPreview(input: Extract<StaffInput, { action: 'preview' }>) {
  const expires = Math.floor(Date.now() / 1000) + previewTTL;
  const token = await sealWebsiteValue({
    purpose, origin: pilotOrigin, expires,
    issuer: input.issuer, subject: input.subject, id: input.id, slug: input.slug, revision: input.revision,
  }, tokenSecret());
  return { url: pilotOrigin + previewPath() + '#' + token, expiresAt: new Date(expires * 1000).toISOString() };
}

export async function readStaffPreview(value: unknown) {
  if (!isRecord(value) || typeof value.token !== 'string' || !/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{16,2000}$/.test(value.token)) {
    throw missing();
  }
  const grant = await unsealWebsiteValue(value.token, tokenSecret()).catch(() => null);
  if (!isRecord(grant) || grant.purpose !== purpose || grant.origin !== pilotOrigin
    || !positive(grant.expires) || grant.expires <= Math.floor(Date.now() / 1000)
    || typeof grant.issuer !== 'string' || typeof grant.subject !== 'string'
    || typeof grant.id !== 'string' || !rehearsalSlug(grant.slug) || !positive(grant.revision)) throw missing();
  return { issuer: grant.issuer, subject: grant.subject, id: grant.id, slug: grant.slug, revision: grant.revision };
}

export function previewShell() {
  const nonce = randomBase64Url();
  const login = escape(previewLoginUrl(payloadPath('/vista-previa')));
  // The fragment stays in the browser until redemption in a same-origin body.
  // Only the escaped, server-rendered preview HTML is used to replace the shell.
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Vista previa · Payload DEV</title></head><body><main>
    <h1>Vista previa de Payload</h1><p id="status" role="status">Abriendo el borrador…</p>
    <p id="login" hidden><a href="${login}">Continuar con Mágico Auth</a></p>
    </main><script nonce="${nonce}">
    (async () => {
      const status = document.getElementById('status');
      const key = 'magico.payload.preview';
      let token = location.hash.slice(1);
      try {
        token ||= sessionStorage.getItem(key) || '';
        sessionStorage.removeItem(key);
        if (token && token.length <= 2017) history.replaceState(null, '', location.pathname + '#' + token);
      } catch {}
      if (token && token.length <= 2017) {
        try {
          const response = await fetch(location.pathname, {
            method: 'POST', credentials: 'same-origin', redirect: 'error',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token })
          });
          if (response.ok && response.headers.get('Content-Type')?.startsWith('text/html')) {
            const preview = await response.text();
            document.open();
            document.write(preview);
            document.close();
            return;
          }
          if (response.status === 401) {
            status.textContent = 'Ingresá con la misma cuenta que generó el enlace en Staff Portal.';
            const login = document.getElementById('login');
            login.hidden = false;
            login.querySelector('a').addEventListener('click', () => {
              try { sessionStorage.setItem(key, token); } catch {}
            });
            return;
          }
        } catch {}
      }
      status.textContent = 'El enlace ya no está disponible. Pedí una nueva vista previa desde Staff Portal.';
    })();
    </script></body></html>`, { headers: { ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' https:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`,
    } });
}
