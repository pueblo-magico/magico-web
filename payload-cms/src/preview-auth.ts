import { escape } from '../../cms/escape.ts';
import { payloadPath } from './paths.ts';

export function previewReturnTo(value: string | undefined) {
  if (!value || !value.startsWith('/') || /[\\\u0000-\u0020\u007f#]/u.test(value)) return undefined;
  const path = payloadPath('/vista-previa');
  if (value === path) return path;
  const [pathname, search, extra] = value.split('?');
  if (!pathname?.startsWith(path + '/') || extra !== undefined
    || !/^\/(?:experiences|proposals)\/[1-9]\d{0,15}$/u.test(pathname.slice(path.length))) return undefined;
  if (search === undefined) return pathname;
  if (!/^revision=[1-9]\d{0,15}$/u.test(search) || !Number.isSafeInteger(Number(search.slice('revision='.length)))) return undefined;
  return pathname + '?' + search;
}

export function previewLoginUrl(destination: string) {
  return payloadPath('/api/v1/auth/login') + '?' + new URLSearchParams({ returnTo: destination });
}

export function previewSignIn(destination: string, headers: HeadersInit, panel = false) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'text/html; charset=utf-8');
  responseHeaders.set('Content-Security-Policy', "default-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Ingresá para ver el borrador</title></head><body><main><h1>Ingresá para ver el borrador</h1>
    <p>Usá tu cuenta de Mágico Auth con acceso a Payload.</p><p><a href="${escape(previewLoginUrl(destination))}"${panel ? ' target="_blank" rel="noopener noreferrer"' : ''}>Continuar con Mágico Auth</a></p>
    </main></body></html>`, { status: 401, headers: responseHeaders });
}
