import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequest } from '../functions/index.ts';
const html = () => Promise.resolve(new Response('<main>Website</main>', { headers: {
  'Content-Type': 'text/html', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "object-src 'none'",
} }));
test('only the dedicated production public homepage variant allows the exact portal parent', async () => {
  const response = await onRequest({ request: new Request('https://experienciamagico.com/?staff-embed=1'), next: html });
  assert.equal(response.headers.get('X-Frame-Options'), null);
  assert.match(response.headers.get('Content-Security-Policy'), /frame-ancestors https:\/\/admin\.experienciamagico\.com/);
  assert.match(response.headers.get('Content-Security-Policy'), /object-src 'none'/);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  for (const url of ['https://experienciamagico.com/', 'https://experienciamagico.com/presupuestos/test?staff-embed=1',
    'https://other.example/?staff-embed=1', 'https://experienciamagico.com/?staff-embed=0']) {
    assert.equal((await onRequest({ request: new Request(url), next: html })).headers.get('X-Frame-Options'), 'DENY');
  }
});
