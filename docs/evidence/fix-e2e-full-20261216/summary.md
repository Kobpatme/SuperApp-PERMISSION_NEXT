# E2E full-suite evidence — 2026-12-16

## Commands and results

- `npm run build` — exit 0. Fresh Next.js 16.4.6 production build completed after removing the junction-incompatible `outputFileTracingRoot: process.cwd()` setting from `next.config.ts`.
- `npm run test:e2e` — exit 1 after 37.2 minutes. Playwright discovered and executed 765 tests in 27 specs with `workers: 1`; result: **88 passed, 42 failed, 28 timed out, 607 skipped**. Therefore `passed + skipped = 695`, not 765.
- `npx playwright test e2e/auth.spec.ts e2e/security.spec.ts e2e/workspace.spec.ts` — exit 1; 7 passed, 14 failed. This targeted rerun confirmed the remaining failures are not web-server bootstrap failures.
- `npm run verify` — exit 0: lint (0 errors, 2 existing warnings), typecheck, 7,669 passed / 5 skipped unit tests, privilege inventory, CSS quality, import closure and fixture tests all passed.

## Root causes fixed in this task

1. Next/Turbopack rejected the physical-vs-junction project path because `outputFileTracingRoot` was set to `process.cwd()`. The project default tracing root is now used.
2. The existing isolated `permission_next_ux_test` database was owned by `postgres`; runtime role `permission_core_app` could not run schema migrations. `scripts/ux-test-db.mjs` now uses `DATABASE_URL_MIGRATE` only for isolated DB creation, migration, seed, and auth-state preparation, while the application runtime remains on the test runtime URL.
3. E2E fixture DB helpers now use the migration URL for direct fixture mutations, including `sync-session.spec.ts`, so RLS-protected test setup does not target the staging database or fail under the runtime role.
4. The fixture database contained legacy audit rows with null sequence/hash. The test-only seed now truncates `audit_logs` (with cascade) before reseeding, resetting the append-only audit chain without touching any real database.

## Remaining failures

The full report is in `e2e-results.json`; `e2e-summary.json` contains per-spec counts and all failed test names with spec line and first error line. The dominant remaining runtime failures are:

- 28 test timeouts, including workspace route controls and mobile admin focus.
- 42 assertion/build failures across navigation, building editor, work composition, motion and security specs.
- The targeted auth/security run still reports current UI contract mismatches (for example expired-login copy and rate-limit copy), and workspace tests cannot find the building search textbox after the pre-seeded authenticated session.

No E2E test was weakened, skipped by configuration, or changed to hide a failure. No staging/real database was migrated, seeded, truncated, or deleted.

## Changed files

- `next.config.ts`
- `scripts/ux-test-db.mjs`
- `e2e/fixture-db.ts`
- `e2e/sync-session.spec.ts`
- `docs/evidence/fix-e2e-full-20261216/summary.md`
- `docs/evidence/fix-e2e-full-20261216/e2e-results.json`
- `docs/evidence/fix-e2e-full-20261216/e2e-summary.json`
- `docs/evidence/fix-e2e-full-20261216/full-e2e-command.log`
- `docs/evidence/fix-e2e-full-20261216/targeted-e2e-command.log`
