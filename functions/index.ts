const WEBSITE_ORIGIN = 'https://experienciamagico.com';
const STAFF_ORIGIN = 'https://admin.experienciamagico.com';

// Only the dedicated public homepage view may be framed by the production portal.
export async function onRequest({ request, next }: {
  request: Request; next: () => Promise<Response>;
}): Promise<Response> {
  const url = new URL(request.url);
  const response = await next();
  if (request.method !== 'GET' || url.origin !== WEBSITE_ORIGIN || url.pathname !== '/' ||
    url.searchParams.get('staff-embed') !== '1' || response.status !== 200 ||
    !response.headers.get('Content-Type')?.includes('text/html')) return response;

  const headers = new Headers(response.headers);
  headers.delete('X-Frame-Options');
  headers.append('Content-Security-Policy', `frame-ancestors ${STAFF_ORIGIN}`);
  headers.set('Cache-Control', 'private, no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
