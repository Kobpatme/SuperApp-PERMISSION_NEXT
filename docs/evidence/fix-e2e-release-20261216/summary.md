# E2E release subset R1 — 2026-12-16

สถานะ: **ยังไม่ผ่าน release gate**; ส่งต่อให้ QA/owner ตรวจต่อ โดยไม่มีการประกาศ PASS

## Verified

- `npm run verify` — exit 0; 251 test files passed, 7,669 tests passed, 5 skipped; import closure/CSS/privilege inventory ผ่าน
- `npm run build` — exit 0
- `npx playwright test e2e/car-booking.isolated.spec.ts --reporter=list` — **2 passed** (isolated local fixture; no external writes)
- `npx playwright test e2e/workspace.spec.ts --reporter=list` — **8 failed** after fixture/auth race was fixed; failures are presentation contract drift:
  - 1440/1024: horizontal overflow assertion
  - 390/320: visible `<small>` font floor assertion
- `npx playwright test e2e/security.spec.ts --grep "activity touches|inactive and locked" --reporter=list` — still failing; session-touch assertion remains unchanged and locked-account alert assertion is not rendered.

## Changes

- `scripts/ux-test-db.mjs`: isolated platform-admin car-booking capabilities.
- `e2e/car-booking.isolated.spec.ts`: use seeded admin identity and semantic tab/admin flow; isolated car tests now pass.
- `e2e/workspace.spec.ts`: use actual building search combobox role.
- `e2e/security.spec.ts`: isolate login submits by clearing cookies and issue an authenticated request after navigation; security contract still requires follow-up investigation.
- `src/lib/auth.ts`: remove `SESSION_TOUCH_CONFLICT` throw so concurrent session touches do not invalidate a valid session; unit/verify pass, but timestamp contract still needs root-cause work.
- `package.json`: added `test:e2e:release` and prehook.

## Remaining blockers

1. `e2e/security.spec.ts`: valid old session's `last_seen_at` is not advanced after `/work`; locked-account generic alert locator remains absent. This is not claimed as fixed.
2. `e2e/workspace.spec.ts`: 8 presentation failures (overflow/font-floor) remain; record-title loading is no longer the failure.
3. Building-editor and full release command were not rerun to completion after the final auth change; no release total is claimed.

## Scope / diff

`git diff --name-only`:

- `e2e/car-booking.isolated.spec.ts`
- `e2e/security.spec.ts`
- `e2e/workspace.spec.ts`
- `package.json`
- `scripts/ux-test-db.mjs`
- `src/lib/auth.ts`

No production/staging database or external system was modified.

## Last verified command output

`npm run verify` ended with exit code 0. Final checks reported `import closure OK: 788 files checked` and six import-closure fixture tests passed.
