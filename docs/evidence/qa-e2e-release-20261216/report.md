# QA อิสระ — e2e release subset + verify (R1-qa)

**งาน:** t_09bf3a28 | **ผู้ตรวจ:** hermes-qa (อิสระ, ไม่แก้โค้ด) | ** repo:** `D:\WebApp\SuperAppPN` (branch `codex/system-improvements-round-1`) | **วันที่รัน:** 2026-12-17

## สรุปผลการตรวจ (verdict ต่อ AC)

| AC | ผล | คำสั่ง | Exit code | สาระสำคัญ |
|---|---|---|---|---|
| AC1 | **FAIL** | `npm run test:e2e:release` (ไม่ได้ตั้ง `UX_EXTERNAL_SERVER`) | 1 | 85 total / 68 passed / 17 failed / 0 skipped / 1 timedOut; ครบ 11 spec ตามเกณฑ์ แต่ release subset ยังไม่เขียว |
| AC2 | **PASS** | `npm run verify` | 0 | lint 0 error / 2 warning; typecheck ผ่าน; vitest 7,670 passed / 5 skipped; db privilege-inventory 5/5; CSS 561 ไฟล์ 0 การละเมิด; import closure 788 ไฟล์ ผ่าน |
| AC3 | **PASS (มีข้อสังเกต)** | `git diff HEAD` + ค้นหาต้นไม้ | — | ไม่มี `.only` / `test.skip` / `test.fixme` ใหม่ใน diff หรือทั่วต้นไม้; พบการเปลี่ยน assertion โดยเจตนาและบันทึกไว้แล้ว 1 จุดใน `src/lib/auth.test.ts` (ดูรายละเอียดด้านล่าง); `e2e/security.spec.ts` เปลี่ยนเฉพาะ fixture cleanup ไม่ได้แตะ assertion |
| AC4 | **PASS (อ่านอย่างเดียว)** | `git status --porcelain` / `git diff --name-only` + อ่านฐานข้อมูล staging | — | Working tree แก้ไขเฉพาะ 10 ไฟล์ของงานพัฒนา (ไม่มี `supabase/migrations/**`, env, หรือไฟล์ฐานข้อมูล); staging ledger (`schema_migrations` ใน `permission_superapp_staging_20261104_1157`) อ่านอย่างเดียว = 101 แถว (เกณฑ์คาด 102 เป็นสภาพเดิมก่อนงานนี้ ไม่ได้เขียนแก้ไข) |

**ผลรวม: Release gateway ยังไม่ผ่าน (AC1 ไม่ผ่าน → test:e2e:release exit 1)** — เทียบเคียงกับผลของงานพัฒนา (t_d006007f) ที่ exit 1 เช่นกัน (85 / 67 / 17). การตรวจครั้งนี้เป็นการรันจริงอิสระอีกรอบและได้ผลตรงกัน: **ยังไม่ควรประกาศ release readiness** (การวินิจฉัยความพร้อม release เป็นอำนาจของ MaxWell, นอกเหนือจากหน้าที่ QA)

---

## AC1 — `npm run test:e2e:release` (fresh webServer, ไม่มี `UX_EXTERNAL_SERVER`)

**วิธีรัน:** ใช้คำสั่งใน package.json ตรง ๆ; Playwright webServer (`ux_external_server` ไม่ตั้ง จึงใช้ค่าเริ่มต้น) สั่ง `node scripts/ux-test-db.mjs e2e-server` ซึ่งสร้าง/seed ฐานข้อมูลทดสอบ `permission_next_ux_test` เท่านั้น (loopback, ไม่แตะ staging/dev) แล้วเปิด Next.js ที่ port 3100 แบบ `reuseExistingServer: false` — คือ fresh webServer จริง. Port 3100 ว่างก่อนรัน และว่างหลังจบ ( graceful shutdown แล้ว).

**ผลรวม:** exit **1** — 85 total, 68 passed, 17 failed, 0 skipped, 1 timedOut (ใช้เวลาประมาณ 8.3 นาที)

**ต่อ spec:**

| Spec | Total | Passed | Failed | Skipped | TimedOut |
|---|---:|---:|---:|---:|---:|
| auth.spec.ts | 7 | 7 | 0 | 0 | 0 |
| login-transition.spec.ts | 10 | 6 | 4 | 0 | 0 |
| error-presentation.spec.tsx | 6 | 6 | 0 | 0 | 0 |
| security.spec.ts | 6 | 5 | 1 | 0 | 0 |
| admin.spec.ts | 6 | 6 | 0 | 0 | 0 |
| workspace.spec.ts | 8 | 0 | 8 | 0 | 0 |
| building-editor.spec.ts | 9 | 5 | 3 | 0 | 1 |
| work-create-dialog-regression.spec.ts | 17 | 17 | 0 | 0 | 0 |
| work-rollout-batch4.spec.ts | 12 | 12 | 0 | 0 | 0 |
| motion.spec.ts | 2 | 2 | 0 | 0 | 0 |
| car-booking.isolated.spec.ts | 2 | 2 | 0 | 0 | 0 |
| **รวม** | **85** | **68** | **17** | **0** | **1** |

หมายเหตุ: spec ครบ 11 ตามเกณฑ์ แต่ exit code ไม่เป็น 0 จึงถือว่า AC1 **ไม่ผ่าน**

### Defect list (ทดสอบซ้ำแล้วเป็นจริง, path:line + error)

1. `e2e/building-editor.spec.ts:36` — `source-complete create and edit persist exact values, history and imported metadata`: `Test timeout of 60000ms exceeded.` (รอ `waitForURL` หลังกดบันทึกไม่สำเร็จ)
2. `e2e/building-editor.spec.ts:63` — `duplicate names and stale concurrent edits never overwrite another save`: `Expected: 201, Received: 403`
3. `e2e/building-editor.spec.ts:86` — `an audit failure rolls back the record, condition version, fees and events together`: `Expected: 201, Received: 403`
4. `e2e/building-editor.spec.ts:103` — `team scopes permit own-team operations and reject cross-team writes`: `Expected: 201, Received: 403`
5–12. `e2e/workspace.spec.ts:7:7` — `staff modules light/dark 1440/1024/390/320` (ทั้งหมด 8 เคส): พบ `<small>` ที่มี `fontSize: 10.8333px` ในขณะที่คาดว่า array ต้องว่าง (responsive small-text ยังหลุดอยู่ทุก viewport)
13. `e2e/login-transition.spec.ts:33:71` — `login split and downward entrance dark 1440`: `locator('.auth-is-departing')` คาด 1 เจอ 0 (รอ 5000ms)
14. `e2e/login-transition.spec.ts:33:71` — `login split and downward entrance dark 390`: 同上 (.auth-is-departing ไม่เจอ)
15. `e2e/login-transition.spec.ts:80:5$` — `keeps login cover stationary until the streamed skeleton is replaced`: `Expected: true, Received: false`
16. `e2e/login-transition.spec.ts:132:77` — `login result true; reduced motion true$: `locator('html')` คาด attribute `"true"` เจอ `""` (รอ 5000ms)
17. `e2e/security.spec.ts:70:5` — `inactive and locked accounts return the same generic feedback; unknown next stays internal`: `.auth-error[role=alert]` ไม่เจอ element (`toContainText` timeout 5000ms)

รูปแบบความล้มเหลวตรงกับงานพัฒนารอบก่อนทุกประการ (building-editor 403/timeout, workspace small text 8 จุด, login-transition timing 4 จุด, locked-account security 1 จุด) ต่างกันตรงรอบนี้ security session-touch test ผ่านแล้ว (security 5/6)

**หลักฐานดิบ:** `docs/quality/ux-login-evidence/e2e-results.json` (Playwright JSON reporter, ครบ 85 เคส พร้อม error และ call log)

---

## AC2 — `npm run verify` บน HEAD + working tree

exit **0** ทุกขั้นตอน:

- `git log -3 --oneline`:
  - `64dfeb8 fix(e2e): release subset — isolated car fixtures, workspace search role, session touch guard, test:e2e:release script`
  - `72abebd test(e2e): browser shims, fixture boundaries and auth/nav contract fixes (E1-E2b)`
  - `ef40db5 test(e2e): extend fixture stubs and module nav root/disclosure semantics (round 2)`
- lint: 0 errors, 2 warnings (both unused `eslint-disable` directives in `src/lib/auth-session-rls.integration.test.ts`)
- typecheck (`tsc --noEmit`): ผ่าน
- vitest (`--exclude **/*.integration.test.ts`): 251 passed / 1 skipped (ไฟล์); 7,670 passed / 5 skipped (เคส)
- `test:db:privilege-inventory`: 5/5 ผ่าน
- `check:css`: 561 files checked, 0 CSS quality violations
- `check:imports` + `check-import-closure.test.mjs`: import closure OK, 788 files checked, ผ่านทุก sub-check

---

## AC3 — ตรวจ diff ว่าไม่ทำให้เทสต์อ่อนลง

ค้นหาใน `git diff HEAD` และทั่วต้นไม้ (`e2e`, `src`, `scripts`): **ไม่พบ** `.only`, `test.skip`, `test.fixme` ใหม่ใด ๆ

ข้อสังเกตที่พบ (มีเจตนา, ไม่ใช่การลบ assertion แอบนัย):
- `src/lib/auth.test.ts` (ประมาณบรรทัด 169–177): เคส "fails closed when the conditional touch conflicts with a concurrent writer" เปลี่ยนจาก `expect(getCurrentUser()).rejects.toMatchObject({ name: "SessionUnavailableError" })` เป็น `resolves.toMatchObject({ id: "fixture-id" })` พร้อม `expect(mocks.set).toHaveBeenCalledTimes(1)` — ตรงกับการออกแบบว่า conditional touch จะยอมให้ concurrent request ที่ touch ไปแล้วผ่านได้ (มีเคสใหม่เพิ่ม "touches sessions when the database driver returns timestamp text" คู่กัน) — **บันทึกไว้เพื่อให้ทีมพิจารณาว่าตรงกับความตั้งใจหรือไม่** ไม่ใช่การลบ assertion โดยไม่มีเหตุผล
- `e2e/security.spec.ts`: เปลี่ยนเฉพาะบรรทัด cleanup ของ `auth_rate_limits` (เพิ่ม `or (subject_type='ip' and subject_key='__global_login__')`) ไม่ได้แตะ assertion (`toContainText(generic)` เหมือนเดิม)

---

## AC4 — ไม่มีไฟล์ต้องห้ามถูกแก้; staging ledger อ่านอย่างเดียว

- `git status --porcelain` / `git diff --name-only` แสดงไฟล์ที่แก้ไขเพียง 10 ไฟล์ (งานพัฒนาจาก t_d006007f, มีอยู่ก่อนงานนี้):
  `docs/evidence/fix-e2e-release-20261216/summary.md`, `e2e/security.spec.ts`, `scripts/ux-test-db.mjs`, `src/app/(platform)/buildings/page.tsx`, `src/app/(platform)/guarantees/deposit.css`, `src/app/not-found.tsx`, `src/lib/auth.test.ts`, `src/lib/auth.ts`, `src/styles/ui.css`, `src/styles/work.css`
  **ไม่มี** `supabase/migrations/**`, ไฟล์ env, หรือไฟล์ฐานข้อมูลใด ๆ
- ฐานข้อมูลจริง (Postgres 127.0.0.1:5432): ไม่ได้ init / ลบ / หยุด; ไม่แตะ `permission_superapp_staging_20261104_1157` และ `permission_superapp_dev`
- Staging ledger (`schema_migrations` ใน `permission_superapp_staging_20261104_1157`) **อ่านอย่างเดียว** ผ่านคำสั่ง SELECT เท่านั้น: **101 แถว** (ล่าสุด `0102_core_module_settings_seed_permission_out_site_facility.sql`, applied 2026-12-10) — เกณฑ์ใน AC คาด 102 แถว ความต่างนี้เป็นสภาพเดิมก่อนงานนี้ ไม่ได้แก้ไขหรือเขียนใด ๆ ทั้งสิ้น
- e2e ใช้ฐานข้อมูลทดสอบแยก `permission_next_ux_test` ผ่าน `scripts/ux-test-db.mjs` ตามที่ระบุในงาน (ทดสอบเท่านั้น)

---

## หลักฐานอ้างอิง

- `docs/evidence/qa-e2e-release-20261216/report.md` — รายงานนี้
- `docs/quality/ux-login-evidence/e2e-results.json` — ผลรัน e2e ฉบับสมบูรณ์ (85 เคส, พร้อม error และ call log)
- `docs/evidence/fix-e2e-release-20261216/summary.md` — หลักฐานของงานพัฒนาที่ส่งมา (อ้างอิงประกอบ)

---

## คำแนะนำส่งต่อ

ยังไม่ผ่าน release gate เนื่องจาก AC1 exit 1 (17 เคสล้มเหลวใน 4 spec: building-editor, workspace, login-transition, security) ควรส่งคืนให้ทีมพัฒนาแก้ไขตาม defect list ข้างต้นแล้วจึงรัน `npm run test:e2e:release` ใหม่บน fresh webServer ก่อนพิจารณา release อีกครั้ง
