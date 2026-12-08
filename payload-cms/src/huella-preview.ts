import { getCloudflareContext } from '@opennextjs/cloudflare';
import { escape } from '../../cms/escape.ts';
import { huellaView, normalizeHuellaLayout } from '../../src/huella-sonora/layout.ts';
import { authConfig, privateHeaders } from './runtime.ts';

export async function renderHuellaPreview(input: unknown, published = false) {
  const layout = normalizeHuellaLayout(input);
  const bindings = (await getCloudflareContext({ async: true })).env as unknown as { ASSETS?: { fetch(url: URL): Promise<Response> } };
  const shell = await bindings.ASSETS?.fetch(new URL('/cms-huella-preview', authConfig().appBaseUrl));
  if (!shell?.ok) throw new Error('Missing Huella Website preview asset');
  const template = await shell.text();
  if (!template.includes('<!-- HUELLA_DRAFT -->')) throw new Error('Invalid Huella Website preview asset');
  const payload = JSON.stringify(layout).replace(/[<>&\u2028\u2029]/gu, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const title = escape(huellaView(layout).copy.hero.title + (published ? '' : ' · Vista previa'));
  return new Response(template.replace('<title>Huella Sonora · Vista previa</title>', () => `<title>${title}</title>`)
    .replace('<!-- HUELLA_DRAFT -->', () => '<script type="application/json" id="huella-draft-data">' + payload + '</script>'), {
    headers: { ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" },
  });
}
