import { appendFile, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const label = 'preview:auto-deploy';
const previewBuildWorkflows = new Set(['.github/workflows/preview.yml', '.github/workflows/preview-opt-in.yml']);
const previewHost = 'pueblo-magico-web-2pw.pages.dev';
const previewAccount = '4977e18aff26c2f99ee6cd88132d38c2';
const projectName = 'pueblo-magico-web';

export function previewPullNumber(run, repository) {
  if (run?.event !== 'pull_request' || !previewBuildWorkflows.has(run.path) ||
      run.conclusion !== 'success' || run.head_repository?.full_name !== repository ||
      !/^[0-9a-f]{40}$/.test(run.head_sha)) return null;

  const matching = (run.pull_requests ?? []).filter(candidate =>
    candidate.base?.ref === 'main' && candidate.head?.sha === run.head_sha);
  if (matching.length !== 1) return null;
  const number = matching[0].number;
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function previewTarget(run, pull, repository) {
  const number = previewPullNumber(run, repository);
  if (!number || pull?.number !== number || pull.state !== 'open' ||
      pull.base?.ref !== 'main' || pull.base.repo?.full_name !== repository ||
      pull.head?.repo?.full_name !== repository || pull.head.ref !== run.head_branch ||
      pull.head.sha !== run.head_sha || !pull.labels?.some(item => item.name === label)) return null;

  return { number, branch: 'pr-' + number, commit: run.head_sha };
}

export async function validateStaticSite(folder) {
  const root = await readdir(folder, { withFileTypes: true });
  if (!root.some(entry => entry.name === 'index.html' && entry.isFile())) {
    throw new Error('The preview artifact must contain a static index.html.');
  }
  if (root.some(entry => ['_worker.js', 'functions'].includes(entry.name.toLowerCase()))) {
    throw new Error('The preview artifact must not contain Cloudflare Functions or a Worker.');
  }
  async function inspect(directory, entries) {
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        await inspect(path, await readdir(path, { withFileTypes: true }));
      } else if (!entry.isFile()) {
        throw new Error('The preview artifact accepts only regular files and directories.');
      }
    }
  }
  await inspect(folder, root);
}

export async function verifyPreviewProject(account, token, fetchImpl = fetch) {
  if (account !== previewAccount || !token) {
    throw new Error('Configure the dedicated preview Pages credential in the preview environment.');
  }
  const url = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/pages/projects/' + projectName;
  const response = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + token }, redirect: 'error' });
  if (!response.ok) throw new Error('Could not verify the Cloudflare preview project (' + response.status + ').');
  const { success, result } = await response.json();
  if (!success || result?.subdomain !== previewHost || result.production_branch !== 'main' || result.source) {
    throw new Error('The Cloudflare project does not match the dedicated direct-upload preview target.');
  }
}

async function selectPreview() {
  const env = process.env;
  const { workflow_run: run } = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
  const repository = env.GITHUB_REPOSITORY;
  const number = previewPullNumber(run, repository);
  if (!number) return;
  if (!Number.isSafeInteger(run.id) || run.id < 1 ||
      !Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1) {
    throw new Error('Invalid triggering workflow run ID or attempt.');
  }
  const artifactName = 'cloudflare-pr-preview-' + run.run_attempt;

  async function github(path) {
    const response = await fetch(env.GITHUB_API_URL + '/repos/' + repository + path, {
      headers: { Authorization: 'Bearer ' + env.GH_TOKEN, Accept: 'application/vnd.github+json' },
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Could not verify the preview in GitHub (' + response.status + ').');
    return response.json();
  }
  const target = previewTarget(run, await github('/pulls/' + number), repository);
  if (!target) return;

  // Opt-in may have happened after this run started and produced no artifact.
  const { artifacts } = await github('/actions/runs/' + run.id + '/artifacts?name=' + artifactName);
  if (!artifacts.some(artifact => artifact.name === artifactName && !artifact.expired)) return;

  await appendFile(env.GITHUB_OUTPUT,
    'enabled=true\nnumber=' + number + '\nbranch=' + target.branch +
    '\ncommit=' + target.commit + '\nartifact=' + artifactName + '\n');
}

async function main(command, argument) {
  if (command === 'select') return selectPreview();
  if (command === 'validate-assets') return validateStaticSite(argument);
  if (command === 'verify-project') {
    return verifyPreviewProject(process.env.CLOUDFLARE_ACCOUNT_ID, process.env.CLOUDFLARE_API_TOKEN);
  }
  throw new Error('Unknown preview workflow command.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2], process.argv[3]).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
