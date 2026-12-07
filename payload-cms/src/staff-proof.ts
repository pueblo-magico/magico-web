import { timingSafeEqual } from 'node:crypto';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { rehearsalSlug } from './content.ts';
import { payloadPath } from './paths.ts';
import { authConfig, installation, pilotOrigin } from './runtime.ts';
import { huellaPilotSlug, type HuellaLayout } from '../../src/huella-sonora/layout.ts';

export class StaffEditorialError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

export const denied = () => new StaffEditorialError(403, 'staff_editor_required');
export const invalid = () => new StaffEditorialError(400, 'invalid_staff_request');
export const stale = () => new StaffEditorialError(409, 'draft_revision_changed');
export const missing = () => new StaffEditorialError(404, 'payload_entry_not_found');
const utf8 = new TextEncoder();
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const pilotChat = /^[a-f0-9]{8}-[a-f0-9]{4}-8c75-[a-f0-9]{4}-[a-f0-9]{12}$/;
const stableId = /^[A-Za-z0-9_-]{1,128}$/;
const entryId = /^[1-9]\d{0,15}$/;
const b64 = /^[A-Za-z0-9_-]+$/;
export const previewTTL = 900;

type Context = { actor: string; conversation: string; slug: string; issuer: string; subject: string; requestHash: string };
export type StaffInput = Context & (
  { action: 'open'; id?: string } |
  { action: 'access'; id: string } |
  { action: 'save'; id: string; expectedRevision: number; expectedPublishedRevision: number | null;
    operationId: string; patch: { field: 'title' | 'intro'; value: string } | { field: 'layoutSections'; value: HuellaLayout } } |
  { action: 'preview'; id: string; revision: number }
);
export type SaveInput = Extract<StaffInput, { action: 'save' }>;

export function staffRouteContext(request: Request) {
  let env: NodeJS.ProcessEnv;
  let url: URL;
  try {
    // The Pages middleware passes the public URL and bindings in the current
    // request context. Next may reconstruct the URL using the isolate's origin.
    env = getCloudflareContext().env as unknown as NodeJS.ProcessEnv;
    if (!env.PAYLOAD_STAFF_REQUEST_URL) return;
    url = new URL(env.PAYLOAD_STAFF_REQUEST_URL);
  } catch {
    if (process.env.PAYLOAD_WORKER_RUNTIME !== '0') return;
    env = process.env;
    url = new URL(request.url);
  }
  if (env.PAYLOAD_STAFF_API_ENABLED === 'true' && url.origin === pilotOrigin
    && env.PAYLOAD_ORIGIN === pilotOrigin && payloadPath('/') === '/payload-dev/') return { url, env };
}

export async function readSmallBody(request: Request, maxBytes: number) {
  if (!request.body || !/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '')) throw invalid();
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxBytes) throw invalid();
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    await reader.cancel().catch(() => {});
    throw invalid();
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
export const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

export function parseJson(text: string): unknown {
  try { return JSON.parse(text) as unknown; } catch { throw invalid(); }
}

async function verifiedIdentity(request: Request, body: string, env: NodeJS.ProcessEnv) {
  const stamp = request.headers.get('X-CMS-Staff-Draft') ?? '';
  const [prefix, claims, signature, extra] = stamp.split('.');
  const configured = env.PAYLOAD_STAFF_PUBLIC_KEY ?? '';
  if (stamp.length > 4096 || prefix !== 'cms-staff-draft-v1' || !claims || !b64.test(claims)
    || signature?.length !== 86 || !b64.test(signature) || extra !== undefined
    || configured.length !== 43 || !b64.test(configured)) throw denied();
  try {
    const key = await crypto.subtle.importKey('raw', Buffer.from(configured, 'base64url'), 'Ed25519', false, ['verify']);
    if (!await crypto.subtle.verify('Ed25519', key, Buffer.from(signature, 'base64url'), utf8.encode(prefix + '.' + claims))) throw denied();
    const identity: unknown = JSON.parse(Buffer.from(claims, 'base64url').toString('utf8'));
    if (!Array.isArray(identity) || identity.length !== 7) throw denied();
    const [origin, tenant, issuer, subject, name, time, hash] = identity;
    const now = Math.floor(Date.now() / 1000);
    const requestHash = Buffer.from(await crypto.subtle.digest('SHA-256', utf8.encode(body))).toString('hex');
    if (origin !== pilotOrigin || tenant !== installation || issuer !== authConfig(env).issuer
      || typeof subject !== 'string' || !stableId.test(subject) || typeof name !== 'string' || name.length > 240
      || !positive(time) || time < now - 60 || time > now + 15 || hash !== requestHash) throw denied();
    return { issuer: issuer as string, subject, requestHash };
  } catch { throw denied(); }
}

export async function verifyStaffEnvelope(request: Request, action: string, path: string, maxBytes: number, conversation: RegExp) {
  const context = staffRouteContext(request);
  if (!context || context.url.pathname !== payloadPath(path + action) || context.url.search) throw missing();
  const secret = context.env.PAYLOAD_STAFF_SERVICE_KEY ?? '';
  const incoming = request.headers.get('Authorization') ?? '';
  const expected = Buffer.from('Bearer ' + secret);
  const supplied = Buffer.from(incoming);
  if (request.headers.has('Origin') || request.headers.has('Cookie') || secret.length < 32
    || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw denied();
  const raw = await readSmallBody(request, maxBytes);
  const identity = await verifiedIdentity(request, raw, context.env);
  const body = parseJson(raw);
  if (!isRecord(body) || body.version !== 1 || body.installation !== installation || body.action !== action
    || typeof body.actor !== 'string' || !stableId.test(body.actor)
    || typeof body.conversation !== 'string' || !conversation.test(body.conversation)) throw invalid();
  return { body, identity: { ...identity, actor: body.actor, conversation: body.conversation } };
}

export async function verifyStaffRequest(request: Request, action: string): Promise<StaffInput> {
  if (!['open', 'access', 'save', 'preview'].includes(action)) throw missing();
  const { body, identity } = await verifyStaffEnvelope(request, action, '/api/v1/payload/editorial/', 8192, pilotChat);
  if (!rehearsalSlug(body.slug)) throw invalid();
  if (body.slug === huellaPilotSlug) throw missing();
  const base = { ...identity, slug: body.slug };
  const keys = (length: number) => Object.keys(body).length === length;
  const id = typeof body.id === 'string' && entryId.test(body.id) && positive(Number(body.id)) ? body.id : undefined;
  if (action === 'open' && (id ? keys(7) : !('id' in body) && keys(6))) return { ...base, action, id };
  if (!id) throw invalid();
  if (action === 'access' && keys(7)) return { ...base, action, id };
  if (action === 'preview' && keys(9) && positive(body.revision) && body.ttlSeconds === previewTTL) {
    return { ...base, action, id, revision: body.revision };
  }
  if (action === 'save' && keys(11) && positive(body.expectedRevision)
    && (body.expectedPublishedRevision === null || positive(body.expectedPublishedRevision))
    && typeof body.operationId === 'string' && uuid.test(body.operationId)
    && isRecord(body.patch) && Object.keys(body.patch).length === 1) {
    const field = 'title' in body.patch ? 'title' : 'intro';
    const value = body.patch[field];
    if (typeof value === 'string' && value.trim() && value.length <= (field === 'title' ? 110 : 1800)) {
      return { ...base, action, id, expectedRevision: body.expectedRevision,
        expectedPublishedRevision: body.expectedPublishedRevision, operationId: body.operationId, patch: { field, value } };
    }
  }
  throw invalid();
}
