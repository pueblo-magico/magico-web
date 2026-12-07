import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
if (!process.argv[2] || resolve(process.argv[2]) === resolve(root)) throw new Error('Provide an isolated Website release directory.');
const output = resolve(process.argv[2]);
const payload = resolve(root, 'payload-cms');
const build = resolve(payload, '.open-next');
const manifest = JSON.parse(await readFile(resolve(payload, '.next/required-server-files.json'), 'utf8'));
if (manifest.config.basePath !== '/payload-dev') throw new Error('Build Payload with PAYLOAD_PAGES_BUILD=1.');

// The Pages route lives in the staged release, so normal Website deploys do not bundle Payload.
const routes = resolve(output, 'functions/payload-dev');
await mkdir(routes, { recursive: true });
await cp(build, resolve(output, 'payload-cms/.open-next'), { recursive: true });
await cp(resolve(build, 'assets/payload-dev'), resolve(output, 'dist/payload-dev'), { recursive: true });
await writeFile(resolve(routes, '_middleware.js'),
  "export { onRequest } from '../../payload-cms/cloudflare-pages/middleware.mjs';\n", { flag: 'wx' });
await writeFile(resolve(output, 'functions/api/v1/auth/_middleware.js'),
  "export { onRequest } from '../../../../payload-cms/cloudflare-pages/middleware.mjs';\n", { flag: 'wx' });
await writeFile(resolve(routes, '[[path]].js'),
  'export function onRequest() { return new Response(null, { status: 404 }); }\n', { flag: 'wx' });
