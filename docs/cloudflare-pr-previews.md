# Opt-in PR previews

A maintainer can enable automatic static previews for any same-repository PR
against `main`, including a draft. Apply the label `preview:auto-deploy` once.
GitHub CLI accepts either the branch name or the PR URL.

```sh
gh pr edit '<branch-or-PR-URL>' --repo pueblo-magico/magico-web --add-label preview:auto-deploy
```

Applying the opt-in label triggers the **Build opt-in PR preview** workflow.
Ordinary label changes leave the **Build pull request** check alone. Each
successful build after a push updates `https://pr-<PR-number>.pueblo-magico-web-2pw.pages.dev`. For an event,
append its page path to that URL. The preview workflow exposes the link as its
GitHub environment URL and in the deployment job summary.

Remove the label to stop future uploads. The last successful version remains
available until the PR closes. Closing the PR cleans up its `pr-<number>`
deployments on the DEV Pages project. Manually uploaded branch URLs keep their
own lifecycle.

## Legacy previews on production Pages

The previous workflow published some PR previews on the production Pages
project, `pueblo-magico-web.pages.dev`. Keep these available while their PRs
are open. Remove their legacy preview deployments through the production
Cloudflare admin process as each PR closes.

| Open PR | Legacy preview branch |
| --- | --- |
| [#59](https://github.com/pueblo-magico/magico-web/pull/59) | `pr-59` |
| [#67](https://github.com/pueblo-magico/magico-web/pull/67) | `pr-67` |
| [#69](https://github.com/pueblo-magico/magico-web/pull/69) | `pr-69` |
| [#73](https://github.com/pueblo-magico/magico-web/pull/73) | `pr-73` |
| [#75](https://github.com/pueblo-magico/magico-web/pull/75) | `pr-75` |

These five aliases served HTTP 200 on December 7, 2026. Before removing them,
confirm the PR is closed and each deployment is a preview for the listed branch.
Afterward, confirm the old alias is unavailable. The automatic cleanup uses the
DEV-only credential.

## One-time configuration

Enable deployment branch rules for the GitHub `preview` environment and allow
only `main`. Store an account-scoped Cloudflare Pages Edit token for the dedicated
development account as the environment secret `CLOUDFLARE_PR_PREVIEW_TOKEN`.
The Cloudflare account and project identity are verified before deployment.
The build uploads a static artifact to GitHub Actions. The default-branch
deployment workflow verifies the current PR head and label and publishes the
artifact without loading Pages Functions or running code from the artifact.
