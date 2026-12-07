# Opt-in PR previews

A maintainer can enable automatic static previews for any same-repository PR
against `main`, including a draft. Apply the label `preview:auto-deploy` once.
GitHub CLI accepts either the branch name or the PR URL.

```sh
gh pr edit '<branch-or-PR-URL>' --repo pueblo-magico/magico-web --add-label preview:auto-deploy
```

Applying the label triggers the first build. Each successful build after a push
updates `https://pr-<PR-number>.pueblo-magico-web-2pw.pages.dev`. For an event,
append its page path to that URL. The preview workflow exposes the link as its
GitHub environment URL and in the deployment job summary.

Remove the label to stop future uploads. The last successful version remains
available until the PR closes. Closing the PR cleans up its `pr-<number>`
deployments. Manually uploaded branch URLs keep their own lifecycle.

## One-time configuration

Enable deployment branch rules for the GitHub `preview` environment and allow
only `main`. Store an account-scoped Cloudflare Pages Edit token for the dedicated
development account as the environment secret `CLOUDFLARE_PR_PREVIEW_TOKEN`.
The Cloudflare account and project identity are verified before deployment.
The build uploads a static artifact to GitHub Actions. The default-branch
deployment workflow verifies the current PR head and label and publishes the
artifact without loading Pages Functions or running code from the artifact.
