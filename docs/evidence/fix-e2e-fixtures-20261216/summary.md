# E2E fixture composition fix — evidence checkpoint (2026-12-16)

สถานะ: **ยังไม่ผ่าน QA acceptance** และไม่ประกาศ PASS

## สิ่งที่แก้

- เพิ่ม `e2e/browser-shims.ts` เป็น browser-only `Buffer` shim สำหรับ fixture bundle โดยไม่เพิ่ม dependency และรองรับ `from`, base64url, `alloc`, `allocUnsafe`, `byteLength`, `concat` และ byte read/write ที่ fixture graph ใช้
- ติดตั้ง shim ก่อน `page.goto()` ใน composition/work rollout fixtures ที่อยู่ใน scope เพื่อให้ `page.addScriptTag()` เห็น `globalThis.Buffer`
- เติม fixture exports ที่ build graph ปัจจุบันต้องใช้: `useLinkStatus`, `requestModuleAccessAction`, `requireDatabaseUrl`, admin action exports, `getEffectiveGrants`, และ `@opentelemetry/api` empty boundary
- ปรับ admin fixture ให้ route `/admin/users` ไปยัง real users page component ที่ปัจจุบันใช้จริง
- ไม่แก้ `src/**`, `package.json`, `package-lock.json`, ฐานข้อมูล หรือ staging database

## คำสั่งและผลจริง

| คำสั่ง | ผล |
|---|---|
| `npm run verify` | **exit 0** — 251 test files passed, 1 skipped; 7,669 passed, 5 skipped; CSS 561 files/0 violations; import closure OK |
| `UX_EXTERNAL_SERVER=1 npx playwright test e2e/admin-auth-unified-composition.spec.ts --project=authenticated --reporter=line` | **exit 1** — 68 tests discovered, 37 passed, 31 failed; elapsed ~27.6m. Buffer reference errors no longer dominate; remaining failures are fixture/route contract and assertions. |
| `UX_EXTERNAL_SERVER=1 npx playwright test <10 specs> --reporter=line` (initial sequential run) | **exit 1 per spec**. Initial failures showed missing current fixture exports/boundaries; first buildings/guarantees failures were `@opentelemetry/api`, car/duct were missing `useLinkStatus`/actions/`requireDatabaseUrl`, and work specs were missing `useLinkStatus`. |
| same 10-spec sequential rerun after boundary fixes | Started, but stopped during `car-booking-unified-composition` at 24/111 after repeated runtime view/overflow failures; therefore no green AC-2 result. |
| `git diff --name-only` | 11 tracked e2e specs changed. `e2e/browser-shims.ts` is new/untracked and must be included by the integrator before import-closure checks against committed tree. |

Raw long-run output was retained by the terminal process session and Playwright `test-results/` traces. The initial batch output identified the build errors above; the admin run output reported the 37/31 split.

## Integrity

- No `.only`, `test.skip`, or `test.fixme` was added.
- No assertion was intentionally removed or weakened.
- No `src/**` application file was changed.

## Remaining defects / next action

1. Admin composition still has 31 failures. The first two failures now reach `.admin-users` but timeout waiting for `.page-heading-actions`; the fixture is using the current `/admin/users` route while the existing assertions expect the older admin shell contract. QA/owner should decide whether to update fixture assertions to the current route contract or preserve a compatibility composition.
2. Car-booking rerun reaches runtime tests but fails at `e2e/car-booking-unified-composition.spec.ts:95` in `view()` while waiting for expected view heading/overflow contract; this is no longer a fixture build failure.
3. The remaining nine specs need complete independent reruns after the latest fixture boundary edits. Current partial run is not evidence of AC-2 pass.
4. `e2e/browser-shims.ts` is an untracked import target; add it to the change set before `npm run check:imports` is used as a committed-tree gate.
