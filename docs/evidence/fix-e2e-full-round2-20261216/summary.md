# E2E full-suite round 2 — implementation checkpoint (2026-12-16)

สถานะนี้เป็น **implementation checkpoint**; ยังไม่ใช่ QA acceptance และยังไม่ประกาศ PASS

## Baseline รอบก่อน

จาก `docs/evidence/fix-e2e-full-20261216/e2e-summary.json`: 765 tests / 27 specs — 88 passed, 42 failed, 28 timedOut, 607 skipped (passed + skipped = 695)

## การแก้ไขรอบนี้

- ขยาย esbuild fixture stubs ใน composition/work rollout specs ให้รองรับ built-in/server-only imports ที่โค้ดปัจจุบันดึงเข้ากราฟ (`server-only`, `node:*`, `fs`, `net`, `tls`, `crypto`, `stream`, `os`, `perf_hooks`) โดย resolve ไปยัง empty fixture module เท่านั้น
- ขยาย admin fixture exports ให้ตรงกับ action/schema/access exports ที่เพิ่มในโค้ดจริง ได้แก่ access request, position lifecycle, quotation, PO, audit/material-change tables และ access/auth lifecycle helpers
- ปรับ `ModuleNav` ให้ module ที่มี child destinations มี root link พร้อม disclosure control (`data-module-id`, `aria-expanded`, `aria-controls`) รักษา active section semantics และ one-click root navigation
- ไม่แก้ migration, package dependencies, production/staging database หรือข้อมูลจริง

## Verification commands

| Command | Exit | Result |
|---|---:|---|
| `npm run build` | 0 | Next.js 16.4.6 build, TypeScript, 25 static pages generated |
| `npm run verify` | 0 | lint/typecheck/unit/privilege/CSS/import closure passed; full output: `verify.log` |
| `UX_EXTERNAL_SERVER=1 npx playwright test e2e/navigation-theme-focus.spec.ts --project=authenticated --grep "opens only the current route section by default|disclosure opens a module without navigation|selects one detail destination"` | 0 | 6 passed; verifies route-section disclosure and active module semantics |
| `npx playwright test e2e/admin-auth-unified-composition.spec.ts --project=authenticated` | 124 (timeout) | Fixture build progressed past missing-module errors but remaining fixture/runtime failures require follow-up; raw output was from the command run |
| `npm run test:e2e` | 1 | Full run completed in ~35m: **107 passed, 104 failed, 14 timedOut, 540 skipped** (765 total; passed + skipped = 647). This is not an acceptance pass. Raw output: `full-e2e-command.log`; JSON report: `docs/quality/ux-login-evidence/e2e-results.json` |

## Changed files

- `e2e/admin-auth-unified-composition.spec.ts`
- `e2e/buildings-unified-composition.spec.ts`
- `e2e/car-booking-unified-composition.spec.ts`
- `e2e/duct-rental-unified-composition.spec.ts`
- `e2e/guarantees-unified-composition.spec.ts`
- `e2e/operational-command.spec.ts`
- `e2e/work-mine-prototype.spec.ts`
- `e2e/work-rollout-batch1.spec.ts`
- `e2e/work-rollout-batch2.spec.ts`
- `e2e/work-rollout-batch3.spec.ts`
- `e2e/work-unified-composition.spec.ts`
- `src/components/module-nav.tsx`
- `docs/evidence/fix-e2e-full-round2-20261216/summary.md`
- `docs/evidence/fix-e2e-full-round2-20261216/verify.log`
- `docs/evidence/fix-e2e-full-round2-20261216/full-e2e-command.log`

## Integrity notes

- No `.only`, `test.skip`, or `test.fixme` was added.
- No assertion was removed or weakened.
- The completed full run proves the current implementation is **not green**: 104 failed and 14 timedOut remain. Counts are parsed from the Playwright JSON report and must be independently reviewed by QA.
- The dominant remaining defects are: admin fixture runtime/render failures, several composition fixture builds still missing current exports, workspace/building-editor setup failures, navigation shell contract mismatches, auth/security copy assertions, and work rollout/create fixture assertions.
