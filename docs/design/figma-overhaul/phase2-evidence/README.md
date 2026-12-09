# Phase 2 pilot evidence — partial

## Status
This folder deliberately records a partial run. The authenticated `/work/mine` route rendered once on the production server at `http://127.0.0.1:3401`; the subsequent navigation redirected to `/login?next=%2Fwork%2Fmine`. As the session is single-active and the operator instructed not to retry authentication after supersession, final authenticated screenshots and keyboard flows remain pending a fresh authorized capture window.

## Current artifacts
- `measurements.json` contains only the actual browser viewport/document dimensions and task count observed on the pre-pilot-CSS baseline. It is explicitly not final acceptance evidence.
- No reference image exports were copied or embedded. Consequently the required same-size side-by-side comparisons are not present.

## Capture matrix still pending
For shell, `/work/mine`, `/work/new`, and existing task dialog: light/dark at 375, 768, 1024, 1440, 1920 CSS px; reflow at 320 px; measured final-build geometry; Thai/extreme data; empty/error/disabled/focus states; keyboard navigation and focus restoration; reference comparisons where licensed reference views can be shown directly.

## Runtime note
Port 3400 returned HTTP 200 and was not used because it belongs to the operator. Port 3401 was used. `/api/health` reported `databaseReachable: true`, `status: degraded`, and `productionReadinessReasons: ["guarantee_storage_not_configured"]`; this unrelated configuration was not changed. The env source file was evaluated in the shell only; no env file was copied into the worktree.

No owner visual sign-off is implied.
