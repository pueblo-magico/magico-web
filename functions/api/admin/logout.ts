// Cloudflare Pages Function — cierra la sesión del Panel de Reservas
// borrando la cookie. Ver functions/api/admin/login.ts.

import { clearSessionCookieHeader } from '../../_lib/session';
import { requireAuth } from '../../_lib/authGuard';

export async function onRequestPost({ request, env }: any) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Set-Cookie': clearSessionCookieHeader() },
  });
}
