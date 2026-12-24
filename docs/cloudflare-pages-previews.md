# Cloudflare Pages environments

Pull requests targeting `main` run `.github/workflows/preview.yml` as a
build-only validation. That workflow does not receive Cloudflare credentials,
create a GitHub deployment, or publish a Cloudflare Pages preview.

This prevents ordinary pull requests from creating one Cloudflare branch per
PR. The production account keeps one explicitly promoted DEV branch only.

## Stable DEV deployment

Development releases use `.github/workflows/deploy-dev.yml`. Pushing an
explicitly selected commit to the Git branch `dev` builds it and deploys to the
Cloudflare Pages branch `dev` in the production-account
`pueblo-magico-web` project. The workflow can also be started manually with an
explicit confirmation. The stable origin and registered OIDC callback remain:

`https://dev.pueblo-magico-web.pages.dev`

The workflow uses the existing repository secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

The DEV branch currently uses the Pages preview-environment bindings of the
production project. This is a temporary operating decision and does not
re-enable per-PR deployments.

Before each DEV deployment, the workflow patches only the Pages `preview`
environment with the registered website base URL, DEV Mágico Auth issuer and
client ID, and a newly generated session-cookie secret. Production environment
variables and secrets are not included in that API update.

The workflow then moves `wrangler.toml` aside only inside the ephemeral CI
checkout. A Pages deployment containing `pages_build_output_dir` treats the
Wrangler file as the source of truth and would otherwise overwrite the preview
variables configured immediately before deployment. The committed Wrangler
configuration remains unchanged and continues to describe production/local
bindings.

## Production deployment

Pushing a commit to `main`, normally by merging a reviewed pull request,
starts `.github/workflows/deploy.yml` and deploys that commit to the
production branch of the `pueblo-magico-web` Cloudflare Pages project.

The GitHub Actions `production` environment uses a custom deployment branch
rule for `main` and has Required reviewers disabled. Operators can also use
**Run workflow** from `main` to redeploy the current commit.

## Legacy preview cleanup

`.github/workflows/cleanup-preview.yml` remains temporarily enabled on pull
request closure so legacy `pr-*` deployments can be deleted. It does not target
the stable `dev` branch and does not create deployments. Remove the cleanup
workflow after all legacy PR aliases have been removed.

## OIDC behavior

Mágico Auth requires an exact callback origin. The stable DEV deployment uses
same-origin `/api/v1/auth/login`; pull-request builds set the public login URL
to the registered stable DEV origin only for build validation. No ephemeral
`pr-*` callback hosts or wildcard callbacks are registered.


## Staff Panel in the Website account menu

Set the server-only WEBSITE_STAFF_PORTAL_ORIGIN to the matching Staff Portal
HTTPS origin and WEBSITE_STAFF_MEMBERSHIP_TOKEN to the Website-specific
credential configured on that Worker. Keep VITE_STAFF_PORTAL_URL on the same
environment. The Website checks only the verified issuer and subject of its
own session using POST /api/v1/integrations/website/staff-membership.
A positive allowed decision enables the Staff Panel link. Sign-in and
sign-out remain available when the membership integration is unavailable.
