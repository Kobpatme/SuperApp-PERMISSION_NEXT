# GL-DEV-CONTRAST — implementation handoff (A11Y-03/04)

**Disposition:** Corrected one genuine dark-mode contrast defect; return to Joy/QA for independent re-verification. This is **not** a QA PASS. The full 19-page dark matrix is incomplete because detail routes return a Next development 500 on direct navigation, and authenticated `/login` redirects to `/`.

## Scope and root cause

- Modified `src/styles/shell.css` only in production code: `.sidebar-link` now has `background:var(--color-nav-surface)`. A `<button>` sharing `.sidebar-link.sidebar-section-heading` previously used the user-agent `ButtonFace` (`rgb(107,107,107)` in dark mode). The CSS rule set text color but not button background. Anchors inherited transparent but composited against the sidebar surface. The explicit nav surface corrects both without changing layout, active/hover state, or the theme tokens.
- The QA baseline JSON records *element-local* `backgroundColor`, not composited background. Interpreting transparent as black led to false failures for `#475569` sidebar links/header buttons. The skip-link JSON instead records its **parent** light background (`color(srgb .938431 .961569 .990588)`) although the focused skip link itself has opaque `rgb(15,23,42)`. The active link has its own opaque brand-soft background. Do not change readable colors merely to match a faulty transparent-to-black calculation.
- Evidence script `scan.js` reads computed colors of visible, direct-text elements; composites transparent/alpha backgrounds through the ancestor chain to white fallback; uses WCAG sRGB luminance and normal 4.5 / large 3 thresholds. Its limit: visible viewport and direct text only; background images, pseudo-elements, gradient overlays, occlusion, input placeholders, and dialogs not opened are not evaluated. QA should independently check these rather than treat this as exhaustive accessibility certification.

## Measured pairs, 1440×900, real computed background chain

| Element (each actual displayed label) | Light before → after | Dark before → after | Actual foreground/background after |
|---|---:|---:|---|
| Sidebar section button: ข้อมูลอาคาร | 6.649 → 7.578 | **3.589 → 12.024** | Light `#475569/#fff`; Dark `#cbd5e1/#0f172a` |
| Sidebar section button: เงินประกัน | 6.649 → 7.578 | **3.589 → 12.024** | same token pair |
| Sidebar section button: ระบบจองรถ | 6.649 → 7.578 | **3.589 → 12.024** | same token pair |
| Sidebar section button: เช่าท่อและพาดสาย | 6.649 → 7.578 | **3.589 → 12.024** | same token pair |
| Sidebar section button: ใบสั่งซื้อ | 6.649 → 7.578 | **3.589 → 12.024** | same token pair |
| Sidebar section button: วิเคราะห์เส้นทาง PEA / UFM | 6.649 → 7.578 | **3.589 → 12.024** | same token pair |
| Sidebar section button: ข้อมูลสถานที่ | 6.649 → 7.578 | **3.589 → 12.024** | same token pair |
| Sidebar section button: งานและ KPI | 6.649 → 7.578 | **3.589 → 12.024** | same token pair |
| Sidebar active link ภาพรวม (unchanged) | 5.965 → 5.965 | 4.580 → 4.580 | Light `#244fb8/#dbeafe`; Dark `#60a5fa/#173a5e` |
| Header avatar name Admin UIH (unchanged) | 17.853 → 17.853 | 13.982 → 13.982 | rendered button/surface chain |
| Focused skip link (unchanged) | 17.063 → 17.063 | 17.063 → 17.063 | `#f8fafc/#0f172a` in Light; reverse in Dark |

The button background chain before and after is in `dashboard-dark-before.json` and `dashboard-dark-after.json`, and the focused link and header samples are in `dashboard-{light,dark}-focused.json`. `dashboard-light-before.json` and `dashboard-light-after.json` show 0 failures at the initial viewport. The eight dark button failures became 0 at the same viewport after the fix. No arbitrary black-on-black or global token rewrite.

## Dark route coverage

`dark-routes.json` records requested URL, actual URL, theme, number of visible direct-text elements measured, and failures or navigation error per attempt. **16 distinct exact paths** rendered Dark and were scanned: `/`, `/buildings`, `/buildings/new`, `/guarantees`, `/guarantees/new`, `/po-tracking`, `/po-tracking/stock`, `/po-tracking/new`, `/work`, `/work/mine`, `/car-booking`, `/duct-rental`, `/admin`, `/admin/users`, `/change-password`, `/not-a-route`. Across these 16, **861 measured visible text elements, 0 failures** after the sidebar correction. The first navigation batch timed out in the browser daemon and was retried; do not count its error rows as passes.

**Not verified as rendered app pages:** `/buildings/1`, `/guarantees/1`, `/po-tracking/1` were synthetic IDs; a real PO detail link (`/po-tracking/1022dd9e-6424-4ce2-aae7-bd7edefb121f`) also returned the Next development 500 document on direct navigation, `theme` missing and 0 measured elements. `/login` redirected to authenticated `/` and thus is not a login-page dark measurement. These need Joy/QA client-side-navigation or isolated login-page coverage; do not count 0 samples as 0 failures. The 404 route is included among the 16 but does not substitute for a detail page.

## Captures

- `sidebar-dark.png`, `sidebar-light.png` — changed sidebar button surface in each theme.
- `skip-link-light.png`, `skip-link-dark.png` — focused skip link against its **own** computed background.

## Commands and result (repo root; no env sourced)

| Command | Exit |
|---|---:|
| `npx tsc --noEmit` | 0 |
| `npm run check:css` | 0 (559 files, 0 violations) |
| `npx vitest run --exclude "**/*.integration.test.ts" --maxWorkers=2` | 0 (249 files passed, 1 skipped; 7649 tests passed, 5 skipped) |
| `npm run verify` (timeout requested 900s) | 0 (same test counts; import closure 789 files) |
| `git diff --check` | 0 |

Last 20 lines of real `npm run verify` process output (process `proc_0fcfbd74231e`):
```text
> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 789 files checked
✔ healthy committed imports exit zero (2162.282ms)
✔ an imported file left untracked is reported with importer and target (1955.7074ms)
✔ an imported file deleted before the check is reported (1933.3183ms)
✔ alias and relative specifiers resolve while bare packages are ignored (1887.113ms)
✔ generated JSON and Next dev type imports are ignored (2190.6956ms)
✔ --json emits the same violations as the text report (2344.3075ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 12633.8846
VERIFY_EXIT=0
logout
```

`git diff --name-only` after work: `docs/operations/release-checklist.md`, `src/app/(platform)/buildings/buildings-workspace.render.test.tsx`, `src/app/(platform)/buildings/buildings-workspace.tsx`, `src/components/account-control.tsx`, `src/components/ui/dialog.tsx`, `src/presentation-width.regression.test.tsx`, `src/styles/shell.css`. **Only `src/styles/shell.css` was added by this task**; all other tracked paths and pre-existing untracked files were present in the baseline `git status --porcelain` and left untouched. New evidence lives under `docs/evidence/gl-contrast/` (untracked, so absent from `git diff --name-only`). No commit/push/revert/stash/clean/install/server restart or DB write.

**QA action:** rerun an independent contrast sweep with ancestor compositing and verify sidebar section buttons in Dark; investigate detail-route 500/direct-navigation environment and scan the missing pages using real client navigation. Separately include opened overlays and input placeholders in the final matrix. This handoff does not assert release readiness.
