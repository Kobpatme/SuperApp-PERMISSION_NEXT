# GL-DEV-MODULESEED — isolated evidence

Artifact: `supabase/migrations/0102_core_module_settings_seed_permission_out_site_facility.sql` (two `enabled=true` inserts, `ON CONFLICT (module_id) DO NOTHING`; no policies or grants changed). HEAD at start: `5bdb7f4` on `codex/system-improvements-round-1`.

## Disposable PostgreSQL (:5432, generated database only)

`node docs/evidence/gl-moduleseed/disposable-proof.mjs` exit **0**; complete output `disposable-proof.log`. It checks `current_database()` before writes, applies all **101** ordered SQL migrations with a migration ledger, compares the snapshot after 0101 with the state after 0102, and drops its own database in `finally`.

| module_id | Before 0102 | After 0102 |
|---|---|---|
| buildings | true, version 1 | true, version 1 |
| car-booking | true, version 1 | true, version 1 |
| duct-rental | false, version 1 | false, version 1 |
| guarantees | true, version 1 | true, version 1 |
| work | true, version 1 | true, version 1 |
| permission-out | absent | true, version 1 |
| site-facility | absent | true, version 1 |
| **Rows** | **5** | **7** |

The non-admin boolean gate used by migration 0068 (`false OR EXISTS enabled setting`) returned `true` for both modules (**2/2**), without invoking `is_platform_admin`. The module manifest additionally requires `lifecycle: active` (both are active), and the application still requires the user's entry capability. Disposable database `permission_next_moduleseed_c000455a9feb` dropped; `pg_database` remaining count **0**. An initial probe exited **1** at migration 0059 (`42P01`) because the first harness omitted the `schema_migrations` ledger required by that migration; its database `permission_next_moduleseed_8911c6a5125b` also dropped (remaining **0**). Harness corrected to match `scripts/migrate-postgres.mjs`.

## Gates

| Command | Exit | Output / last lines |
|---|---:|---|
| `npx tsc --noEmit` | 0 | `tsc.log` (empty stdout/stderr) |
| `npm run check:css` | 0 | `css.log`: 559 files, 0 violations |
| `npx vitest run --exclude "**/*.integration.test.ts" --maxWorkers=2` | 0 | `vitest.log`: 249 passed/1 skipped files, 7649 passed/5 skipped tests |
| `npm run verify` | 0 | `verify.log`: CSS 559/0, import closure 789; fixture 6 passed (see last 20 lines in log) |
| `npm run test:admin-delete:db` (invoked through `baseline-wrapper.mjs`) | 0 | `baseline.log`: 1 file, 10 passed; migration/inventory passed |
| `git diff --check -- supabase/migrations/0102_core_module_settings_seed_permission_out_site_facility.sql docs/evidence/gl-moduleseed` | 0 | no diagnostics |
| `git status --porcelain` | 0 | pre-existing unrelated modified/untracked paths remain; new paths from this task are migration 0102 and `docs/evidence/gl-moduleseed/` only |

The baseline runner has a fixed fixture database name and does not clean up. `baseline-wrapper.mjs` found its database **already existed (preexisting=1)** and deliberately did not drop someone else's fixture. It invoked the required npm command and returned 0. Our separately generated proof databases were both removed. No migration was applied to `permission_superapp_dev` or staging.

## Admin UI

No second Admin toggle is necessary for an environment where migration 0102 is actually applied and these rows do not already exist: `readModuleSettings` loads the rows; `effectiveModuleEnabled` prefers the row's `true` over `enabledByDefault: false` when the manifest is active. `setModuleEnabledAction` is an optional audited override and uses upsert; existing `false` settings remain `false` because the seed is `DO NOTHING`, so an admin must enable those manually. The user must still have the module's `module.view` capability; the seed does not grant it. Application-side `readModuleSettings` additionally requires a valid current user without mandatory password change.

**Not QA sign-off.** Joy/QA should review independently and decide if/when to apply to each approved environment. No UI/browser or real dev/staging application test was run.
