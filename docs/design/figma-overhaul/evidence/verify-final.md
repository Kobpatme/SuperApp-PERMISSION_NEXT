# FG-0 · Technical gate (author run)

Command: `cd "$HERMES_KANBAN_WORKSPACE" && npm run verify` (terminal background timeout 900 seconds; stdout/stderr redirected to `fg0-verify-final.log` in profile scratch; `process_manage` returned `VERIFY_EXIT=0`, process exit 0).

HEAD at rerun: `96483d7835903f26f5f859cf063ee5433ee9a63c`.

Vitest 246 files passed / 1 skipped, 7,628 tests passed / 5 skipped. Static privilege-inventory fixture 5 passed. No authenticated browser/DB integration test is implied by this gate.

Last 20 lines of the actual `npm run verify` log (blank lines included):

```text
553 files checked; 0 CSS quality violations; development-only legacy routes excluded (production 404)

> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 783 files checked
✔ healthy committed imports exit zero (1838.3024ms)
✔ an imported file left untracked is reported with importer and target (1427.1108ms)
✔ an imported file deleted before the check is reported (1452.599ms)
✔ alias and relative specifiers resolve while bare packages are ignored (1468.4777ms)
✔ generated JSON and Next dev type imports are ignored (1412.7619ms)
✔ --json emits the same violations as the text report (1752.4778ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9474.1723
```
