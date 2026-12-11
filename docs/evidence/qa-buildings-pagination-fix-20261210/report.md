# Building pagination: HTTP measurements

Measured against the local app at `http://127.0.0.1:3000` with an ephemeral session cookie. The full, unabridged URLs measured from `.permission-pagination a` are in [`before.json`](before.json) and [`after.json`](after.json); cursor values were taken from the rendered href, not invented. Reproduce with `python3 docs/evidence/qa-buildings-pagination-fix-20261210/measure.py after` after minting a local session. The script does not write the session token to evidence.

| Request | Before | After |
|---|---:|---:|
| `/buildings?view=list`: HTTP / rendered card elements | 200 / 100 | 200 / 100 |
| First-page next href | `/buildings?page=2&after=<rendered cursor>` | `/buildings?view=list&page=2&after=<rendered cursor>` |
| Follow first-page next href: HTTP / card elements | 200 / 0 | 200 / 100 |
| Second-page previous href | unavailable (map mode) | `/buildings?view=list&page=1&before=<rendered cursor>` |
| Second-page next href | unavailable (map mode) | `/buildings?view=list&page=3&after=<rendered cursor>` |
| Same second-page href with `view=list` removed: HTTP / cards | 200 / 0 | 200 / 0 |
| `/buildings` (default map): HTTP / cards | 200 / 0 | 200 / 0 |
| `/buildings/bcc25ff5-bd9a-4a83-8b6b-ab96763b6c47`: HTTP | 200 | 200 |

Counts are actual parsed HTML elements with class `permission-overview-card`, not counts of repeated marker text in streamed HTML. On page 1 there is no previous link; on page 2 both previous and next URLs contain `view=list`.

## Executed checks

- `npm test -- building-query`: RED exit 1 (expected `null` instead of `list`), then GREEN exit 0, 6 tests.
- `npm run verify`: background job, exit 0; lint 0 errors / 2 pre-existing warnings, typecheck complete, Vitest 249 files passed / 1 skipped, 7650 tests passed / 5 skipped, DB privilege inventory tests 5 passed, CSS quality 0 violations, import closure 783 files checked and 6 fixture tests passed.
- `git diff --check`: exit 0.
- `git diff --name-only`: includes our three in-scope source files **plus three pre-existing out-of-scope edits**: `src/app/(platform)/buildings/permission-buildings.css`, `src/app/(platform)/guarantees/deposit.css`, `src/styles/app-shell.module.css`. These were already modified before this task and were not edited here. Git does not list untracked evidence in `git diff --name-only`; use `git status --short` to see the evidence folder. Thus the literal whole-tree AC5 cannot be met without modifying someone else's work.

No browser automation, CSS/layout edits, or production deployment were performed. These measurements are for Joy's independent QA decision, not a QA verdict.

Last 20 lines of the actual `npm run verify` output (exit 0):

```text
559 files checked; 0 CSS quality violations; development-only legacy routes excluded (production 404)

> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 783 files checked
✔ healthy committed imports exit zero (4183.8789ms)
✔ an imported file left untracked is reported with importer and target (3792.503ms)
✔ an imported file deleted before the check is reported (3492.7699ms)
✔ alias and relative specifiers resolve while bare packages are ignored (3657.5452ms)
✔ generated JSON and Next dev type imports are ignored (4510.8986ms)
✔ --json emits the same violations as the text report (4528.2092ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 24398.7264
```
