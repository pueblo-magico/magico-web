import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { previewTarget, validateStaticSite, verifyPreviewProject } from '../../scripts/cloudflare/pr-preview.mjs';

const repository = 'pueblo-magico/magico-web';
const commit = 'a'.repeat(40);
const ref = 'codex/event-handoff';
const run = {
  event: 'pull_request',
  conclusion: 'success',
  path: '.github/workflows/preview.yml',
  head_repository: { full_name: repository },
  head_branch: ref,
  head_sha: commit,
  pull_requests: [{ number: 115, base: { ref: 'main' }, head: { sha: commit } }],
};
const pull = {
  number: 115,
  state: 'open',
  base: { ref: 'main', repo: { full_name: repository } },
  head: { sha: commit, ref, repo: { full_name: repository } },
  labels: [{ name: 'preview:auto-deploy' }],
};

test('the passing head of an opted-in local PR keeps a stable preview branch across commits', () => {
  assert.deepEqual(previewTarget(run, pull, repository), { number: 115, branch: 'pr-115', commit });
  const next = 'b'.repeat(40);
  const nextRun = { ...run, head_sha: next, pull_requests: [{ ...run.pull_requests[0], head: { sha: next } }] };
  assert.deepEqual(previewTarget(nextRun, { ...pull, head: { ...pull.head, sha: next } }, repository),
    { number: 115, branch: 'pr-115', commit: next });
});

test('the separate opt-in build and subsequent push builds use the same preview URL', () => {
  const optIn = { ...run, path: '.github/workflows/preview-opt-in.yml' };
  assert.deepEqual(previewTarget(optIn, pull, repository), previewTarget(run, pull, repository));
  assert.equal(previewTarget(optIn, { ...pull, labels: [] }, repository), null);
});

test('skips stale, closed, forked, unlabelled, ambiguous and non-passing builds', () => {
  const cases = [
    [run, { ...pull, labels: [] }],
    [run, { ...pull, state: 'closed' }],
    [run, { ...pull, head: { ...pull.head, sha: 'c'.repeat(40) } }],
    [run, { ...pull, head: { ...pull.head, ref: 'other-branch' } }],
    [run, { ...pull, head: { ...pull.head, repo: { full_name: 'example/fork' } } }],
    [run, { ...pull, base: { ...pull.base, ref: 'dev' } }],
    [{ ...run, head_repository: { full_name: 'example/fork' } }, pull],
    [{ ...run, event: 'workflow_dispatch' }, pull],
    [{ ...run, path: '.github/workflows/other.yml' }, pull],
    [{ ...run, conclusion: 'failure' }, pull],
    [{ ...run, pull_requests: [...run.pull_requests, { ...run.pull_requests[0], number: 116 }] }, pull],
  ];
  for (const [candidateRun, candidatePull] of cases) {
    assert.equal(previewTarget(candidateRun, candidatePull, repository), null);
  }
});

test('only static artifacts can be uploaded to the preview account', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'magico-preview-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await assert.rejects(validateStaticSite(folder), /index\.html/);
  await writeFile(join(folder, 'index.html'), '<!doctype html><title>Preview</title>');
  await mkdir(join(folder, 'assets'));
  await writeFile(join(folder, 'assets', 'app.js'), 'export {};');
  await validateStaticSite(folder);
  await writeFile(join(folder, '_worker.js'), 'export default {};');
  await assert.rejects(validateStaticSite(folder), /Cloudflare Functions or a Worker/);
});

test('only the dedicated direct-upload Pages project may receive a deployment', async () => {
  const account = '4977e18aff26c2f99ee6cd88132d38c2';
  const project = { subdomain: 'pueblo-magico-web-2pw.pages.dev', production_branch: 'main', source: null };
  const cloudflare = value => async () => Response.json({ success: true, result: value });
  await verifyPreviewProject(account, 'test-token', cloudflare(project));
  await assert.rejects(verifyPreviewProject(account, '', cloudflare(project)), /dedicated preview Pages credential/);
  await assert.rejects(verifyPreviewProject('other-account', 'test-token', cloudflare(project)), /dedicated preview Pages credential/);
  await assert.rejects(verifyPreviewProject(account, 'test-token', cloudflare({ ...project, production_branch: 'pr-115' })),
    /does not match/);
  await assert.rejects(verifyPreviewProject(account, 'test-token', cloudflare({ ...project, subdomain: 'pueblo-magico-web.pages.dev' })),
    /does not match/);
});
