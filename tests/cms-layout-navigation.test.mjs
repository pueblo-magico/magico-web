import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkedLayout, applyLayoutOperations } from '../cms/page-layout-operations.ts';
import { pageLayoutPreview } from '../cms/page-layout-html.ts';

const chrome = '<!doctype html><html><head><script type="module" src="/assets/cms-layout-chrome.js"></script></head><body><!-- CMS_LAYOUT_BODY --></body></html>';
const original = { version: 1, theme: 'magico', sections: [
  { id: 'programa', type: 'section', props: { title: 'Programa', showInNav: true, anchor: 'programa' } },
] };

test('Payload defaults to public navigation on events and custom navigation on proposals', async () => {
  const layout = checkedLayout(original);
  const event = await (await pageLayoutPreview(layout, 'Retiro', undefined, undefined, { kind: 'event', shell: chrome })).text();
  assert.match(event, /data-layout-public-header="Retiro"/);
  assert.match(event, /data-layout-section-link href="#programa">Programa/);
  assert.match(event, /data-layout-public-footer/);
  assert.match(event, /cms-layout-chrome\.js/);
  const proposal = await (await pageLayoutPreview(layout, 'Presupuesto', undefined, undefined, { kind: 'proposal', shell: chrome })).text();
  assert.match(proposal, /data-navigation="custom"/);
  assert.match(proposal, /pm-layout-site-footer/);
  assert.doesNotMatch(proposal, /data-layout-public-|cms-layout-chrome\.js/);
});

test('header and footer overrides survive layout edits and appear in the published output independently', async () => {
  const input = { ...original, navigation: { header: 'custom' } };
  const layout = applyLayoutOperations(checkedLayout(input), [{ op: 'set', id: 'programa', property: 'title', value: 'Actividades' }]);
  assert.deepEqual(layout.navigation, { header: 'custom' });
  const html = await (await pageLayoutPreview(layout, 'Retiro', undefined, '/payload-dev/eventos/retiro', { kind: 'event', shell: chrome })).text();
  assert.match(html, /data-navigation="custom"/);
  assert.match(html, /data-layout-public-footer/);
  assert.match(html, /<link rel="canonical" href="\/payload-dev\/eventos\/retiro">/);
  assert.doesNotMatch(html, /data-layout-public-header|Volver al constructor/);
  const proposal = checkedLayout({ ...original, navigation: { footer: 'public' } });
  const preview = await (await pageLayoutPreview(proposal, 'Presupuesto', undefined, undefined, { kind: 'proposal', shell: chrome })).text();
  assert.match(preview, /data-navigation="custom"/);
  assert.match(preview, /data-layout-public-footer/);
  assert.throws(() => checkedLayout({ ...original, navigation: { header: 'anything-else' } }), /navegación/u);
});
