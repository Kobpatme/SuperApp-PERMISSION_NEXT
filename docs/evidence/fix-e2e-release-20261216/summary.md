# Release E2E R1 evidence (2026-12-17)

## Scope
Ran the release subset through the repository script without `UX_EXTERNAL_SERVER`. The script already exists in `package.json` and uses the fresh `scripts/ux-test-db.mjs e2e-server` web server from Playwright config.

## Commands and results

| Command | Exit | Result | Elapsed |
|---|---:|---|---:|
| `npm test -- --run src/lib/auth.test.ts` | 0 | 10 passed | 1.42s |
| `npm run build` | 0 | Next production build completed | recorded by command output |
| `npm run test:e2e:release` | 1 | 85 total, 67 passed, 17 failed, 0 timed out | 7.5m |
| `npm run verify` | 0 | 7,670 passed, 5 skipped; lint/typecheck/CSS/import gates passed | 58.76s + subcommands |

The release run was a fresh server run. It did not use `UX_EXTERNAL_SERVER`.

## Current findings

- `building-editor.spec.ts`: 4 failures were fixture permission drift. The seeded `platform_admin` role lacked `building.record.create` and `building.record.update`; `scripts/ux-test-db.mjs` now seeds these permissions idempotently.
- `workspace.spec.ts`: responsive overflow was fixed for the guarantees personal dashboard, but the fresh release run still reports a visible `<small>` at `10.8333px` and an empty document title on the 404 route. The latest source changes add a 12px workspace font floor and explicit not-found metadata; a new build/release rerun is still required to verify them.
- `security.spec.ts`: session touch is still failing in the fresh E2E run. The app now normalizes timestamp-text values from the database driver, but the exact production failure needs another fresh run after rebuild. The conditional touch intentionally tolerates a concurrent request that already touched the row.
- `security.spec.ts`: the locked-account feedback test still fails to find `.auth-error`; the fixture cleanup now removes the shared fallback rate-limit bucket between inactive and locked phases, but this remains unverified and needs root-cause follow-up.
- `login-transition.spec.ts`: 4 failures occurred in this run (dark/reduced-motion transition timing). These are timing/flakiness regressions observed while the release suite was run and must not be called green.

## Files changed

- `e2e/security.spec.ts`
- `scripts/ux-test-db.mjs`
- `src/app/(platform)/buildings/page.tsx`
- `src/app/(platform)/guarantees/deposit.css`
- `src/app/not-found.tsx`
- `src/lib/auth.test.ts`
- `src/lib/auth.ts`
- `src/styles/work.css`
- `src/styles/ui.css`

`git diff --name-only` at evidence capture:

```text
e2e/security.spec.ts
scripts/ux-test-db.mjs
src/app/(platform)/buildings/page.tsx
src/app/(platform)/guarantees/deposit.css
src/app/not-found.tsx
src/lib/auth.test.ts
src/lib/auth.ts
src/styles/work.css
src/styles/ui.css
```

## Verdict
Implementation is partial; release acceptance is **not met** because the fresh release subset exited 1. `npm run verify` is green. QA must rerun the full release subset after the remaining security/workspace/building-editor and transition findings are resolved.
