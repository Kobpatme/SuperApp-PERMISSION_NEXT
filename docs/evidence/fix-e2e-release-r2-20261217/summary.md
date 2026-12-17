# E2E release R2 evidence — 2026-12-17

## Verdict boundary

Implementation and deterministic verification completed. Independent QA remains the owner of final release acceptance; this report does not self-approve the release.

## Targeted failures and fixes

### `e2e/building-editor.spec.ts`

- **Root cause:** the isolated production-like E2E server ran with `NODE_ENV=production` but the fixture did not set `APP_ORIGIN`; mutation requests with the test Origin were rejected by the server-side same-origin guard as 403. The fixture also failed to refresh existing role assignments' scope grants when reseeding.
- **Fix:** `scripts/ux-test-db.mjs` now sets `APP_ORIGIN=http://localhost:3100` only for the local E2E server and deterministically refreshes each fixture assignment's `ALL` scope grant. The test's final search locator now uses the source's actual accessible role (`combobox`, not `textbox`). A query-bearing buildings URL opens list mode so autocomplete is available.
- **Conflict case:** the UI copy now contains the established `building_changed` phrase expected by the regression while retaining the recovery guidance.
- **Result:** targeted building-editor coverage passed 4/4; full release includes all building-editor tests and passed.

### `e2e/login-transition.spec.ts`

- **Root cause:** the transition implementation returned early for reduced-motion media, so the handoff marker and departure cover were absent; the streamed-skeleton contract also had the split timing collapsed to zero.
- **Fix:** preserve the departure cover and handoff marker, use the 1000 ms split and 1500 ms normal-motion destination delay, and use zero destination delay for reduced-motion so `settlePresentation` can observe a settled page within its bounded wait.
- **Result:** targeted login-transition coverage passed 7/7, including dark 1440/390, streamed skeleton, pending auth, and reduced-motion cases.

### `e2e/security.spec.ts`

- **Root cause:** PostgreSQL timestamp decoding can produce a string in the production-like path; comparing it directly with `Date` caused the login action to fall into the service-error path instead of returning the generic security feedback.
- **Fix:** normalize `locked_until` through `new Date(...)` before expiry comparisons.
- **Result:** targeted security case passed; full security coverage passed 6/6.

### `e2e/motion.spec.ts`

- **Root cause:** the reduced-motion transition had been kept alive by the normal 1500 ms destination delay, exceeding the settle window.
- **Fix:** reduced-motion uses zero destination delay while preserving the source's reduced-motion CSS suppression for regular page motion.
- **Result:** motion passed 2/2 in targeted and full release runs.

## Commands and actual results

| Command | Exit | Result | Elapsed |
|---|---:|---|---:|
| `npm run build` | 0 | Next production build completed | recorded in command output; final build passed |
| `npm run test:e2e:release -- --grep "(login split|keeps login cover|login result|inactive and locked|source-complete create|duplicate names|read-only and temporary|audit failure|team scopes|motion respects)"` | 0 | 16 passed | 59.0s |
| `npm run test:e2e:release` | 0 | **85 passed, 0 failed, 0 timed out** | 8.3m |
| `npm run verify` | 0 | 251 files passed, 1 skipped; 7,670 passed, 5 skipped; DB privilege 5/5; CSS 561 files/0 violations; import closure 788 files OK | Vitest 134.97s; import closure 10.514s (full command completed successfully) |
| `git diff --check` | 0 | no whitespace errors | immediate |
| E2E forbidden-marker scan (`.only`, `test.skip`, `test.fixme`) | 0 matches | no matching markers in `e2e/**` | immediate |

## Changed files (`git diff --name-only`)

```text
e2e/building-editor.spec.ts
scripts/ux-test-db.mjs
src/app/(platform)/buildings/page.tsx
src/app/login/actions.ts
src/components/auth/login-transition.tsx
src/lib/copy.ts
src/styles/auth.css
```

No database migration, production database, package lock, commit, push, or deploy was changed.

## Last observed gate output

```text
85 passed (8.3m)

Test Files  251 passed | 1 skipped (252)
Tests  7670 passed | 5 skipped (7675)
5 passed, 0 failed (DB privilege inventory)
561 files checked; 0 CSS quality violations
import closure OK: 788 files checked
6 passed, 0 failed (import-closure fixture tests)
```
