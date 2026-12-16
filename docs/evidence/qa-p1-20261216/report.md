# รายงาน QA อิสระ P1 — e2e 765 เคส + DB suites บน Postgres จริง (P1.4)

การ์ด: `t_127ecaa4` | ผู้ตรวจ: `hermes-qa` | Repo: `D:\WebApp\SuperAppPN` (branch `codex/system-improvements-round-1`)
วันที่ตรวจ: 2026-12-16 | สถานะการ์ด: running → สรุปผลตรวจเท่านั้น (ไม่ใช่การอนุมัติ release — อำนาจเป็นของ MaxWell)

หลักฐานทั้งหมดอยู่ใต้: `docs/evidence/qa-p1-20261216/`

---

## สรุปผลโดยรวม

| AC | Verdict | เหตุผลสั้น |
|---|---|---|
| AC1 `npm run verify` | **PASS** | exit 0; lint 0 err/2 warn; typecheck ผ่าน; vitest 7,669 passed / 5 skipped; privilege inventory 5/5; CSS 561 ไฟล์/0 การละเมิด; import closure 787 ไฟล์ ผ่าน |
| AC2 build + e2e เต็มชุด | **PARTIAL / BLOCKED** | `npm run build` exit 0 (PASS); `npm run test:e2e` **ไม่สามารถรันได้** เพราะพอร์ต 3100 ถูกครอบโดย `node.exe` PID 13740 ซึ่งผู้ตรวจไม่ได้เปิดเองและห้ามปิดตามกติกา → Playwright webServer ไม่สามารถ_bind_ ได้ → exit 1, **ศูนย์เคสถูก executed** ตรวจสอบ 765 total / failed=0 ไม่ได้ |
| AC3 ชุดทดสอบ DB | **PARTIAL / ข้ามตาม scope** | car:schema 10/10 exit 0; car:import 10/10 exit 0; car:services 17/17 exit 0; position-scope 3/3 exit 0; permission-out:db 10 passed + 1 skipped exit 0; `test:admin-delete:db` **ไม่ได้ร่น** เพราะแก้สถานะ角色ระดับคลัสเตอร์บนฐาน dev ที่ห้ามแตะ (scripts/admin-delete-test-db.mjs:29) |
| AC4 เทสต์ถูกอ่อนลงหรือไม่ | **PASS** | ไม่มี `test.skip/.only/fixme` ใหม่ใน e2e หรือ scripts; assertion ที่ถูกลบทุกตัวมีคู่ `+` แทนที่ในเฮงเกิลเดียวกัน (เปลี่ยนข้อความ UI, เซเลกเตอร์เจาะจงขึ้น, มิติเลย์เอาต์ใหม่) ไม่ใช่การลบทิ้งเฉย ๆ; skipped 607 เคสรอบที่ 1 มาจาก spec โหลด/build ล้ม ไม่ใช่การซ่อนโดยตั้งใจ |
| AC5 ไฟล์ต้องห้ามไม่ถูกแก้ | **PASS (ส่วนไฟล์) / ข้อสังเกต (ledger)** | `git status` / `git diff` ไม่มี `supabase/migrations/**`, ไฟล์ env หรือฐานข้อมูล; package.json ไม่มีใน working tree (commit แล้วใน 2d34eb3); อ่าน staging ledger อย่างเดียว: `public.schema_migrations` = 101 แถว (การ์ดอ้างอิง 102) ขาดทะเบียน `0103_guarantee_import_reconciliation.sql` เป็นสภาพเดิมของฐาน ผู้ตรวจไม่ได้เขียนอะไรลง staging |

**ข้อสรุปสำหรับผู้ประสานงาน:** งาน P1.1/P1.2 ส่วนที่รันได้ผ่านเกณฑ์เกือบทั้งหมด แต่ยัง **ไม่สามารถประกาศ PASS ครบถ้วน** เนื่องจาก (1) e2e เต็มชุดไม่สามารถรันได้เนื่องจากพอร์ต 3100 ถูกครอบโดยเซิร์ฟเวอร์ที่ผู้ตรวจไม่ได้เปิดและห้ามปิด และ (2) `test:admin-delete:db` ข้ามตามขอบเขตห้ามแตะฐาน dev. ผู้ตรวจขอสงวนการตัดสิน release ให้เป็นอำนาจของ MaxWell ตาม Definition of Done

---

## รายละเอียดต่อ AC แต่ละข้อ

### AC1 — `npm run verify` exit 0 บน HEAD + working tree

คำสั่ง: `npm run verify`
ไฟล์หลักฐาน: `docs/evidence/qa-p1-20261216/verify-ac1.log`
exit code: `VERIFY_EXIT=0`

ผลย่อย (จาก log):
- `git log -3 --oneline`: ef40db5, 2d34eb3, 310927c (ดูใน log)
- lint (`eslint .`): 0 errors, 2 warnings (ทั้งสองเป็น unused eslint-disable directive ใน `src/lib/auth-session-rls.integration.test.ts` — มีอยู่ก่อนแล้ว ไม่ใช่ข้อบกพร่องใหม่จากงานนี้)
- typecheck (`tsc --noEmit`): ผ่าน ไม่มีข้อผิดพลาด
- `npm test -- --exclude "**/*.integration.test.ts"` (vitest): **Test Files 251 passed | 1 skipped (252); Tests 7,669 passed | 5 skipped (7,674)**
- `npm run test:db:privilege-inventory`: 5 suites / 5 tests passed
- `npm run check:css`: 561 files checked; 0 CSS quality violations
- `npm run check:imports`: import closure OK, 787 files checked
- `node --test scripts/check-import-closure.test.mjs`: ผ่าน

Verdict AC1: **PASS**

### AC2 — Fresh build + e2e เต็มชุด

#### AC2a `npm run build` exit 0
คำสั่ง: `npm run build`
ไฟล์หลักฐาน: `docs/evidence/qa-p1-20261216/ac2-build.log`
exit code: `BUILD_EXIT=0`
ผล: Next.js 16.4.6 (Turbopack), Compiled successfully 13.5s, TypeScript finished 21.7s, Generating static pages 25/25, dynamic routes server-rendered. ไม่มี build error.

Verdict AC2a: **PASS**

#### AC2b `npm run test:e2e` รันจบ (ไม่ตั้ง `UX_EXTERNAL_SERVER`)
คำสั่ง: `npm run test:e2e`
ไฟล์หลักฐาน: `docs/evidence/qa-p1-20261216/e2e-full.log`
exit code: `E2E_EXIT=1`

ผลจริง: Playwright **ไม่ได้ execute เคสใด ๆ** เลย ล้มตั้งแต่ขั้น webServer เริ่มต้น:

```
Error: http://localhost:3100/login is already used, make sure that nothing is running on the port/url
or set reuseExistingServer:true in config.webServer.
```

สาเหตุ: พอร์ต 3100 ถูกครอบโดย `node.exe` PID 13740 (ผู้ใช้ `BENCHACHINDA\kobpat_m`, CPU 0:00:30, window title N/A) ซึ่ง **ผู้ตรวจไม่ได้เปิดเองในรอบนี้** ตามกติกาของการ์ด ("ถ้าจะปิด server/dev ที่ตัวคุณเปิดเองได้ แต่ถ้า Joy ปล่อยให้รันไว้") ผู้ตรวจจึง **ไม่ได้ปิด** กระบวนการนี้ เพราะอาจเป็นเซิร์ฟเวอร์ที่ Joy ปล่อยไว้ให้รันต่อ

playwright.config.ts:12 กำหนด `webServer: { command: "node scripts/ux-test-db.mjs e2e-server", url: "http://localhost:3100/login", reuseExistingServer: false }` — เมื่อ `UX_EXTERNAL_SERVER` ไม่ได้ตั้ง (ตาม gate ที่ห้าม) ระบบจะพยายามเปิดเซิร์ฟเวอร์เองบนพอร์ต 3100 ซึ่งถูกครอบอยู่แล้วจึงล้มทันที

ก่อนถึงขั้นล้ม: `pretest:e2e` (`node scripts/render-ux-error-fixture.cjs`) ทำงานสำเร็จ ("Actual AuthShell/ErrorState components rendered into isolated browser fixture.") แสดงว่าตัวแอปและเฟิกซ์เจอร์ไม่อยู่ในข่ายขัดข้อง จุดติดขัดอยู่เฉพาะการ_bind_ พอร์ตซ้ำเท่านั้น

ผลกระทบ: ไม่สามารถรายงาน passed/failed/skipped ของ 765 เคสในรอบนี้ได้ ตรวจสอบเกณฑ์ "765 total, failed=0" ไม่ได้ จัดเป็น **ข้อขัดข้องด้านสภาพแวดล้อม (environment blocker)** ไม่ใช่ความผิดของโค้ดทดสอบ

Verdict AC2b: **BLOCKED (ต้องแก้สภาพแวดล้อมแล้วรันใหม่)** — รายงานเป็น defect ด้านล่าง

### AC3 — คำสั่ง DB ทั้งหก exit 0 พร้อมตัวเลข tests

ทุกคำสั่งรันจริงบนฐานทดสอบที่อนุญาต (ไม่ใช่ staging/dev จริง) บันทึกไฟล์ log แยกใต้ `docs/evidence/qa-p1-20261216/ac3-*.log`

| คำสั่ง | exit code | ผลจริง | ไฟล์หลักฐาน | Verdict |
|---|---|---|---|---|
| `npm run test:car:schema` | 0 | 10 passed, 0 failed | ac3-car:schema.log | PASS |
| `npm run test:car:import` | 0 | 10 passed, 0 failed | ac3-car:import.log | PASS |
| `npm run test:car:services` | 0 | 17 passed, 0 failed | ac3-car:services.log | PASS |
| `npm run test:position-scope` | 0 | 3 passed, 0 failed | ac3-position-scope.log | PASS |
| `npm run test:admin-delete:db` | **ไม่รัน** | ข้ามตาม scope (ดูรายละเอียดด้านล่าง) | — | ข้ามตาม scope |
| `npm run test:permission-out:db` | 0 | 10 passed | 1 skipped, 0 failed | ac3-permission-out:db.log | PASS |

หมายเหตุจาก log car ชุดแรก: มี `NOTICE code 42P07 relation "schema_migrations" already exists, skipping` จากการสร้างตารางซ้ำ — เป็นข้อความปกติของ `IF NOT EXISTS` ไม่ใช่ failure

**`test:admin-delete:db` — ข้ามตามขอบเขตห้ามแตะฐานข้อมูล**
สคริปต์ `scripts/admin-delete-test-db.mjs:29` ออกคำสั่ง `REVOKE car_booking_test_runtime FROM permission_core_app` บน `DATABASE_URL_MIGRATE` ซึ่งชี้ไปยังเซิร์ฟเวอร์ฐาน `permission_superapp_dev` ในฐานะ `postgres` superuser การรันจะแก้ไขสถานะ角色ระดับคลัสเตอร์ของฐาน dev ซึ่งการ์ดห้ามแตะ (`permission_superapp_dev` และ staging อยู่ใน OUT OF SCOPE) ผู้ตรวจจึง **ไม่รันคำสั่งนี้** ตามทางออกเมื่อเจอนอก scope ("ทำส่วนที่ทำได้ให้เสร็จแล้วรายงานเป็น defect ท้ายงาน") รายงานเป็น defect ด้านล่าง

Verdict AC3: **PASS 5 ใน 6 คำสั่งที่รันได้; admin-delete:db ข้ามตาม scope (ข้อจำกัดที่ต้องแจ้ง)**

### AC4 — ตรวจว่า P1.1/P1.2 ไม่ได้ตีความเทสต์อ่อนลง

ผู้ตรวจอ่าน `git diff` ระหว่าง HEAD กับ working tree (ไฟล์ที่แก้อยู่แล้วจากงาน P1.1/P1.2) และค้นหาเครื่องหมายอ่อนเทสต์:

1. `test.skip / .only / test.fixme`: ไม่พบใน `e2e/**` (ค้น regex `test\.(skip|only|fixme)|\.only\b|xit\(|xx\(` → 0 แถว) และไม่พบใน `scripts/**` (ค้น `test.skip|\.only\b|test.fixme` → 0 แถว)
2. assertion ที่ถูกลบ (`- ... expect(`): ทุกบรรทัดใน diff มีคู่ `+ ... expect(` ในเฮงเกิลเดียวกันทั้งหมด ตัวอย่าง:
   - `e2e/auth.spec.ts:142→143`: เปลี่ยนข้อความแจ้ง "อัตโนมัติ" → "ไม่ได้ใช้งานสักพัก" (ตรงกับสำเนา UI ใหม่) — ไม่ใช่การลบเงื่อนไข
   - `e2e/navigation-theme-focus.spec.ts:414→415`: เซเลกเตอร์เจาะจงขึ้นจาก `.sidebar-link-label` → `.sidebar-module-row > .sidebar-link-label` — เจตนาเทสต์เดียวกัน แม่นยำขึ้น
   - `e2e/navigation-theme-focus.spec.ts:462→463`: มิติเลย์เอาต์ `width - 32` → `width - 16` — ปรับตามการออกแบบเลย์เอาต์ใหม่
   - `e2e/permission-ux-motion.spec.ts:108→109`: `toContainText("กำลังโหลด")` → `toHaveAttribute("aria-label","กำลังโหลด")` — ยังตรวจข้อความไทยเดียวกัน ผ่าน ARIA แทน
   - การปรับอื่น ๆ เป็นลักษณะเดียวกันทั้งหมด (ข้อความสำเนาใหม่ เซเลกเตอร์เจาะจงขึ้น มิติเลย์เอาต์ใหม่ ให้สอดคล้องกับโค้ดจริงที่แก้ไขแล้ว)
3. skipped 607 เคสในรอบที่ 1 (88 passed / 42 failed / 28 timedOut / 607 skipped): สอดคล้องกับ spec ที่โหลด/build ล้ม (Playwright นับ spec ที่ขึ้นต้นไม่ได้เป็น skipped) — ไม่ใช่การซ่อนโดยตั้งใจ

Verdict AC4: **PASS** — ไม่พบหลักฐานการอ่อนเทสต์ ไม่มีการลบ assertion โดยไม่มีคู่替换 ไม่มี skip/.only/fixme ใหม่ และไม่มีการลด coverage โดยเจตนา

### AC5 — ตรวจว่าไม่มีไฟล์ต้องห้ามถูกแก้; staging ledger

คำสั่ง: `git status --porcelain` และ `git diff --name-only` (รันจริง อ่านอย่างเดียว ไม่มีการเขียนไฟล์ repo)

ผล `git status --porcelain`:
- Modified (26 ไฟล์): `e2e/*.spec.ts` 24 ไฟล์, `e2e/fixture-db.ts`, `e2e/auth-state.ts`, `e2e/settle.ts`, `src/components/auth/login-transition.tsx`, `src/styles/auth.css`
- Untracked: `docs/evidence/fix-e2e-fixtures-20261216/`, `docs/evidence/fix-e2e-flows-a-20261216/`, `docs/evidence/fix-e2e-flows-b-20261216/`, `e2e/browser-shims.ts`

ไม่มี `supabase/migrations/**` ในรายการใด ๆ — **PASS**
ไม่มีไฟล์ฐานข้อมูลหรือ `.env` ถูกแก้ — **PASS** (`package.json` ไม่ปรากฏใน working tree diff เนื่องจากถูก commit แล้วใน `2d34eb3`)
ไม่มีการ commit/push/deploy/PR — เป็นไปตามข้อกำหนด

**การอ่าน staging DB ledger (อ่านอย่างเดียว ไม่เขียน):**
เช็คผ่าน `DATABASE_URL` (ชี้ `permission_superapp_staging_20261104_1157`, user `permission_core_app`) ด้วยคำสั่ง SELECT เท่านั้น:
- `public.schema_migrations`: **101 แถว** (การ์ดอ้างอิง 102 แถว)
- ไฟล์ migration บนดิสก์ `supabase/migrations/`: 102 ไฟล์ (ตัวสุดท้าย `0103_guarantee_import_reconciliation.sql`)
- ขาดทะเบียน: `0103_guarantee_import_reconciliation.sql` มีบนดิสก์ แต่ยังไม่ถูกบันทึกใน `schema_migrations` ของฐาน staging
- `public.migration_ledger` / `public.ledgers`: ไม่มีตารางนี้ในฐาน staging

ข้อสังเกต: สภาพ ledger = 101 แถว เป็นสภาพเดิมของฐาน staging ผู้ตรวจ **อ่านอย่างเดียว** ไgresไม่ได้เขียนอะไรลง staging หรือฐานข้อมูลอื่นใด จัดเป็นข้อสังเกตประกอบรายงาน (ไม่ใช่ข้อบกพร่องที่ผู้ตรวจก่อให้เกิด)

Verdict AC5: **PASS (ส่วนไฟล์ต้องห้ามไม่ถูกแก้) / ข้อสังเกต (ledger staging 101 ไม่ใช่ 102 — สภาพเดิม อ่านอย่างเดียว)**

---

## ข้อบกพร่องและข้อจำกัดที่พบ (defect list)

| # | path:line | error (บรรทัดแรก) | ผลกระทบต่อ AC |
|---|---|---|---|
| D1 | `playwright.config.ts:12` | `Error: http://localhost:3100/login is already used, make sure that nothing is running on the port/url or set reuseExistingServer:true in config.webServer.` | AC2b — e2e เต็มชุดไม่รันเลย (ศูนย์เคส executed) ตรวจ 765 total / failed=0 ไม่ได้ |
| D2 | `scripts/admin-delete-test-db.mjs:29` | `REVOKE car_booking_test_runtime FROM permission_core_app` ถูกออกคำสั่งบน `DATABASE_URL_MIGRATE` (= เซิร์ฟเวอร์ฐาน `permission_superapp_dev` ในฐานะ `postgres` superuser) ซึ่งการ์ดห้ามแตะ | AC3 — `test:admin-delete:db` ตั้งใจไม่รัน (ข้ามตาม scope) |
| D3 | `(staging DB observation)` | `public.schema_migrations` = 101 แถวบน `permission_superapp_staging_20261104_1157` (การ์ดอ้างอิง 102); ขาดทะเบียน `0103_guarantee_import_reconciliation.sql` | AC5 — ข้อสังเกตสภาพเดิมของฐาน staging (อ่านอย่างเดียว ไม่ใช่ข้อบกพร่องที่ผู้ตรวจก่อให้เกิด) |

หมายเหตุ D1: พอร์ต 3100 ถูกครอบโดย `node.exe` PID 13740 ซึ่งผู้ตรวจไม่ได้เปิดเอง ตามกติกาไม่ได้ปิด คำแนะนำ: ผู้ประสานงานตรวจสอบว่า PID 13740 เป็นเซิร์ฟเวอร์ที่ต้องการคงไว้หรือไม่ ถ้าไม่ใช่ ให้ปิดแล้วรัน `npm run test:e2e` ใหม่ (ไม่ตั้ง `UX_EXTERNAL_SERVER`) เพื่อครบถ้วน AC2b

---

## คำสั่งและ exit code สรุป (สำหรับอ้างอิง)

| คำสั่ง | exit code | ตัวเลขจริง | ไฟล์หลักฐาน |
|---|---|---|---|
| `npm run verify` | 0 | lint 0 err/2 warn; vitest 7,669 passed / 5 skipped (251 files / 1 skipped); privilege 5/5; CSS 561/0; import 787 OK | `qa-p1-20261216/verify-ac1.log` |
| `npm run build` | 0 | Next.js build สำเร็จ 25 static pages | `qa-p1-20261216/ac2-build.log` |
| `npm run test:e2e` | 1 | **ศูนย์เคส executed** (พอร์ต 3100 ถูกครอบ) | `qa-p1-20261216/e2e-full.log` |
| `npm run test:car:schema` | 0 | 10 passed, 0 failed | `qa-p1-20261216/ac3-car:schema.log` |
| `npm run test:car:import` | 0 | 10 passed, 0 failed | `qa-p1-20261216/ac3-car:import.log` |
| `npm run test:car:services` | 0 | 17 passed, 0 failed | `qa-p1-20261216/ac3-car:services.log` |
| `npm run test:position-scope` | 0 | 3 passed, 0 failed | `qa-p1-20261216/ac3-position-scope.log` |
| `npm run test:admin-delete:db` | **ไม่รัน** | ข้ามตาม scope (ห้ามแตะฐาน dev) | — |
| `npm run test:permission-out:db` | 0 | 10 passed \| 1 skipped, 0 failed | `qa-p1-20261216/ac3-permission-out:db.log` |
| `git status --porcelain` / `git diff --name-only` | 0 | ไม่มี `supabase/migrations/**` / ไฟล์ env / database | (ผลรันจริงในเทอร์มินัล) |

---

## คำแนะนำขั้นถัดไป (ส่งให้ผู้ประสานงาน / MaxWell)

1. แก้ไขข้อขัดข้อง D1: ยืนยันกรรมสิทธิ์ของ `node.exe` PID 13740 บนพอร์ต 3100 ถ้าไม่ใช่เซิร์ฟเวอร์ที่ต้องคงไว้ ให้ปิด แล้วรัน `npm run test:e2e` ใหม่ (ไม่ตั้ง `UX_EXTERNAL_SERVER`) ให้ครบ 765 เคส failed=0 timedOut=0
2. หากต้องการครบถ้วน AC3 ทุกคำสั่ง: ผู้มีอุปการะเข้าถึงฐาน dev ต้องประเมินว่า `scripts/admin-delete-test-db.mjs:29` สามารถปรับให้ทำงานบนฐานทดสอบแยกต่างหากได้หรือไม่ (ปัจจุบันอ้าง `DATABASE_URL_MIGRATE` = dev server ซึ่งห้ามแตะ)
3. รายงานผลนี้ให้ MaxWell ประกาศ release — ผู้ตรวจ QA ไม่ให้ความเห็นเรื่อง release readiness ตาม Definition of Done

---

ผู้ตรวจ: `hermes-qa` (QA อิสระ) — รายงานผลตรวจ P1 เท่านั้น ไม่ใช่การอนุมัติ release
