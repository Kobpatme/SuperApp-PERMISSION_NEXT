# PO fixture local repro (working tree at 8efe9df; not committed or pushed)

## Scope and result

- `src/modules/po-tracking/service.integration.test.ts:137`: keyset teardown now closes lines (`status='closed'`, increments `version`) rather than deleting them. There is no `void` value in the `po_lines.status` constraint; `closed` is the domain-permitted terminal status. The negative test of forbidden DELETE at line 209 remains intact.
- `src/modules/po-tracking/service.integration.test.ts:86,120,278-279`: register the event and keyset writers after count-sensitive report/manual-line assertions. Closed rows are still counted by reports, so status update alone cannot restore counts in a shared clone. This addresses failures 1 and 4 without altering assertions; failures 2 and 3 needed the imported fixture.
- `tests/fixtures/po-test-clone.ts:41-63`: only the disposable `/permission_next_po_test` branch, and only tracking clones, parses the **tracked** `ข้อมูล/PO Pending Max.xlsx` through the existing PO parser after migrations. It inserts one reconciled `source_import_runs`, 237 `po_lines`, and 237 immutable `source_import_rows` in one transaction. The source contains 237 valid rows, checksum `d4f9057e4ecbdbeaf7eb80fe8921c9f35cd12a6d05b844cc11693ee50945b878`, and 16 M rows with complete-quantity ordered sum `1206000.0000` (5 complete). The test adds two imported lines, giving 239 total and 126 incomplete (125 source + one test line). Source rows 3 and 4 match PO `4032500121`. The existing `tests/fixtures/metrix-import/` JSON is a different domain, not PO data.
- No staging database was changed. No migration, production service, CI YAML, or assertion was edited. Source baseline had only unrelated untracked `gu-*`, `scratch/`, `src/__security_evidence__/` files; they remain untouched.

## Reproduction

Started project portable PG17 with `pg_ctl start`, created only `permission_next_po_test template template0`, then set `PO_TEST_DATABASE_URL` to that loopback database using the local migration URL from `.env.local` (no credential printed). Initial red run: 11 passed / 4 failed, exit 1; failures were guard DELETE, absent `po-pending-max` run, total 7 vs 239, and missing unit M rows. The local `.env.local` has two space-bearing unquoted directory values, so sourcing it printed two harmless shell path errors; the database URL still loaded. Subsequent run suppressed those shell diagnostics. No staging restore was performed.

After changes, `npm run test:po:db` returned exit **0**. Last output:

```text
> permission-next-super-app@0.1.0 test:po:db
> node scripts/po-tracking-test-db.mjs

 RUN  v5.0.0 D:/WebApp/SuperApp PERMISSION_NEXT

 Test Files  1 passed (1)
      Tests  15 passed (15)
   Start at  17:10:31
   Duration  16.66s (tests 84%, import 11%, transform 5%)

test_po_db_exit=0
```

`npm run verify` returned exit **0**: lint (0 errors, 2 pre-existing warnings in auth-session-rls.integration.test.ts), typecheck, unit-safe suite (7649 passed, 5 skipped), privilege inventory (5 passed), CSS (0 violations), import closure, fixture tests (6 passed). Last output:

```text
> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 790 files checked
✔ healthy committed imports exit zero (1755.0606ms)
✔ an imported file left untracked is reported with importer and target (1590.2461ms)
✔ an imported file deleted before the check is reported (1528.0236ms)
✔ alias and relative specifiers resolve while bare packages are ignored (1625.1488ms)
✔ generated JSON and Next dev type imports are ignored (1635.1055ms)
✔ --json emits the same violations as the text report (1900.414ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10165.8097
verify_exit=0
```

`git diff --check` exit 0. `git diff --name-only` before this evidence file listed only `src/modules/po-tracking/service.integration.test.ts` and `tests/fixtures/po-test-clone.ts`. This untracked evidence file is also in scope. Joy owns commit, push, and actual GitLab `po_database` confirmation; no CI-green claim is made here.
