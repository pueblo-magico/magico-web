import { optionTotals } from './proposal-layout.ts';
import { proposalPath } from './proposal-path.ts';
import { bookingFor, verifyBookingOnPublish } from './reservas-editorial.ts';
import { formatCalendarEventDates } from '../src/utils/eventCalendar.ts';
import { CmsError, cordobaDay, normalize, parseKind, parseSlug, publishable, type Content, type EventContent, type Kind } from './content.ts';
import type { PreviewMediaBucket } from './preview-media.ts';
import type { WebsiteAuthEnv } from '../functions/_lib/websiteAuthConfig.ts';

type Statement = {
  bind(...args: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes?: number } }>;
};
export type Db = { prepare(sql: string): Statement };
export type Env = WebsiteAuthEnv & { CMS_DB?: Db; CMS_LINK_SECRET?: string; CMS_PUBLIC_ORIGIN?: string; CMS_PREVIEW_MEDIA?: PreviewMediaBucket;
  CMS_AUTH_ORIGIN?: string;
  CMS_PAYLOAD_DEV_ENABLED?: string;
  CMS_PAYLOAD_SHARED_EDITOR_ENABLED?: string;
  CMS_PAYLOAD_BUILDER_ENABLED?: string;
  PAYLOAD_R2?: { put(key: string, value: Uint8Array, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
    get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null> };
  PAYLOAD_ORIGIN?: string;
  PAYLOAD_D1?: Db;
  PAYLOAD_STAFF_API_ENABLED?: string;
  PAYLOAD_STAFF_SERVICE_KEY?: string;
  PAYLOAD_STAFF_PUBLIC_KEY?: string;
  RESERVAS_PUBLIC_ORIGIN?: string;
  ASSETS?: { fetch(input: URL): Promise<Response> } };
export type CmsContext = { request: Request; env: Env; params: Record<string, string | string[]> };

export type Entry = {
  id: string; kind: Kind; slug: string; draft: string; published: string | null;
  share_nonce: string | null; version: number; updated_at: number;
  slug_locked?: number;
  proposal_access?: string | null;
};
export type Actor = { digest: string; label: string };
const COOKIE = '__Host-pm_cms';
const SESSION_SECONDS = 8 * 3600;
const BODY_LIMIT = 192_000;
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const TOKEN = /^[a-f0-9]{64}$/;
const KEY = /^pmcms_[a-f0-9]{64}$/;
const encoder = new TextEncoder();

export const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return Response.json(data, { status, headers: { ...privateHeaders, ...headers } });
}

export function requiredDb(env: Env): Db {
  if (!env.CMS_DB) throw new CmsError(503, 'El editor de contenido todavía no está habilitado.');
  return env.CMS_DB;
}

export function ready(env: Env) {
  const db = requiredDb(env);
  if (!env.CMS_LINK_SECRET || !TOKEN.test(env.CMS_LINK_SECRET)) {
    throw new CmsError(503, 'El editor de contenido todavía no está habilitado.');
  }
  return db;
}

export function sameOrigin(request: Request) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    throw new CmsError(403, 'La solicitud tiene que venir desde esta página.');
  }
}

export async function rawCmsBody(request: Request): Promise<string> {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new CmsError(415, 'Se requiere contenido JSON.');
  }
  const stream = request.body?.getReader();
  if (!stream) throw new CmsError(400, 'Falta contenido.');
  const decoder = new TextDecoder();
  let n = 0;
  let raw = '';
  for (;;) {
    const part = await stream.read();
    if (part.done) break;
    n += part.value.byteLength;
    if (n > BODY_LIMIT) {
      await stream.cancel();
      throw new CmsError(413, 'El contenido supera el tamaño máximo.');
    }
    raw += decoder.decode(part.value, { stream: true });
  }
  raw += decoder.decode();
  return raw;
}

export function parseCmsBody(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch { throw new CmsError(400, 'El contenido no es válido.'); }
}

export async function body(request: Request) { return parseCmsBody(await rawCmsBody(request)); }

const hex = (v: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(v as ArrayBuffer), b => b.toString(16).padStart(2, '0')).join('');
const bytes = (v: string) => Uint8Array.from(v.match(/.{2}/g) ?? [], byte => Number.parseInt(byte, 16));
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const hash = async (value: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));

function cookieValue(request: Request) {
  const parts = (request.headers.get('Cookie') ?? '').split(';');
  return parts.map(s => s.trim()).find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) ?? '';
}
const sessionCookie = (value: string, age: number) =>
  COOKIE + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + age;

export async function actor(request: Request, db: Db): Promise<Actor> {
  const token = cookieValue(request);
  if (!TOKEN.test(token)) throw new CmsError(401, 'Ingresá con tu clave personal.');
  const row = await db.prepare(
    'SELECT k.digest, k.label FROM cms_sessions s JOIN cms_keys k ON s.key_digest=k.digest ' +
    'WHERE s.digest=? AND s.expires_at>? AND k.revoked_at IS NULL',
  ).bind(await hash(token), Date.now()).first<Actor>();
  if (!row) throw new CmsError(401, 'Tu sesión terminó. Volvé a ingresar.');
  return row;
}

export async function login(request: Request, env: Env, db: Db, key: unknown) {
  if (typeof key !== 'string' || !KEY.test(key)) throw new CmsError(401, 'La clave no es válida.');
  const ip = request.headers.get('CF-Connecting-IP');
  const now = Date.now();
  if (ip) {
    const bucket = Math.floor(now / 600_000);
    const digest = await hash(env.CMS_LINK_SECRET + ':rate:' + ip);
    const result = await db.prepare(
      'INSERT INTO cms_login_limits(ip_digest,bucket,attempts) VALUES(?,?,1) ' +
      'ON CONFLICT(ip_digest) DO UPDATE SET bucket=excluded.bucket, ' +
      'attempts=CASE WHEN bucket=excluded.bucket THEN attempts+1 ELSE 1 END RETURNING attempts',
    ).bind(digest, bucket).first<{ attempts: number }>();
    if (!result || result.attempts > 15) throw new CmsError(429, 'Demasiados intentos. Probá de nuevo en unos minutos.');
  }
  const found = await db.prepare('SELECT digest,label FROM cms_keys WHERE digest=? AND revoked_at IS NULL')
    .bind(await hash(key)).first<Actor>();
  if (!found) throw new CmsError(401, 'La clave no es válida.');
  if (ip) {
    await db.prepare('DELETE FROM cms_login_limits WHERE bucket<?').bind(Math.floor(now / 600_000) - 6).run();
  }
  await db.prepare('DELETE FROM cms_sessions WHERE expires_at<=?').bind(now).run();
  const previous = cookieValue(request);
  if (TOKEN.test(previous)) {
    await db.prepare('DELETE FROM cms_sessions WHERE digest=?').bind(await hash(previous)).run();
  }
  const token = random();
  await db.prepare('INSERT INTO cms_sessions(digest,key_digest,expires_at) VALUES(?,?,?)')
    .bind(await hash(token), found.digest, now + SESSION_SECONDS * 1000).run();
  return json({ label: found.label }, 200, { 'Set-Cookie': sessionCookie(token, SESSION_SECONDS) });
}

export async function logout(request: Request, db: Db) {
  const token = cookieValue(request);
  if (TOKEN.test(token)) await db.prepare('DELETE FROM cms_sessions WHERE digest=?').bind(await hash(token)).run();
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
}

async function hmacKey(env: Env) {
  return crypto.subtle.importKey('raw', bytes(env.CMS_LINK_SECRET!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
const shareMessage = (entry: Entry) => encoder.encode('pm-cms:v1:' + entry.id + ':' + entry.share_nonce);

type ProposalAccess = { mode: 'public' | 'token' } | { mode: 'password'; username: string; salt: string; digest: string };

export function proposalAccess(entry: Entry, origin?: string): ProposalAccess {
  if (entry.proposal_access) {
    const access = JSON.parse(entry.proposal_access);
    if (access?.mode === 'public' || access?.mode === 'token') return { mode: access.mode };
    if (access?.mode === 'password' && typeof access.username === 'string' &&
      typeof access.salt === 'string' && TOKEN.test(access.salt) &&
      typeof access.digest === 'string' && TOKEN.test(access.digest)) return access;
    throw new CmsError(503, 'El acceso al presupuesto no está disponible.');
  }
  return { mode: entry.slug === 'british-aires' && origin === 'https://experienciamagico.com' ? 'public' : 'token' };
}

function privateAccessIsCurrent(entry: Entry) {
  if (!entry.published) return false;
  const content = JSON.parse(entry.published);
  const expires = content.composer?.linkExpiresOn ?? content.validThrough;
  return !!expires && expires >= cordobaDay();
}

export async function canReadProposal(env: Env, entry: Entry, token: unknown) {
  if (proposalAccess(entry).mode !== 'token' || !entry.share_nonce || typeof token !== 'string' ||
      !TOKEN.test(token) || !privateAccessIsCurrent(entry)) return false;
  return crypto.subtle.verify('HMAC', await hmacKey(env), bytes(token), shareMessage(entry));
}

async function passwordDigest(env: Env, id: string, username: string, password: string, salt: string) {
  const peppered = await crypto.subtle.sign('HMAC', await hmacKey(env),
    encoder.encode(JSON.stringify(['pm-cms:proposal-password:v1', id, username, password])));
  const key = await crypto.subtle.importKey('raw', peppered, 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 100_000 }, key, 256));
}

export async function canReadProposalWithPassword(env: Env, db: Db, entry: Entry, input: Record<string, unknown>, request: Request) {
  const access = proposalAccess(entry);
  const { username, password } = input;
  if (access.mode !== 'password' || !privateAccessIsCurrent(entry) ||
    typeof username !== 'string' || username.length > 100 || typeof password !== 'string' || password.length > 128) return false;
  const bucket = Math.floor(Date.now() / 600_000);
  const key = await hash(env.CMS_LINK_SECRET + ':proposal-rate:' + entry.id + ':' + (request.headers.get('CF-Connecting-IP') || 'unknown'));
  const attempt = await db.prepare(
    'INSERT INTO cms_login_limits(ip_digest,bucket,attempts) VALUES(?,?,1) ON CONFLICT(ip_digest) DO UPDATE SET bucket=excluded.bucket, ' +
    'attempts=CASE WHEN bucket=excluded.bucket THEN MIN(attempts+1,11) ELSE 1 END RETURNING attempts',
  ).bind(key, bucket).first<{ attempts: number }>();
  if (!attempt || attempt.attempts > 10) throw new CmsError(429, 'Demasiados intentos. Probá de nuevo en unos minutos.');
  if (attempt.attempts === 1) await db.prepare('DELETE FROM cms_login_limits WHERE bucket<?').bind(bucket - 6).run();
  const digest = await passwordDigest(env, entry.id, username.trim(), password, access.salt);
  let difference = 0;
  for (let i = 0; i < digest.length; i++) difference |= digest.charCodeAt(i) ^ access.digest.charCodeAt(i);
  return difference === 0;
}

const DRAFT_PREVIEW_SECONDS = 24 * 60 * 60;
const DRAFT_PREVIEW_LAST_EXPIRY = 9_999_999_999;
const draftPreviewMessage = (origin: string, claims: string) => encoder.encode('pm-cms:draft-preview:v1:' + origin + ':' + claims);
const previewImageMessage = (origin: string, claims: string) => encoder.encode('pm-cms:draft-preview-image:v1:' + origin + ':' + claims);

export function draftPreviewDuration(ttlSeconds: unknown = DRAFT_PREVIEW_SECONDS) {
  const now = Math.floor(Date.now() / 1000);
  if (typeof ttlSeconds !== 'number' || !Number.isSafeInteger(ttlSeconds) ||
      ttlSeconds < 1 || ttlSeconds > DRAFT_PREVIEW_LAST_EXPIRY - now) {
    const message = 'Ingresá una duración válida en segundos enteros positivos.';
    throw new CmsError(400, message, 'invalid_input', { ttlSeconds: message });
  }
  return ttlSeconds;
}

export async function draftPreviewLink(env: Env, entry: Entry, origin: string, ttlSeconds: number) {
  const expires = Math.floor(Date.now() / 1000) + draftPreviewDuration(ttlSeconds);
  const claims = [entry.id, entry.version, expires].join('.');
  const signature = hex(await crypto.subtle.sign('HMAC', await hmacKey(env), draftPreviewMessage(origin, claims)));
  return { link: '/vista-previa#' + claims + '.' + signature, expiresAt: new Date(expires * 1000).toISOString() };
}

export async function readDraftPreview(env: Env, db: Db, origin: string, token: unknown) {
  if (typeof token !== 'string' || token.length > 140) return null;
  const fields = token.split('.');
  const [id, version, expiry, signature] = fields;
  if (fields.length !== 4 || !ID.test(id) || !/^[1-9]\d{0,15}$/.test(version) ||
      !/^\d{10}$/.test(expiry) || !TOKEN.test(signature)) return null;
  if (Number(expiry) <= Math.floor(Date.now() / 1000)) return null;
  const claims = fields.slice(0, 3).join('.');
  if (!(await crypto.subtle.verify('HMAC', await hmacKey(env), bytes(signature), draftPreviewMessage(origin, claims)))) return null;
  const entry = await loadEntry(db, id);
  return entry && String(entry.version) === version ? { entry, expires: Number(expiry) } : null;
}

export async function previewImageSigner(env: Env, entry: Entry, origin: string, expires: number) {
  const key = await hmacKey(env);
  return async (digest: string) => {
    const claims = [entry.id, entry.version, expires, digest].join('.');
    const signature = hex(await crypto.subtle.sign('HMAC', key, previewImageMessage(origin, claims)));
    return '/vista-previa/media/' + claims + '.' + signature;
  };
}

export async function readPreviewImage(env: Env, db: Db, origin: string, ticket: string) {
  if (ticket.length > 195) return null;
  const fields = ticket.split('.');
  const [id, version, expiry, digest, signature] = fields;
  if (fields.length !== 5 || !ID.test(id) || !/^[1-9]\d{0,15}$/.test(version) ||
      !/^\d{10}$/.test(expiry) || !TOKEN.test(digest) || !TOKEN.test(signature)) return null;
  if (Number(expiry) <= Math.floor(Date.now() / 1000)) return null;
  const claims = fields.slice(0, 4).join('.');
  if (!(await crypto.subtle.verify('HMAC', await hmacKey(env), bytes(signature), previewImageMessage(origin, claims)))) return null;
  const entry = await loadEntry(db, id);
  return entry && String(entry.version) === version ? { entry, digest } : null;
}

const ENTRY_COLUMNS = 'id,kind,slug,draft,published,share_nonce,version,updated_at,proposal_access';
const CONFLICT = 'Otra persona cambió esta página. Reabrila para ver la última versión.';
const SLUG_USED = 'Ese identificador ya está en uso. Elegí otro para guardar esta página.';
const slugInUse = () => new CmsError(409, SLUG_USED, 'slug_in_use', { slug: SLUG_USED });
const SELECT_ENTRY = 'SELECT ' + ENTRY_COLUMNS +
  ", EXISTS(SELECT 1 FROM cms_activity WHERE entry_id=cms_entries.id AND action='publish') AS slug_locked " +
  'FROM cms_entries ';
export async function loadEntry(db: Db, id: unknown): Promise<Entry | null> {
  if (typeof id !== 'string' || !ID.test(id)) return null;
  return db.prepare(SELECT_ENTRY + 'WHERE id=?').bind(id).first<Entry>();
}

export async function loadEntryBySlug(db: Db, kind: Kind, slug: string) {
  return db.prepare(SELECT_ENTRY + 'WHERE kind=? AND slug=?').bind(kind, slug).first<Entry>();
}

export async function publicEntry(db: Db, slug: string, kind: Kind) {
  return db.prepare('SELECT published FROM cms_entries WHERE kind=? AND slug=? AND published IS NOT NULL')
    .bind(kind, slug).first<{ published: string }>();
}

export async function publicCards(db: Db) {
  const today = cordobaDay();
  const { results } = await db.prepare(
    "SELECT slug,published FROM cms_entries WHERE kind='event' AND published IS NOT NULL " +
    "AND json_extract(published,'$.showInAgenda')=1 " +
    "AND COALESCE(NULLIF(json_extract(published,'$.end'),''),json_extract(published,'$.start'))>=? " +
    "ORDER BY json_extract(published,'$.start'),slug LIMIT 50",
  ).bind(today).all<{ slug: string; published: string }>();
  return results.map(row => eventCalendarCard(row.slug, JSON.parse(row.published) as EventContent));
}

export function eventCalendarCard(slug: string, content: EventContent) {
  return { title: content.title, desc: content.intro, image: content.image, imageAlt: content.alt,
    date: formatCalendarEventDates(content.start, content.end), btn: 'Ver experiencia', link: '/eventos/' + slug,
    startDate: content.start, endDate: content.end };
}

const quoteSummary = (content: Content) => content.kind === 'proposal' && content.composer
  ? { quoteTotals: content.composer.options.map(option => ({ id: option.id, ...optionTotals(option.pricing) })) } : {};

export async function entryDetails(env: Env, entry: Entry, origin = env.CMS_PUBLIC_ORIGIN) {
  const draft = JSON.parse(entry.draft) as Content;
  const access = entry.kind === 'proposal' ? proposalAccess(entry, origin) : undefined;
  let link = '';
  if (entry.published) {
    if (access) {
      const published = JSON.parse(entry.published) as Content;
      const preset = published.kind === 'proposal' ? published.composer?.preset : undefined;
      const path = access.mode !== 'token' || preset?.startsWith('aula-verde-') || preset?.startsWith('retreat-')
        ? proposalPath(entry.slug) : undefined;
      const address = path || '/presupuestos/cms/' + entry.id;
      if (access.mode !== 'token') link = address;
      else if (entry.share_nonce) link = address + '#' + hex(await crypto.subtle.sign('HMAC', await hmacKey(env), shareMessage(entry)));
    } else if (entry.kind === 'event') link = '/eventos/' + entry.slug;
  }
  return { id: entry.id, kind: entry.kind, slug: entry.slug, draft, version: entry.version,
    ...quoteSummary(draft),
    isPublished: !!entry.published, slugLocked: !!(entry.slug_locked || entry.published),
    hasUnpublishedChanges: !!entry.published && entry.draft !== entry.published, link,
    ...(access ? { proposalAccess: access.mode === 'password' ? { mode: access.mode, username: access.username } : { mode: access.mode } } : {}) };
}

async function suggestCopySlug(db: Db, kind: Kind, source: string) {
  const base = source.slice(0, 55).replace(/-+$/, '');
  const options = Array.from({ length: 25 }, (_, i) => base + '-copia' + (i ? '-' + (i + 1) : ''));
  const { results } = await db.prepare(
    'SELECT slug FROM cms_entries WHERE kind=? AND slug IN (' + options.map(() => '?').join(',') + ')',
  ).bind(kind, ...options).all<{ slug: string }>();
  const taken = new Set(results.map(row => row.slug));
  return options.find(slug => !taken.has(slug)) ?? base.slice(0, 49).replace(/-+$/, '') + '-copia-' + random().slice(0, 8);
}

export async function adminAction(action: string, env: Env, db: Db, who: Actor, input: Record<string, unknown>, origin?: string) {
  return saveAdminAction(action, env, db, who, input, origin, false);
}

export async function saveAdminAction(action: string, env: Env, db: Db, who: Actor, input: Record<string, unknown>, origin: string | undefined, builder: boolean) {
  if (action === 'list') {
    const { results } = await db.prepare(
      "SELECT id,kind,slug,version,updated_at AS updatedAt, json_extract(draft,'$.title') AS title, " +
      "(published IS NOT NULL) AS isPublished, (json_type(draft,'$.pageLayout') IS NOT NULL) AS hasLayout FROM cms_entries ORDER BY updated_at DESC,id LIMIT 500",
    ).all();
    return json({ entries: results, actor: who.label });
  }
  if (action === 'suggest-copy-slug') {
    return json({ slug: await suggestCopySlug(db, parseKind(input.kind), parseSlug(input.slug)) });
  }
  if (action === 'validate') {
    parseSlug(input.slug);
    const draft = normalize(parseKind(input.kind), input.draft, true);
    bookingFor(draft, env);
    return json({ ok: true, ...quoteSummary(draft) });
  }
  if (action === 'create') {
    const kind = parseKind(input.kind);
    const slug = parseSlug(input.slug);
    const publish = input.publish === true;
    const content = normalize(kind, input.draft, publish);
    if (content.pageLayout && !builder) throw new CmsError(403, 'Abrí el constructor de Payload para guardar ese diseño.');
    if (publish) await verifyBookingOnPublish(content, env);
    else bookingFor(content, env);
    const draft = JSON.stringify(content);
    // D1 counts trigger writes in meta.changes. RETURNING reports the entry itself.
    const result = await db.prepare(
      'INSERT INTO cms_entries(id,kind,slug,draft,published,share_nonce,updated_at,actor,action) SELECT ?,?,?,?,?,?,?,?,? ' +
      (builder ? 'WHERE EXISTS (SELECT 1 FROM cms_keys WHERE digest=? AND revoked_at IS NULL) ' : 'WHERE 1=1 ') +
      'ON CONFLICT(kind,slug) DO NOTHING RETURNING ' + ENTRY_COLUMNS,
    ).bind(crypto.randomUUID(), kind, slug, draft, publish ? draft : null,
      publish && kind === 'proposal' ? random() : null, Date.now(), who.digest, publish ? 'publish' : 'create', ...(builder ? [who.digest] : [])).first<Entry>();
    if (!result) throw slugInUse();
    return json(await entryDetails(env, result, origin), 201);
  }
  if (!['open', 'save', 'publish', 'unpublish', 'rotate-link', 'set-proposal-access', 'activity'].includes(action)) {
    throw new CmsError(404, 'No encontramos esa acción.');
  }
  const entry = await loadEntry(db, input.id);
  if (!entry) throw new CmsError(404, 'No encontramos esa página.');
  if (action === 'open') return json(await entryDetails(env, entry, origin));
  if (action === 'activity') {
    const { results } = await db.prepare(
      'SELECT a.action,a.version,a.occurred_at AS occurredAt,k.label ' +
      'FROM cms_activity a JOIN cms_keys k ON k.digest=a.actor WHERE entry_id=? ORDER BY a.id DESC LIMIT 30',
    ).bind(entry.id).all();
    return json({ items: results });
  }

  if (input.version !== entry.version) throw new CmsError(409, CONFLICT, 'version_conflict');
  if (action === 'set-proposal-access') {
    if (entry.kind !== 'proposal') throw new CmsError(400, 'El modo de acceso solo se puede cambiar en presupuestos.');
    let access: ProposalAccess;
    if (input.mode === 'public' || input.mode === 'token') access = { mode: input.mode };
    else if (input.mode === 'password') {
      const username = typeof input.username === 'string' ? input.username.trim() : '';
      const password = input.password;
      if (!username || username.length > 100 || typeof password !== 'string' || password.length < 12 || password.length > 128) {
        throw new CmsError(400, 'Ingresá un usuario y una contraseña de entre 12 y 128 caracteres.');
      }
      const salt = random();
      access = { mode: 'password', username, salt, digest: await passwordDigest(env, entry.id, username, password, salt) };
    } else throw new CmsError(400, 'Elegí acceso público, por enlace privado o con contraseña.');
    const result = await db.prepare('UPDATE cms_entries SET proposal_access=?, share_nonce=?, version=version+1, updated_at=?, actor=?, action=? ' +
      'WHERE id=? AND version=? RETURNING ' + ENTRY_COLUMNS)
      .bind(JSON.stringify(access), access.mode === 'token' && entry.published ? random() : null, Date.now(), who.digest, action, entry.id, entry.version).first<Entry>();
    if (!result) throw new CmsError(409, CONFLICT, 'version_conflict');
    return json(await entryDetails(env, { ...result, slug_locked: entry.slug_locked }, origin));
  }
  const locked = !!(entry.slug_locked || entry.published);
  let { slug, draft, published, share_nonce } = entry;
  if (action === 'save' || action === 'publish') {
    if (input.slug !== undefined) {
      slug = parseSlug(input.slug);
      if (locked && slug !== entry.slug) {
        const error = 'La URL no puede cambiar después de la primera publicación.';
        throw new CmsError(400, error, 'invalid_input', { slug: error });
      }
    }
    if (action === 'save' || input.draft !== undefined) {
      const current = JSON.parse(entry.draft) as Content;
      const submitted = input.draft;
      if (!builder && submitted && typeof submitted === 'object' && 'pageLayout' in submitted &&
        JSON.stringify(submitted.pageLayout) !== JSON.stringify(current.pageLayout)) {
        throw new CmsError(403, 'Abrí el constructor de Payload para cambiar ese diseño.');
      }
      const next = current.pageLayout && !builder && submitted && typeof submitted === 'object' && !Array.isArray(submitted)
        ? { ...submitted, pageLayout: current.pageLayout } : submitted;
      const content = normalize(entry.kind, next, action === 'publish');
      if (action === 'save') bookingFor(content, env);
      draft = JSON.stringify(content);
    }
  }
  if (action === 'publish') {
    const content = JSON.parse(draft) as Content;
    if (input.draft === undefined) publishable(content);
    await verifyBookingOnPublish(content, env, published ? JSON.parse(published) as Content : undefined);
    published = draft;
    if (entry.kind === 'proposal' && !share_nonce) share_nonce = random();
  }
  if (action === 'unpublish') {
    if (!published) throw new CmsError(409, 'Esta página no está publicada.');
    published = null;
    share_nonce = null;
  }
  if (action === 'rotate-link') {
    if (!published || entry.kind !== 'proposal' || proposalAccess(entry, origin).mode !== 'token') throw new CmsError(409, 'No hay un enlace de presupuesto activo.');
    share_nonce = random();
  }
  const result = await db.prepare(
    'UPDATE cms_entries SET slug=?, draft=?, published=?, share_nonce=?, version=version+1, updated_at=?, actor=?, action=? ' +
    'WHERE id=? AND version=? AND NOT EXISTS(SELECT 1 FROM cms_entries AS other WHERE other.kind=? AND other.slug=? AND other.id<>?) ' +
    (builder ? 'AND EXISTS (SELECT 1 FROM cms_keys WHERE digest=? AND revoked_at IS NULL) ' : '') +
    'RETURNING ' + ENTRY_COLUMNS,
  ).bind(slug, draft, published, share_nonce, Date.now(), who.digest, action, entry.id, entry.version,
    entry.kind, slug, entry.id, ...(builder ? [who.digest] : [])).first<Entry>();
  if (!result) {
    const current = await loadEntry(db, entry.id);
    throw current?.version === entry.version ? slugInUse() : new CmsError(409, CONFLICT, 'version_conflict');
  }
  return json(await entryDetails(env, { ...result, slug_locked: locked || action === 'publish' ? 1 : 0 }, origin));
}
