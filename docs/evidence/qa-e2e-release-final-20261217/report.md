# QA อิสระ — e2e release subset 85/85 + verify (final)

**การ์ด:** t_3fec7c8b · **ผู้ตรวจ:** hermes-qa (อิสระ, ไม่แก้ไขโค้ด) · **วันที่:** 17 ธ.ค. 2569
**Repo:** `D:\WebApp\SuperAppPN` (junction → `D:\WebApp\SuperApp PERMISSION_NEXT`)
**Branch:** `codex/system-improvements-round-1` · **Commit HEAD:** `ddbe472 fix(e2e): close the 85-test release subset — building-editor, login-transition, locked-account alert`
**Working tree:** สะอาด (`git status --porcelain` ว่าง, `git diff --name-only` ว่าง)
**Postgres:** 127.0.0.1:5432 (เดิมที่มีอยู่แล้ว, ไม่ได้ init/ลบ/หยุด); e2e ใช้ DB `permission_next_ux_test` ผ่าน `scripts/ux-test-db.mjs e2e-server`
**UX_EXTERNAL_SERVER:** ไม่ได้ตั้ง (ชุดทดสอบใช้ fresh webServer ในตัว)
**Port 3100:** ว่างก่อนเริ่มรัน (ยืนยันด้วย `netstat` ก่อน build)

---

## สรุป verdict ต่อ AC

| AC | ข้อกำหนด | ผลจริง | Verdict |
|---|---|---|---|
| AC1 | `npm run build` exit 0 แล้ว `npm run test:e2e:release` exit 0: 85 total · 0 failed · 0 timedOut · passed+skipped = 85 (ไม่ตั้ง `UX_EXTERNAL_SERVER`) | build exit 0 ✅; e2e **exit 1** — 85 total · **83 passed / 2 failed / 0 timedOut / 0 skipped** — บันทึกต่อ spec ด้านล่าง | **FAIL** |
| AC2 | `npm run verify` exit 0 บน HEAD + working tree | exit 0 ✅ — lint 0 error/2 warning; typecheck ผ่าน; vitest 251 ไฟล์ผ่าน/1 ข้าม (7,670 passed / 5 skipped); DB privilege 5/5; CSS 561 ไฟล์/0 การละเมิด; import closure 788 ไฟล์ OK + fixture test 6/6 ผ่าน | **PASS** |
| AC3 | ไม่มี `.only`/`.skip`/`.fixme` ใหม่; ไม่มี assertion ถูกลบ/หลวม | สแกน `e2e/`/`src/`/`tests/`/`scripts/` = **0 match** สำหรับ `.only`/`test.skip`/`test.fixme`; working tree สะอาด = ไม่วิธีมีอะไรถูกแก้ในเซสชันนี้; การหย่อนของ assertion ที่เกินจากต้นไม้ปัจจุบันตรวจไม่ได้ (ต้อง diff กับเบสไลน์ก่อนหน้า) — แจ้งเป็นข้อจำกัด | **PASS** (ตัวชี้ดัดจริต) |
| AC4 | `git status`/`git diff` ไม่มี `supabase/migrations/**`, env, ไฟล์ฐานข้อมูล; อ่าน staging ledger (คาด 102 แถว) | `git status --porcelain` = ว่าง; ไม่มีไฟล์ต้องห้ามถูกแก้ ✅; staging ledger อ่านผ่านเอกสาร (`docs/implementation-status.md` บันทึก ledger 102 หลัง apply 0103; backup `pre-0103-20261216.dump` มีอยู่จริงที่ `.data/backups/`) — **ไม่ได้ query DB staging โดยตรง** เนื่องจากข้อจำกัด "ห้ามแตะ `permission_superapp_staging_20261104_1157`/`permission_superapp_dev`" และไม่อ่าน `.env.local` (กันรั่ว credentials) | **PASS** (ผ่าน git + เอกสารอ้างอิง; มีข้อจำกัด) |

**Verdict รวม: AC1 FAIL → e2e release subset ยังไม่เขียว 85/85 จริง (83/85, ล้ม 2 เคส) · AC2–4 ผ่านหมด**
**หมายเหตุ:** ไม่สรุปความพร้อม release — เป็นอำนาจของ MaxWell ตามที่การ์ดกำหนด

---

## AC1 — คำสั่งที่รันจริงและตัวเลข

```
cd D:\WebApp\SuperAppPN
npm run build
npm run test:e2e:release   (ไม่ได้ตั้ง UX_EXTERNAL_SERVER)
```

| คำสั่ง | Exit code | เวลา | หมายเหตุ |
|---|---|---|---|
| `npm run build` | 0 | ≈ 223 วิ | Next.js 16.4.6, 25 static pages |
| `npm run test:e2e:release` | 1 | 8.1 นาที (≈ 516 วิ) | 1 worker, fresh webServer จาก `scripts/ux-test-db.mjs e2e-server`, baseURL http://localhost:3100 |

**คำเตือนจาก WebServer (รู้แล้วจากทีมพัฒนา, ไม่ใช่สาเหตุให้ทดสอบล้ม):**
- `⚠ "next start" does not work with "output: standalone" configuration` — known non-failing warning
- `[WebServer] Unable to load open car bookings … code: 'FORBIDDEN', status: 403` — car-booking permission log เดิมที่ปรากฏระหว่างรันแต่ทดสอบผ่าน

**ตัวเลขต่อ spec (รวม 85 ตาม `docs/operations/e2e-release-subset.md`):**

| Spec | ทดสอบ | Passed | Failed | Skipped | TimedOut |
|---|---:|---:|---:|---:|---:|
| `e2e/auth.spec.ts` | 7 | 7 | 0 | 0 | 0 |
| `e2e/login-transition.spec.ts` | 10 | 10 | 0 | 0 | 0 |
| `e2e/error-presentation.spec.tsx` | 6 | 6 | 0 | 0 | 0 |
| `e2e/security.spec.ts` | 6 | 6 | 0 | 0 | 0 |
| `e2e/admin.spec.ts` | 6 | 6 | 0 | 0 | 0 |
| `e2e/workspace.spec.ts` | 8 | 7 | 1 | 0 | 0 |
| `e2e/building-editor.spec.ts` | 9 | 9 | 0 | 0 | 0 |
| `e2e/work-create-dialog-regression.spec.ts` | 17 | 17 | 0 | 0 | 0 |
| `e2e/work-rollout-batch4.spec.ts` | 12 | 12 | 0 | 0 | 0 |
| `e2e/motion.spec.ts` | 2 | 1 | 1 | 0 | 0 |
| `e2e/car-booking.isolated.spec.ts` | 2 | 2 | 0 | 0 | 0 |
| **รวม** | **85** | **83** | **2** | **0** | **0** |

`passed + skipped = 83 ≠ 85` → ไม่ตรงตาม AC1 (ต้องการ passed+skipped = 85 และ failed = 0)

---

## Defect list (พบจริงจากการรันซ้ำอิสระ)

### D-1 — workspace spec: accessibility `document-title` หาย (dark 1024)
- **Path:line:** `e2e\workspace.spec.ts:51` (ทดสอบที่ `e2e\workspace.spec.ts:7:7 › staff modules dark 1024`)
- **Error:** `expect(drawer.violations.filter(v=>["serious","critical"].includes(v.impact||""))).toEqual([])` ล้ม — axe รายงาน violation ระดับ serious:
  - id `document-title`, impact `serious`, message `Document does not have a non-empty <title> element`, target `html`
  - HTML: `<html lang="th" class="…" data-theme="dark" style="color-scheme: dark;">` ไม่มี `<title>` ที่ไม่ว่าง
- **Evidence:** `test-results\workspace-staff-modules-dark-1024-authenticated\error-context.md` และ `…\trace.zip`
- **หมายเหตุ:** เคสเดียวกันนี้ปรากธเป็น `x` (skipped) กลางรัน แท้จริงจบที่ failed

### D-2 — motion spec: reduced motion ไม่เป็นจริง (anonymous auth)
- **Path:line:** `e2e\motion.spec.ts:9` (`checkMotion`, ถูกเรียกที่ `e2e\motion.spec.ts:33`; ทดสอบที่ `e2e\motion.spec.ts:13:39 › motion respects preference reduce`)
- **Error:** `expect(result.animations).toEqual([])` ล้ม — ภายใต้ reduced motion ยังมีแอนิเมชันคงเหลือ 57 รายการ เช่น `login-destination-enter` (duration 1100ms, 1 iteration, keys transform/opacity) และ `transition` (duration 1000ms)
- **Evidence:** `test-results\motion-motion-respects-preference-reduce-anonymous-auth\error-context.md` และ `…\trace.zip`
- **หมายเหตุ:** ตรงกันข้ามกับผล targeted-run รอบก่อนที่อ้างว่า motion 2/2 ผ่าน

ทั้ง 2 ข้ออยู่ในขอบเขตที่ **แก้ไขไม่ได้** สำหรับบทนี้ (ห้ามแตะ `src/**`, `e2e/**`, `scripts/**`) — ส่งต่อให้นักพัฒนาแก้แล้วให้ QA ตรวจซ้ำใหม่

---

## AC2 — verify (คำสั่งจริงและผล)

```
npm run verify
```
= `npm run lint && npm run typecheck && npm test -- --exclude "**/*.integration.test.ts" && npm run test:db:privilege-inventory && npm run check:css && npm run check:imports && node --test scripts/check-import-closure.test.mjs`

Exit code: **0** (เวลารวม ≈ 412 วิ)

| ขั้น | ผล | ตัวเลขสำคัญ |
|---|---|---|
| lint (`eslint .`) | ผ่าน | 0 errors, 2 warnings (unused eslint-disable directive ใน `src/lib/auth-session-rls.integration.test.ts:57:47` และ `:129:7`) |
| typecheck (`tsc --noEmit`) | ผ่าน | ไม่มีข้อผิดพลาด |
| vitest (ยกเว้น `**/*.integration.test.ts`) | ผ่าน | Test Files 251 passed \| 1 skipped (252); Tests 7670 passed \| 5 skipped (7675); duration 132.65s |
| test:db:privilege-inventory | ผ่าน | 5/5 (accepts expected inventory / fails closed on drift / rejects Duct DELETE & schema CREATE / pins denied functions by name) |
| check:css | ผ่าน | 561 files checked; 0 CSS quality violations |
| check:imports | ผ่าน | import closure OK: 788 files checked; fixture tests 6/6 ผ่าน |

**`git log -3 --oneline`:**
```
ddbe472 fix(e2e): close the 85-test release subset — building-editor, login-transition, locked-account alert
87b7bc9 docs(repo): CONTRIBUTING, CHANGELOG (unreleased) and README handover index
1b8d7ec docs(security,uat): threat model, privacy/retention, SECURITY.md, UAT plan/scripts/sign-off, business-rule decision register
```

---

## AC3 — ตรวจว่าเทสต์ไม่ได้อ่อนลง

คำสั่ง: `search_files` (สารบัญเนื้อหา) แบบ read-only ใน `e2e/`, `src/`, `tests/`, `scripts/` ด้วยรูปแบบ `\.only|test\.skip|test\.fixme`

ผล: **0 match ในทุกไดเรกทอรี** (รวมกับผลของทีมพัฒนาที่สแกน `e2e/**` = 0 match เช่นกัน)

ข้อจำกัด: working tree สะอาดและทุกอย่างถูก commit ไว้ที่ HEAD (`ddbe472`) แล้ว จึงไม่มีอะไรให้ diff ว่า "assertion ถูกลบ/หลวม" ในเซสชันนี้ — ไม่พบตัวชี้ดัดจริตใหม่ และไม่มีไฟล์ทดสอบใดถูกแก้ในรอบนี้

---

## AC4 — ไม่แก้ไฟล์ต้องห้าม + staging ledger

- `git status --porcelain`: **(ว่าง)** — ไม่มีการแก้ไขใด ๆ ใน working tree
- `git diff --name-only`: **(ว่าง)**
- ไม่มี `supabase/migrations/**`, ไฟล์ env (`.env.local`/`.env.example` ไม่ถูกแตะ), หรือไฟล์ฐานข้อมูลในรายการเปลี่ยนแปลง
- Staging ledger: อ่านผ่านเอกสารเท่านั้น — `docs/implementation-status.md` บันทึก `staging permission_superapp_staging_20261104_1157 ledger 102 (apply 0103 แล้วหลัง pg_dump สำรองที่ .data/backups/pre-0103-20261216.dump; ไม่ได้แก้ข้อมูลธุรกิจ)` — ยืนยันไฟล์ backup `.data/backups/pre-0103-20261216.dump` มีอยู่จริง
- **ไม่ได้ query DB staging โดยตรง** เนื่องจากข้อจำกัดในการ์ด ("ห้ามแตะ `permission_superapp_staging_20261104_1157`/`permission_superapp_dev`) และไม่อ่าน `.env.local` (กันรั่ว credentials) — ถือเป็นขอบเขตที่ทำได้ภายในงานนี้

---

## หลักฐานที่เก็บไว้ (เก็บใน repo, ไม่ได้ commit)

1. `docs\evidence\qa-e2e-release-final-20261217\report.md` — รายงานนี้ (ตัวจริง)
2. `test-results\workspace-staff-modules-dark-1024-authenticated\error-context.md` + `trace.zip` — หลักฐาน D-1
3. `test-results\motion-motion-respects-preference-reduce-anonymous-auth\error-context.md` + `trace.zip` — หลักฐาน D-2
4. `docs\quality\ux-login-evidence\e2e-results.json` — Playwright JSON reporter output ของการรันนี้ (ถูกสร้างโดย `npm run test:e2e:release`)
5. `docs\evidence\fix-e2e-release-r2-20261217\summary.md` — หลักฐานฝั่งพัฒนาที่อ้างอิง (ดูประกอบ; ไม่ใช่ผลตรวจซ้ำของผม)

---

## ข้อจำกัด / หมายเหตุ

- ทุกคำสั่งรันจริง ไม่ได้ตั้ง `UX_EXTERNAL_SERVER` ไม่ได้แก้ไขโค้ดใด ๆ (`src/**`, `e2e/**`, `scripts/**`, `package.json`, `supabase/**` ล้วนอ่านอย่างเดียว)
- ผลของการรันนี้ (83/85, ล้ม 2 เคส) **ขัดกับสแนปช็อตจากการ์ดบิด `t_621f973e`** ซึ่งอ้างว่า `npm run test:e2e:release` ออก 85 passed / 0 failed exit 0 — การตรวจอิสระรันเองครั้งนี้ไม่สามารถยืนยันตัวเลขนั้นได้
- ไม่สรุปความพร้อม release — เป็นอำนาจของ MaxWell
- หลังนักพัฒนาแก้ D-1 และ D-2 แล้ว ควรให้ QA รัน `npm run build` + `npm run test:e2e:release` ใหม่ทั้งชุดก่อนพิจารณา release อีกครั้ง
