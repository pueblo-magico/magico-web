import { withPayload } from '@payloadcms/next/withPayload';
import { fileURLToPath } from 'node:url';

const basePath = process.env.PAYLOAD_PAGES_BUILD === '1' ? '/payload-dev' : '';

export default withPayload({
  agentRules: false,
  ...(basePath ? { basePath } : {}),
  env: { NEXT_PUBLIC_PAYLOAD_BASE_PATH: basePath },
  outputFileTracingRoot: process.env.NEXT_PRIVATE_OUTPUT_TRACE_ROOT || fileURLToPath(new URL('../', import.meta.url)),
  typescript: { ignoreBuildErrors: false },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Frame-Options', value: 'DENY' },
    ] }];
  },
}, { devBundleServerPackages: false });
