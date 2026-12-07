# Pueblo Payload DEV reader

The candidate is based on `pueblo-magico/magico-web/cms-dev-pilot` at `53104df0157b7e296b3042248a7e5861a0c04c4e`, the verified build of the existing CMS pilot alias. The `dev` workflow targets a separate Pages origin and the repository delivery policy lists shared DEV as planned. Promotion to the CMS pilot alias requires explicit approval for the exact build and target.

The parallel [Payload installation](../payload-cms/README.md) is mounted at `/payload-dev/admin` in the CMS DEV pilot Pages project. The same Pages artifact contains its Admin, API, and assets. The Website editor at `/admin/contenido` remains active and keeps the existing `/admin` redirect.

## Shared existing content

On the approved CMS DEV pilot, set `CMS_PAYLOAD_SHARED_EDITOR_ENABLED=true` alongside `CMS_PAYLOAD_DEV_ENABLED=true` to add **Contenido compartido** to the Payload Admin navigation. Use this screen for events, retreats and proposals stored in the current CMS. It opens the existing editor on a Payload Admin URL and uses the Website's existing editorial API logic and CMS database. Either editor opens the same entry ID, draft revision, public snapshot, preview links and activity history. Saves in either editor require the current revision.

Sign in to Payload with a Mágico Auth identity that has both an active Payload editor grant and an active grant in the existing CMS. Draft editors can work on drafts and request previews. Payload publishers and administrators can also publish, withdraw or manage proposal links. The Website checks both permissions on every request to the shared screen. Code-backed public pages need an explicit import before they appear in the shared library.

The shared screen uses the existing Website DEV CMS bindings and edits entries in place. Disable its flag to remove the shared entry point while retaining edits in the current CMS.

## Fixture contract

With `CMS_PAYLOAD_DEV_ENABLED=true` on the exact CMS pilot origin, `/payload-dev/eventos/<slug>` uses the standard event renderer. POST `/payload-dev/api/v1/cms/calendar` uses the existing calendar response shape. Its cards open the candidate renderer, which retains each event's canonical public URL. Candidate responses are private-cache/no-store and noindex.

The Pages router calls the mounted provider in process. GET `/payload-dev/api/v1/published/events?installation=pueblo-magico&prefix=payload-dev-rehearsal-01-&limit=100` returns `{ version: 1, installation, next: null, items }`. Each item supplies `id`, `slug`, `kind: "event"`, `state: "published"`, integer published `revision`, `canonicalUrl`, and the published `content` in Website's event DTO. The candidate uses a bounded, unpaginated synthetic cohort. It accepts canonical URLs at `https://experienciamagico.com/eventos/<slug>` and retains the legacy rules for dates, images and booking links. Unexpected publication states, proposals and slugs outside the cohort are excluded. Invalid envelopes or a failed provider read return a candidate-only error.

Confirm the actual route, field mapping, completeness boundary and canonical origin with provider-side tests before rollout. The fixture is local evidence. Record owner approvals and live evidence in the Pueblo rehearsal review.

## Approved rehearsal prerequisites

1. Record the approved protected DEV promotion path, the exact Website Pages project/account/origin and artifact, the existing CMS fixture binding and the current OIDC issuer/callback. Confirm the retained legacy reader and static routes before enabling the candidate.
2. Verify the combined Pages artifact, dedicated `PAYLOAD_D1` and `PAYLOAD_R2` bindings, migration ledger, backup/restore, media mapping and scopes. Verify the Website's existing Mágico Auth callback at `/api/v1/auth/callback` routes each editor's signed login transaction. Qualify the pinned runtime and measure request CPU. Confirm the event model mapping, published feed, scoped editorial API and fixture import against the same build.
3. Obtain explicit approval for the exact targets and synthetic writes. Stage and review the import report, including the deliberate slug conflict, rerun the import and verify stable IDs and zero duplicates. Compare the candidate and legacy agenda, routes, media and Reservas links. The private proposal control stays on its current authority.
4. Run the Staff Portal draft/preview exercise with authorized, read-only and revoked users. A separately authorized Payload CMS editor performs any publish/unpublish rehearsal.

## Disable and preserve

Disable the Staff Payload mode before switching the Website reader off. Keep the Payload database and media bindings available for recovery. During any future writer cutover, freeze both writers and export the candidate's latest draft, public revision, stable ID, base revision and media references to an approved encrypted backup. Reconcile the three versions (legacy base, current legacy and current Payload) by stable ID and compare fields. Resolve conflicts with the editor, dry-run the import into the approved restore target and verify content/media and the unchanged publication separately. Resume the previous writer only after readback and single-writer verification. A flip of either feature flag does not copy drafts.
