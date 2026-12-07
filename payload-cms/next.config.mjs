import { withPayload } from '@payloadcms/next/withPayload';
import { fileURLToPath } from 'node:url';

export default withPayload({
  agentRules: false,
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
