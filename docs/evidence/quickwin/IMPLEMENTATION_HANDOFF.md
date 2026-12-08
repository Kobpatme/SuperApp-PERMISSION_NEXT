# QW-2 implementation handoff

**Status:** Partial implementation, ready for independent QA. `npm run verify` passes, but this is not a QA verdict. Runtime before/after measurements could not be collected in this worker session: all protected page requests redirect to login without a session, and no authorized browser session was available. Numbers marked *source intent* below are CSS/DOM targets, not computed post-change measurements.

## Changes

- Shared dashboard/PO list table rules in `src/styles/ui.css`: headers 13px/700/1.6, cells 14px/1.6; sticky header stacking; scoped separate borders and internal scroll to `.workspace-queue-table` and `.po-table`.
- `/work/mine` only selectors in `src/features/work/screens/work-list.module.css`: table 13px/14px, sticky `th`, reduced cell/header padding, internal desktop scroll with mobile cap disabled; changed mobile pseudo-label from “งาน / Job” to “งาน”.
- `src/features/work/components/task-actions.tsx`: replaced visible per-row actions with native keyboard-accessible `<details>/<summary>` disclosure, Thai accessible name, 44px minimum summary height, and return focus to summary when the existing dialog closes; capability checks, action handlers, server form payloads and destinations unchanged.
- `/buildings` scoped vendor controls in `src/app/(platform)/buildings/permission-buildings.css`: buttons 13px; dropdown/options/group/scale 12px; no map tile, attribution or canvas changes.
- Thai display copy in the approved scope: Work search/table label, PO list/pages/navigation and site-facility PageHeader labels. Site-facility PageHeader uses the Thai segment of the existing glossary copy; registry and permission/navigation destinations remain unchanged. Updated module-nav and work-filter tests.

Tracked changes (17 files):
`src/app/(platform)/buildings/buildings-workspace.tsx`, `src/app/(platform)/buildings/permission-buildings.css`, `src/app/(platform)/po-tracking/[id]/page.tsx`, `src/app/(platform)/po-tracking/new/page.tsx`, `src/app/(platform)/po-tracking/page.tsx`, `src/app/(platform)/po-tracking/stock/page.tsx`, `src/components/module-nav.test.tsx`, `src/components/module-nav.tsx`, `src/features/po-tracking/po-tracking-list.tsx`, `src/features/work/components/task-actions.tsx`, `src/features/work/components/task-table.tsx`, `src/features/work/components/work-filters.test.tsx`, `src/features/work/components/work-filters.tsx`, `src/features/work/screens/work-list.module.css`, `src/lib/module-registry.ts`, `src/modules/site-facility/workspace.tsx`, `src/styles/ui.css`.

## Baseline → after

Baseline is the parent-provided Joy report in `docs/design/quickwin-consistency/evidence/measurements.json` and its verification note. Parent baselines are not re-measured in this run.

| Requirement | Before | After (what is established) |
|---|---|---|
| Table `th` / `td` | Reported `th`: 12/13/14px by route; observed `td`: 13/14px | CSS now sets scoped list headers to 13px/700/1.6 and cells to 14px/1.6. Post-change computed pixels not measured. |
| Sticky list headers | Reported dashboard `true`, Work `false`, PO `true`; note says dashboard/PO were not scroll-exercised at baseline | Sticky CSS applied to Work table headers and retained on dashboard/PO. No post-change scroll exercise or runtime confirmation. |
| Work row / actions | Reported `/work/mine` row 116.45px desktop; parent evidence note reports 116.453–116.953px desktop and mobile cards 381.875–433.875px. Existing action counts in that note: 5/2/2/2 by row/state. | **After:** row/action implementation in source; actual height/action counts not measured. `summary` is a native disclosure trigger with 44px minimum height. The row count at source is one trigger; the action buttons are revealed only after opening the disclosure. Do not infer final pixel geometry from source alone. |
| Buildings text / controls | Reported small text 8/10/11px; baseline probe saw 11px map buttons/options and 10px scale; the 8px arrow was an icon-like node | Scoped CSS intent: controls 12px minimum; buttons 13px. No post-change computed styles/manual SDK state verification. |
| TH/EN labels and grouping | Parent baseline noted bilingual navigation and original mixed PO/Work labels | Changed visible PO/Work/site-facility copy to Thai and Work mobile label to Thai. No browser check of final labels or duplicate group links; permissions and destinations were not modified. |

**Outstanding evidence/risks:** no post-change 1440×900 or 375×812 screenshots/measurements; no real 375px overflow/focus check; no scroll-based sticky test; no menu interaction/ARIA/hit-area browser test; row-height targets remain unverified. Native disclosure semantics and unchanged capability guards are covered by code inspection, not an interactive QA run. Do not report this as “QA PASS”.

## Verification actually run

- `npm run typecheck` — exit 0.
- Targeted Vitest for 7 related files — **65 passed**.
- `npm run verify` (requested timeout 900s) — **exit 0**; 246 test files passed, 1 skipped; 7,629 tests passed, 5 skipped; DB privilege-inventory 5/5; CSS check 553 files / 0 violations; import closure 783 files; closure fixture tests 6/6.
- `git diff --check` — exit 0. Diff contains only the 18 in-scope or explicitly approved files listed above. `git status --short` still shows untracked parent evidence under `docs/design/quickwin-consistency/`, plus protected pre-existing `scratch/setup-f06-db.mjs`, `scratch/verify-f06-final.mjs`, and `src/__security_evidence__/f06-audit-evidence.test.ts`; none were staged, edited, or removed. Git emitted only existing LF→CRLF warnings for the PO stock page and copy test.

### Last 20 lines of final `npm run verify` output

```text
553 files checked; 0 CSS quality violations; development-only legacy routes excluded (production 404)

> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 783 files checked
✔ healthy committed imports exit zero (1694.0124ms)
✔ an imported file left untracked is reported with importer and target (1394.3537ms)
✔ an imported file deleted before the check is reported (1401.8462ms)
✔ alias and relative specifiers resolve while bare packages are ignored (1450.4384ms)
✔ generated JSON and Next dev type imports are ignored (1442.8762ms)
✔ --json emits the same violations as the text report (1609.9075ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9123.3571
```
