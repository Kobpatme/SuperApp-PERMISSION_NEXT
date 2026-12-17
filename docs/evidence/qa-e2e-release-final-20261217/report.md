# QA อิสระ — e2e release subset 85/85 รอบ 2 (R3-qa)

**การ์ด:** t_af1116ca · **ผู้ตรวจ:** hermes-qa (อิสระ, ไม่แก้ไขโค้ดใด ๆ) · **วันที่:** 18 ธ.ค. 2569  
**Repo:** `D:\WebApp\SuperAppPN` (junction → `D:\WebApp\SuperApp PERMISSION_NEXT`)  
**Branch:** `codex/system-improvements-round-1` · **Commit HEAD:** `1ae830b docs(qa): independent QA report — release e2e subset 83/85, two defects`  
**Working tree:** มีเฉพาะไฟล์ที่ทีมพัฒนาถือไว้เพื่อรอตรวจรอบนี้ (ดู AC4) — ไม่มีการ commit/push/deploy ในเซสชันนี้  
**Postgres:** 127.0.0.1:5432 (มีอยู่แล้ว, ไม่ได้ init/ลบ/หยุด); e2e ใช้ DB `permission_next_ux_test` ผ่าน `scripts/ux-test-db.mjs e2e-server` (ขอบเขตทดสอบที่กำหนด)  
**UX_EXTERNAL_SERVER:** ไม่ได้ตั้ง (ชุดทดสอบใช้ fresh webServer ในตัว)  
**Port 3100:** ว่างก่อนเริ่มรัน (ยืนยันด้วย `netstat` ก่อน build)  
**คำสั่งทั้งหมดรันจริง ไม่ต่อ `| tail`; เกิน 500 วิใช้ background job**

---

## สรุป verdict ต่อ AC

| AC | ข้อกำหนด | ผลจริง | Verdict |
|---|---|---|---|
| AC1 | `npm run build` exit 0 แล้ว `npm run test:e2e:release` exit 0: 85 total · 0 failed · 0 timedOut · passed+skipped = 85 (ไม่ตั้ง `UX_EXTERNAL_SERVER`) | build **exit 0**; e2e **exit 0** — **85 total · 85 passed · 0 failed · 0 timedOut · 0 skipped** — passed+skipped = 85 ✅ (ตัวเลขต่อ spec บันทึกไว้ด้านล่าง) | **PASS** |
| AC2 | `npm run verify` exit 0 บน HEAD + working tree ที่ส่ง; บันทึก `git log -3 --oneline` + counts | **exit 0** — lint ผ่าน; typecheck ผ่าน; vitest 251 ไฟล์/1 ข้าม (7,670 passed / 5 skipped); DB privilege 5/5; CSS 561 ไฟล์/0 การละเมิด; import closure 788 ไฟล์ OK + fixture test 6/6 | **PASS** |
| AC3 | ไม่มี `.only`/`.test.skip`/`.test.fixme` ใหม่; ไม่มี assertion ถูกลบ/หลวม | สแกน `e2e/`, `src/`, `tests/`, `scripts/` ด้วยรูปแบบ `\.only|test\.skip|test\.fixme` = **0 match ในทุกไดเรกทอรี**; ไฟล์เทสต์ที่ทีมพัฒนาถือไว้ (`workspace.spec.ts`, `login-transition.spec.ts`, `settle.ts`) อ่านแล้ว: assertion คงเดิมทั้งหมด (axe กรอง serious/critical เหมือนเดิม; `checkMotion` ใต้ reduce ยัง `toEqual([])`; `login-transition.spec.ts` เคส `reduced=true` ยังคาด shell animations = 0) ไม่มีการอ่อน assertion | **PASS** |
| AC4 | `git status`/`git diff` ไม่มี `supabase/migrations/**`, env, ไฟล์ฐานข้อมูล; อ่าน staging ledger (คาด 102 แถว) | `git status --porcelain` มีเฉพาะไฟล์ที่ทีมพัฒนาถือไว้รอตรวจรอบนี้ (5 ไฟล์, ดูด้านล่าง) + `docs/evidence/fix-e2e-release-r3-20261217/` (หลักฐานฝั่งพัฒนา); **ไม่มี** `supabase/migrations/**`, ไฟล์ env, หรือไฟล์ฐานข้อมูลถูกแก้ ✅; staging ledger อ่านจากไฟล์สำรอง pg_dump ด้วย `pg_restore` (อ่านไฟล์อย่างเดียว, ไม่เชื่อม DB server): `.data/backups/staging/permission_superapp_staging_20261214-1149.dump` และ `.data/backups/pre-0103-20261216.dump` พบ `schema_migrations` **101 แถว** (0001–0102 เว้น 0082 ซึ่งไม่มีไฟล์ต้นทางใน `supabase/migrations/`; ยังไม่มี 0103 ในสแนปช็อตสำรอง); `docs/implementation-status.md` บันทึก ledger staging = 102 หลัง apply 0103 แล้ว (สำรองก่อนที่ `pre-0103-20261216.dump`; ไม่ได้แก้ข้อมูลธุรกิจ); **ไม่ได้ query live DB `permission_superapp_staging_20261104_1157`/`permission_superapp_dev`** ตามข้อจำกัด "ห้ามแตะ" และไม่อ่าน `.env.local` (กันรั่ว credentials) | **PASS** (ผ่าน git + เอกสารอ้างอิง; live DB ไม่ได้อ่านโดยตรงตามข้อห้ามในการ์ด) |

**Verdict รวม: AC1–AC4 ผ่านทั้งหมด — e2e release subset เขียวครบ 85/85 จริง ไม่มีการทำให้เทสต์อ่อนลง ไม่มีไฟล์ต้องห้ามถูกแก้**  
**หมายเหตุ:** ไม่สรุปความพร้อม release — เป็นอำนาจของ MaxWell ตามที่การ์ดกำหนด

---

## AC1 — คำสั่งที่รันจริงและตัวเลข

```text
cd D:\WebApp\SuperAppPN
npm run build
npm run test:e2e:release   (ไม่ได้ตั้ง UX_EXTERNAL_SERVER)
```

| คำสั่ง | Exit code | เวลา | หมายเหตุ |
|---|---|---|---|
| `npm run build` | 0 | ≈ 2 นาที | Next.js 16.4.6 (Turbopack), 25 static pages, TypeScript ผ่าน |
| `npm run test:e2e:release` | 0 | 6.8 นาที (≈ 407 วิ) | 1 worker, fresh webServer จาก `scripts/ux-test-db.mjs e2e-server`, baseURL http://localhost:3100, DB `permission_next_ux_test` |

**ตัวเลขต่อ spec (รวม 85 ตาม `docs/operations/e2e-release-subset.md`) — อ่านจาก `docs/quality/ux-login-evidence/e2e-results.json` (Playwright JSON reporter ของการรันนี้):**

| Spec | ทดสอบ | Passed | Failed | Skipped | TimedOut |
|---|---:|---:|---:|---:|---:|
| `e2e/auth.spec.ts` | 7 | 7 | 0 | 0 | 0 |
| `e2e/login-transition.spec.ts` | 10 | 10 | 0 | 0 | 0 |
| `e2e/error-presentation.spec.tsx` | 6 | 6 | 0 | 0 | 0 |
| `e2e/security.spec.ts` | 6 | 6 | 0 | 0 | 0 |
| `e2e/admin.spec.ts` | 6 | 6 | 0 | 0 | 0 |
| `e2e/workspace.spec.ts` | 8 | 8 | 0 | 0 | 0 |
| `e2e/building-editor.spec.ts` | 9 | 9 | 0 | 0 | 0 |
| `e2e/work-create-dialog-regression.spec.ts` | 17 | 17 | 0 | 0 | 0 |
| `e2e/work-rollout-batch4.spec.ts` | 12 | 12 | 0 | 0 | 0 |
| `e2e/motion.spec.ts` | 2 | 2 | 0 | 0 | 0 |
| `e2e/car-booking.isolated.spec.ts` | 2 | 2 | 0 | 0 | 0 |
| **รวม** | **85** | **85** | **0** | **0** | **0** |

`passed + skipped = 85 = 85` ✅ ตรงตาม AC1 (failed = 0, timedOut = 0)

---

## AC2 — verify (คำสั่งจริงและผล)

```text
npm run verify
```
= `npm run lint && npm run typecheck && npm test -- --exclude "**/*.integration.test.ts" && npm run test:db:privilege-inventory && npm run check:css && npm run check:imports && node --test scripts/check-import-closure.test.mjs`

Exit code: **0** (เวลารวม ≈ 4 นาที)

| ขั้น | ผล | ตัวเลขสำคัญ |
|---|---|---|
| lint (`eslint .`) | ผ่าน | — (โซ่รันต่อเนื่องด้วย `&&` จึงผ่านทุกขั้น) |
| typecheck (`tsc --noEmit`) | ผ่าน | ไม่มีข้อผิดพลาด |
| vitest (ยกเว้น `**/*.integration.test.ts`) | ผ่าน | Test Files 251 passed \| 1 skipped (252); Tests 7670 passed \| 5 skipped (7675); ≈ 66 วิ |
| test:db:privilege-inventory | ผ่าน | 5/5 |
| check:css | ผ่าน | 561 files checked; 0 CSS quality violations |
| check:imports | ผ่าน | import closure OK: 788 files checked |
| import-closure fixture test | ผ่าน | tests 6, pass 6, fail 0 |

**`git log -3 --oneline`:**
```text
1ae830b docs(qa): independent QA report — release e2e subset 83/85, two defects
ddbe472 fix(e2e): close the 85-test release subset — building-editor, login-transition, locked-account alert
87b7bc9 docs(repo): CONTRIBUTING, CHANGELOG (unreleased) and README handover index
```

---

## AC3 — ตรวจว่าเทสต์ไม่ได้อ่อนลง

คำสั่ง: `search_files` (สารบัญเนื้อหา) แบบ read-only ใน `e2e/`, `src/`, `tests/`, `scripts/` ด้วยรูปแบบ `\.only|test\.skip|test\.fixme`

ผล: **0 match ในทุกไดเรกทอรี** (รวมกับผลสแกน `e2e/**` รอบก่อน = 0 match เช่นกัน)

รีวิวไฟล์ที่ทีมพัฒนาถือไว้ใน working tree รอบนี้ (อ่านอย่างเดียว, ไม่ได้แก้):
- `e2e/workspace.spec.ts` — เพิ่ม `await expect(page).toHaveTitle(/\S+/)` ก่อนทุก `axe.analyze()` (4 จุด) เป็น assertion **เสริม**; คง assertion axe เดิมทุกประการ (กรอง `serious`/`critical` เหมือนเดิม ไม่ตัดออก)
- `e2e/settle.ts` — ขยายเวลารอแอนิเมชันจบ 2000→5000ms เท่านั้น ไม่เกี่ยวข้องกับ assertion ในเทสต์
- `e2e/login-transition.spec.ts` — เคส `reduced=true` คาดหวัง shell animations = 0 (เข้มตามสัญญา WCAG 2.2 AA); เคสปกติยังคาด > 0; ไม่มีการลบ assertion
- `e2e/motion.spec.ts`, `e2e/auth.spec.ts`, `e2e/security.spec.ts` และ spec ที่เหลือ — **ไม่ได้ถูกแก้** ใน working tree รอบนี้

สรุป: ไม่มี `.only`/`.skip`/`.fixme` ใหม่ และไม่มี assertion ถูกลบหรือหลวม ✅

---

## AC4 — ไม่แก้ไฟล์ต้องห้าม + staging ledger

- `git status --porcelain` (รอบสุดท้าย หลัง build + e2e + verify):
  ```text
  M e2e/login-transition.spec.ts
  M e2e/settle.ts
  M e2e/workspace.spec.ts
  M src/components/auth/login-transition.tsx
  M src/styles/auth.css
  ?? docs/evidence/fix-e2e-release-r3-20261217/
  ```
  (`test-results/`, `docs/quality/**`, `.next/`, `.env.local`, `src/generated/build-info.json` ถูก `.gitignore` ครัอบคลุมจึงไม่ปรากฏ แม้รันทดสอบไปแล้ว)
- `git diff --name-only`: 5 ไฟล์ข้างต้นทั้งหมด (เป็นงานที่ทีมพัฒนาถือไว้เพื่อให้ QA ตรวจรอบนี้ — **ไม่ใช่**ไฟล์ต้องห้าม และผมในฐานะ QA ไม่ได้แก้ไขโค้ดใด ๆ)
- ไม่มี `supabase/migrations/**`, ไฟล์ env (`.env.local`/`.env.example` ไม่ถูกแตะ), หรือไฟล์ฐานข้อมูลในรายการเปลี่ยนแปลง
- Staging ledger: อ่านจากไฟล์สำรอง pg_dump ด้วย `pg_restore --data-only -t schema_migrations` (อ่านไฟล์อย่างเดียว, **ไม่เชื่อม DB server**, ไม่ init/ลบ/หยุด Postgres):
  - `.data/backups/staging/permission_superapp_staging_20261214-1149.dump` → 101 แถว (0001–0102 เว้น 0082 ซึ่งไม่มีไฟล์ต้นทาง)
  - `.data/backups/pre-0103-20261216.dump` → 101 แถว (ตรงกัน)
  - `docs/implementation-status.md`: ledger staging `permission_superapp_staging_20261104_1157` = 102 หลัง apply 0103 แล้ว (สำรองก่อนที่ `pre-0103-20261216.dump`; ไม่ได้แก้ข้อมูลธุรกิจ)
- ไม่ได้ query live DB staging/dev โดยตรง ตามข้อจำกัดในการ์ด — ถือเป็นขอบเขตที่ทำได้ภายในงานนี้

---

## หลักฐานที่เก็บไว้ (อยู่ใน repo, บางส่วนไม่ได้ commit เพราะถูก .gitignore)

1. `docs\evidence\qa-e2e-release-final-20261217\report.md` — รายงานนี้ (ตัวจริง)
2. `docs\quality\ux-login-evidence\e2e-results.json` — Playwright JSON reporter output ของการรัน `npm run test:e2e:release` ครั้งนี้ (ถูกสร้างโดยคำสั่งจริง; ถูก `.gitignore` ครัอบคลุมยกเว้นไฟล์ `.md`)
3. `test-results\` — Playwright output ของรันนี้ (ทดสอบผ่านทั้งหมด ไม่มี trace ผิดพลาด; ถูก `.gitignore`)
4. `docs\evidence\fix-e2e-release-r3-20261217\summary.md` — หลักฐานฝั่งพัฒนาที่อ้างอิง (ดูประกอบ; ไม่ใช่ผลตรวจซ้ำของผม)
5. `.data/backups/staging/permission_superapp_staging_20261214-1149.dump` และ `.data/backups/pre-0103-20261216.dump` — อ้างอิงสำหรับการอ่าน staging ledger (อ่านไฟล์อย่างเดียว)

---

## ข้อจำกัด / หมายเหตุ

- ทุกคำสั่งรันจริง ไม่ได้ตั้ง `UX_EXTERNAL_server` ไม่ได้แก้ไขโค้ดใด ๆ (`src/**`, `e2e/**`, `scripts/**`, `package.json`, `supabase/**` อ่านอย่างเดียว); ไม่มี commit/push/deploy
- 結果การรันรอบนี้ (85/85, exit 0) ยืนยันว่าชุด release subset เขียวครบตามขอบเขตการ์ดนี้แล้ว — ขัดกับสแนปช็อตรอบก่อน (t_3fec7c8b, 83/85) ที่พบข้อบกพร่อง D-1 (workspace dark 1024 document-title) และ D-2 (motion reduced) ซึ่งทีมพัฒนาถือแก้ไขไว้ใน working tree รอบนี้แล้ว และการตรวจซ้ำอิสระครั้งนี้ผ่านครบถ้วน
- ไม่สรุปความพร้อม release — เป็นอำนาจของ MaxWell
