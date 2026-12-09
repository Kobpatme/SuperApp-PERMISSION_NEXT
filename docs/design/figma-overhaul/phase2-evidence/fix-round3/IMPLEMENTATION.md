# FG-2a-FIX-R3 — implementation evidence (not UX sign-off)

Date: 2026-12-08 (UTC+07)
Worktree: `D:/WebApp/SuperApp PERMISSION_NEXT/.worktrees/t_28b631ac`

## Scope and findings

- G3 root cause: the live form renders two `.ui-form-grid` elements; it does not render `.work-create-col-2` or `.work-create-details-grid`. The previous container selectors therefore did not control the real grids. `work.css` now sets the actual form grids to two columns by default and adds a trailing `@container (max-width:901px)` rule for one column. The existing form width cap and `container-type:inline-size` remain unchanged.
- G1: no new mobile-card CSS change was made in this round. The supplied prior observations are 389.91px at 375px and 424.69px at 320px; the requested post-change measurement was not obtained, so this defect is **not verified fixed**.

## Verification performed

- `npm run verify` — exit 0. 246 test files passed; 7,628 tests passed and 1 skipped. CSS quality: 553 files, zero violations; import closure: 783 files checked. Last 20 lines of the actual run ended with the import-closure fixture tests: 6 passed, 0 failed.
- `git diff --check` — exit 0. `git diff --name-only` exposed a pre-existing out-of-scope change in `src/styles/shell.css`; it was not modified here.
- `npm run build` — exit 0. Worktree server at `http://127.0.0.1:3419` reports database reachable and branch `wt/t_28b631ac`. `cat .next/BUILD_ID` returned `iv8Y6UB3sXU4CACV_2qmm0ba707a27dd3285f3835c4fa79262c815809dde96f90b8565582831919a53778` (the build ID has no trailing newline, so the first hash line of the subsequent sha256 command was concatenated in terminal output).
- `sha256sum .next/static/chunks/*.css | head -25` ran. The actual-grid rule appears in the global `work.css` bundle; its exact built CSS chunk/hash has not yet been isolated from the 25-line listing.
- Exact real-browser metrics at outer widths 960/901/900/899/640 and mobile-card heights 375/320: **not obtained**. Health endpoint is up, but authenticated browser measurement was not run; no login was attempted. Therefore neither G3 computed geometry nor G1 post-change card height is verified. The current CSS edits alone do not establish acceptance.
- A requested listening port on this worktree was started at 3419. The API health response reported `database:true`, `build.branch:"wt/t_28b631ac"`, builtAt `2026-12-08T09:58:47.670Z`; `productionReady:false` for existing readiness reasons. UX should independently validate served asset provenance before review.

## Scope note

The shared worktree already contains unrelated edits in `src/styles/shell.css`, `src/components/work-create-form.tsx`, `src/features/work/screens/work-list.module.css`, and untracked documentation outside this new `fix-round3` report folder. These predate or are outside this task's permitted files; no attempt was made to revert or amend them. No commit, push, deploy, or database mutation was performed.

**Not QA PASS / not owner sign-off.** Exact live measurements remain required before declaring acceptance. The smaller option skipped was any redesign of card content; only the specific requested G1–G3 work was considered.
