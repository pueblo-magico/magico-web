const PRODUCTION_ADMIN_ORIGIN = 'https://experienciamagico.com';

function jsonError(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function configuredAdminOrigin(env: { WEBSITE_BASE_URL?: string }): string | null {
  const configured = env.WEBSITE_BASE_URL?.trim() || PRODUCTION_ADMIN_ORIGIN;
  try {
    const url = new URL(configured);
    const localHttp = url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    if ((url.protocol !== 'https:' && !localHttp) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function isAdminMutation(request: Request): boolean {
  return !['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase());
}

export function validateAdminMutationRequest(request: Request, expectedOrigin: string): Response | null {
  if (!isAdminMutation(request)) return null;

  if (request.headers.get('Origin') !== expectedOrigin) {
    return jsonError('Origen no permitido.', 403);
  }
  if (request.headers.get('Sec-Fetch-Site') !== 'same-origin') {
    return jsonError('Contexto de solicitud no permitido.', 403);
  }

  const mediaType = request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') {
    return jsonError('Content-Type inválido — se espera application/json.', 415);
  }
  if (!request.headers.get('X-CSRF-Token')) {
    return jsonError('Token CSRF inválido.', 403);
  }

  return null;
}
