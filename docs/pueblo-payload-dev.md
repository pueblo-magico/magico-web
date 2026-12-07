# Pueblo Payload DEV reader

The candidate is based on `pueblo-magico/magico-web/cms-dev-pilot` at `53104df0157b7e296b3042248a7e5861a0c04c4e`, the verified build of the existing CMS pilot alias. The `dev` workflow targets a separate Pages origin and the repository delivery policy lists shared DEV as planned. Promotion to the CMS pilot alias requires explicit approval for the exact build and target.

The parallel [Payload installation](../payload-cms/README.md) owns its own Editorial Admin, people, media, events, retreats, and proposals. The Website editor at `/admin/contenido` remains active. Old `/admin` bookmarks redirect to that editor after the removal of the obsolete UI and its GitHub OAuth endpoints.

## Fixture contract

With `CMS_PAYLOAD_DEV_ENABLED=true` on the exact CMS pilot origin, `/payload-dev/eventos/<slug>` uses the standard event renderer. POST `/payload-dev/api/v1/cms/calendar` uses the existing calendar response shape. Its cards open the candidate renderer, which retains each event's canonical public URL. Candidate responses are private-cache/no-store and noindex.

`CMS_PAYLOAD_DEV_ORIGIN` must be the exact approved HTTPS Worker origin in Pueblo DEV. The fixture responds to GET `/api/v1/published/events?installation=pueblo-magico&prefix=payload-dev-rehearsal-01-&limit=100` with `{ version: 1, installation, next: null, items }`. Each item supplies `id`, `slug`, `kind: "event"`, `state: "published"`, integer published `revision`, `canonicalUrl`, and the published `content` in Website's event DTO. The candidate uses a bounded, unpaginated synthetic cohort. It accepts canonical URLs at `https://experienciamagico.com/eventos/<slug>` and retains the legacy rules for dates, images and booking links. Unexpected publication states, proposals and slugs outside the cohort are excluded. Invalid envelopes or a failed provider read return a candidate-only error.

Confirm the actual route, field mapping, completeness boundary and canonical origin with provider-side tests before rollout. The fixture is local evidence. Record owner approvals and live evidence in the Pueblo rehearsal review.

## Approved rehearsal prerequisites

1. Record the approved protected DEV promotion path, the exact Website Pages project/account/origin and artifact, the existing CMS fixture binding and the current OIDC issuer/callback. Confirm the retained legacy reader and static routes before enabling the candidate.
2. Verify the isolated Pueblo Payload Worker and its artifact, D1/R2 identities, migration ledger, backup/restore, media mapping and allowed scopes. Qualify the pinned runtime and measure request CPU. Confirm the event model mapping, published feed, scoped editorial API and fixture import against the same build.
3. Obtain explicit approval for the exact targets and synthetic writes. Stage and review the import report, including the deliberate slug conflict, rerun the import and verify stable IDs and zero duplicates. Compare the candidate and legacy agenda, routes, media and Reservas links. The private proposal control stays on its current authority.
4. Run the Staff Portal draft/preview exercise with authorized, read-only and revoked users. A separately authorized Payload CMS editor performs any publish/unpublish rehearsal.

## Disable and preserve

Disable the Staff Payload mode before switching the Website reader off. Keep the Payload database and media bindings available for recovery. During any future writer cutover, freeze both writers and export the candidate's latest draft, public revision, stable ID, base revision and media references to an approved encrypted backup. Reconcile the three versions (legacy base, current legacy and current Payload) by stable ID and compare fields. Resolve conflicts with the editor, dry-run the import into the approved restore target and verify content/media and the unchanged publication separately. Resume the previous writer only after readback and single-writer verification. A flip of either feature flag does not copy drafts.
