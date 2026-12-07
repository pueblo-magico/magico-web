import { sqliteD1Adapter } from '@payloadcms/db-d1-sqlite';
import { lexicalEditor } from '@payloadcms/richtext-lexical';
import { r2Storage } from '@payloadcms/storage-r2';
import { fileURLToPath } from 'node:url';
import { buildConfig } from 'payload';
import { Experiences, Media, Proposals } from './collections.ts';
import { persistence } from './runtime.ts';
import { Users } from './Users.ts';

const bindings = await persistence();
const location = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const secret = process.env.PAYLOAD_SECRET ?? '';

export default buildConfig({
  secret: secret.length >= 32 ? secret : '',
  serverURL: process.env.PAYLOAD_ORIGIN || 'http://localhost:3100',
  csrf: process.env.PAYLOAD_ORIGIN ? [process.env.PAYLOAD_ORIGIN] : [],
  admin: {
    user: 'users', autoRefresh: false,
    importMap: { baseDir: location('.') },
    components: { beforeLogin: ['/AdminSignIn'], beforeNavLinks: ['/SharedEditorLink'], logout: { Button: '/AdminSignOut' } },
    meta: { titleSuffix: ' · Contenido Pueblo Mágico' },
  },
  collections: [Experiences, Proposals, Media, Users],
  db: sqliteD1Adapter({ binding: bindings.D1, push: false, migrationDir: location('./migrations') }),
  plugins: [r2Storage({ bucket: bindings.R2, collections: { media: true } })],
  editor: lexicalEditor(),
  graphQL: { disable: true },
  typescript: { outputFile: location('./payload-types.ts') },
});
