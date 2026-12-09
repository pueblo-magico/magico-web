import { getCloudflareContext } from '@opennextjs/cloudflare';
import { pageLayoutPreview, readPageLayoutShell } from '../../cms/page-layout-html.ts';
import type { PageLayout } from '../../cms/page-layout.ts';
import { authConfig } from './runtime.ts';

export async function renderPayloadLayout(layout: PageLayout, title: string, kind: 'event' | 'proposal',
  reservasOrigin?: string, publishedPath?: string) {
  const context = process.env.PAYLOAD_WORKER_RUNTIME === '1' ? await getCloudflareContext({ async: true }) : undefined;
  const assets = (context?.env as { ASSETS?: { fetch(input: URL): Promise<Response> } } | undefined)?.ASSETS;
  const shell = await readPageLayoutShell(assets, authConfig().appBaseUrl);
  return pageLayoutPreview(layout, title, reservasOrigin, publishedPath, { kind, shell });
}
