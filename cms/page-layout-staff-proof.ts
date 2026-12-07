import { CmsError } from './content.ts';
import { hash, parseCmsBody, rawCmsBody, type Env } from './store.ts';
import { sharedEditorPilot } from './payload-shared-paths.ts';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const installation = 'pueblo-magico';
const stableId = /^[A-Za-z0-9_-]{1,128}$/;
const chatId = /^[a-f0-9]{8}-[a-f0-9]{4}-8c76-[a-f0-9]{4}-[a-f0-9]{12}$/;
const denied = () => new CmsError(403, 'Tu cuenta necesita permiso de edición del CMS.', 'staff_editor_required');
function base64(value: string) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
}

export async function verifyLayoutStaff(request: Request, env: Env, action: string) {
  const expected = 'Bearer ' + (env.PAYLOAD_STAFF_SERVICE_KEY ?? '');
  const supplied = request.headers.get('Authorization') ?? '';
  if (request.headers.has('Origin') || request.headers.has('Cookie') || expected.length < 39 || supplied.length !== expected.length) throw denied();
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  if (difference) throw denied();
  const stamp = request.headers.get('X-CMS-Staff-Draft') ?? '';
  const [prefix, claims, signature, more] = stamp.split('.');
  const key = env.PAYLOAD_STAFF_PUBLIC_KEY ?? '';
  if (stamp.length > 4096 || prefix !== 'cms-staff-draft-v1' || !/^[A-Za-z0-9_-]+$/.test(claims ?? '')
    || !/^[A-Za-z0-9_-]{86}$/.test(signature ?? '') || more !== undefined || !/^[A-Za-z0-9_-]{43}$/.test(key)) throw denied();
  const raw = await rawCmsBody(request);
  let issuer: string, subject: string;
  try {
    const verifier = await crypto.subtle.importKey('raw', base64(key), 'Ed25519', false, ['verify']);
    if (!await crypto.subtle.verify('Ed25519', verifier, base64(signature), encoder.encode(prefix + '.' + claims))) throw denied();
    const identity: unknown = JSON.parse(decoder.decode(base64(claims)));
    if (!Array.isArray(identity) || identity.length !== 7) throw denied();
    const [origin, tenant, issuedBy, id, name, timestamp, digest] = identity;
    const now = Math.floor(Date.now() / 1000);
    if (origin !== sharedEditorPilot || tenant !== installation || !env.MAGICO_AUTH_ISSUER || issuedBy !== env.MAGICO_AUTH_ISSUER
      || typeof id !== 'string' || !stableId.test(id) || typeof name !== 'string' || name.length > 240
      || !Number.isSafeInteger(timestamp) || timestamp < now - 60 || timestamp > now + 15 || digest !== await hash(raw)) throw denied();
    issuer = issuedBy; subject = id;
  } catch { throw denied(); }
  const input = parseCmsBody(raw);
  if (input.action !== action || input.version !== 1 || input.installation !== installation
    || typeof input.actor !== 'string' || !stableId.test(input.actor) || typeof input.conversation !== 'string' || !chatId.test(input.conversation)) throw denied();
  // This is the native Payload users collection bound to this Website deployment.
  const grant = await env.PAYLOAD_D1?.prepare(`SELECT id FROM users WHERE oidc_issuer=? AND oidc_subject=?
    AND active=1 AND role IN ('editor','publisher','admin') LIMIT 1`).bind(issuer, subject).first();
  if (!grant) throw denied();
  return { input, identity: { issuer, subject } };
}
