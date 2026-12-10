# GL-DEV-FOCUSFIX — implementation self-check (not QA sign-off)

HEAD at start: `5bdb7f4`. No commit, install, server restart, database write, or changes to other workers' dirty files.

## Changes
- `src/components/account-control.tsx`: use the existing modal `Dialog` for the user account surface, with `aria-haspopup=dialog`, first focus on the dialog close button and explicit return to its trigger.
- `src/app/(platform)/buildings/buildings-workspace.tsx`: use the same dialog for filters; preserve `#permission-filters`, add `aria-haspopup=dialog`, return focus to filter trigger, keep the saved-view controls in the panel.
- `src/components/ui/dialog.tsx`: explicitly wrap Tab/Shift+Tab at the dialog boundaries. Browser observation before this fix showed focus moving to `body` after the last button, despite `showModal()`.

## Actual checks (repo root)
| Command | Exit |
|---|---:|
| `npx tsc --noEmit` | 0 (final rerun 0) |
| `npm run check:css` | 0 (final rerun 0; 559 files; 0 violations) |
| `npx vitest run --exclude "**/*.integration.test.ts" --maxWorkers=2` | 0 (final rerun 0; 249 passed/1 skipped files; 7649 passed/5 skipped tests) |
| `npm run verify` (requested timeout 900s, tracked process) | 0 initially; 1 after final selector edit due two admin lockout test assertions; retry 0 (249 files, 7649 tests passed; fixture-only privilege inventory 5/5, CSS 0, import closure OK) |
| `npx vitest run 'src/app/(platform)/admin/unlock-user-lockout-action.test.ts' --maxWorkers=1` | 0 (4/4 after the verify failure) |
| `git diff --check` | 0 |

The intermediate `verify` exit 1 was in unrelated `unlock-user-lockout-action.test.ts` audit-array assertions (two failures, 7647 other tests passed). The same targeted file then passed 4/4 without a code change, and the full retry passed. No admin/auth file was edited.

`npm run verify` final output (last 20 lines as returned):
```
> permission-next-super-app@0.1.0 check:css
> node scripts/check-css-quality.mjs

559 files checked; 0 CSS quality violations; development-only legacy routes excluded (production 404)

> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 789 files checked
✔ healthy committed imports exit zero (2139.984ms)
✔ an imported file left untracked is reported with importer and target (3129.8402ms)
✔ an imported file deleted before the check is reported (2057.5261ms)
✔ alias and relative specifiers resolve while bare packages are ignored (1828.3537ms)
✔ generated JSON and Next dev type imports are ignored (1969.0661ms)
✔ --json emits the same violations as the text report (2204.1432ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 13491.3769

GATE verify RETRY EXIT=0
```

## Browser self-check
- :3000 with Joy's existing `pn_session` cookie (no login). Clicked `.account-trigger`: `aria-expanded=true`, native dialog opened, initial active element was the visible close button. Four real Tab key events stayed within the dialog after the shared boundary fix. Escape closed it, `aria-expanded=false`, focus returned to trigger. Reopened and clicked the backdrop: closed, `aria-expanded=false`, focus returned. Screenshot: `user-menu-open.png`.
- Filter at :3000 `/buildings?view=list`: initially stayed in a hidden Suspense segment (`#S:0`, `#S:1`), leaving `.permission-filter-toggle` at 0×0; after the server eventually streamed the list, scrolled the visible button into view and clicked it. `aria-haspopup=dialog`, `aria-expanded=true`, native dialog open, initial focus on visible close button. A 35-key Tab cycle remained inside the dialog (35/35); the first attempt exposed that descendants of a closed `<details>` still had client rects, so the shared boundary selector now excludes those elements. Escape closed with `aria-expanded=false` and returned focus to trigger. Reopened via pointer and clicked outside the dialog; backdrop closed and returned focus. Screenshot: `filter-open.png`. The initial Suspense delay is documented by `filter-suspense-pending.png`.

No claim of QA PASS. The shared `Dialog` also serves other surfaces; QA should check modal boundary behavior as part of independent re-verification. The account menu now uses a centered modal dialog rather than an anchored nonmodal popover to guarantee backdrop and inert background without CSS changes.
