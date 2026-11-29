import { readWebsiteAuthConfig, type WebsiteAuthConfig, type WebsiteAuthEnv } from './websiteAuthConfig.ts';

export function websiteAuthJson(value: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(value, { headers: { 'Cache-Control': 'no-store', ...headers }, status });
}

export function unavailableWebsiteAuth(): Response {
  return websiteAuthJson({ error: { code: 'auth_unavailable', message: 'El ingreso no está disponible en este momento.' } }, 503);
}

export function websiteAuthFailure(): Response {
  return websiteAuthJson({ error: { code: 'auth_failed', message: 'No pudimos completar el ingreso. Volvé a intentarlo.' } }, 401);
}

export function websiteAuthPopupCompletion(cookies: readonly string[]): Response {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response('<!doctype html><html lang="es-AR"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Sesión iniciada · Pueblo Mágico</title>' +
    '<link rel="stylesheet" href="/cms-content.v1.css?v=5"><script defer src="/website-auth-popup.v1.js?v=2"></script>' +
    '</head><body data-website-auth-completed><main class="panel"><h1>Sesión iniciada</h1>' +
    '<p>Ya podés cerrar esta ventana y volver a Pueblo Mágico.</p><a href="/cuenta">Abrir mi cuenta</a></main></body></html>',
    { headers });
}

export function configuredWebsiteAuth(env: WebsiteAuthEnv): WebsiteAuthConfig | Response {
  try {
    return readWebsiteAuthConfig(env);
  } catch {
    return unavailableWebsiteAuth();
  }
}
