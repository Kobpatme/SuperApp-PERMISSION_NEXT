# E2E release subset — definition, status and known issues (2026-12-17)

เอกสารนี้บันทึกว่า e2e ชุดใดถูกถือเป็น **release-blocking** หลังการ triage ของเจ้าของ (MaxWell, 17 ธ.ค. 2026), ผลล่าสุด ณ commit `7fc8f14` บน branch `codex/system-improvements-round-1`, และสิ่งที่ถูกยอมรับเป็น **known issue** ไปก่อนเพื่อให้งาน CI/เอกสาร handover เดินต่อได้

> เอกสารนี้ไม่ใช่การอนุมัติ release — release checklist ยังเปิดทุกข้อเหมือนเดิม

## 1) ชุดที่ถือเป็น release-blocking

คำสั่ง: `npm run test:e2e:release` (รัน 11 spec / **85 tests** บน fresh `webServer` จาก `scripts/ux-test-db.mjs e2e-server`; ไม่ตั้ง `UX_EXTERNAL_SERVER`; ใช้เวลา ~7–8 นาที)

| Spec | tests |
|---|---:|
| `e2e/auth.spec.ts` | 7 |
| `e2e/login-transition.spec.ts` | 10 |
| `e2e/error-presentation.spec.tsx` | 6 |
| `e2e/security.spec.ts` | 6 |
| `e2e/admin.spec.ts` | 6 |
| `e2e/workspace.spec.ts` | 8 |
| `e2e/building-editor.spec.ts` | 9 |
| `e2e/work-create-dialog-regression.spec.ts` | 17 |
| `e2e/work-rollout-batch4.spec.ts` | 12 |
| `e2e/motion.spec.ts` | 2 |
| `e2e/car-booking.isolated.spec.ts` | 2 |

เหตุผลที่เลือก: ครอบ critical journeys ตามแผน §8.2 (login → เปลี่ยนรหัส → session/สิทธิ์, admin, search/detail, สร้างงาน, และ flow ที่มีการกัน mutate พลาด) และไม่ผูกกับ fixture composition ที่ต้อง build React ใน browser

## 2) ผลล่าสุด (17 ธ.ค. 2026, หลัง `npm run build` ใหม่ จาก commit `7fc8f14`)

- `npm run build` — exit 0 (Next.js 16.4.6, 25 static pages)
- `npm run test:e2e:release` — exit 1: **85 total · 76 passed · 9 failed · 0 timedOut** (≈6.9 นาที)

### 9 เคสที่ยังล้ม (known issue)

| Spec | เคส | อาการ |
|---|---:|---|
| `building-editor.spec.ts` | 4 | create/update API ตอบ 403 (`Expected 201`) + 1 timeout รอ navigation หลังบันทึก — สงสัย fixture permission ยังไม่ครบสำหรับ role ที่ล็อกอิน |
| `login-transition.spec.ts` | 4 | dark 1440/390 ไม่พบ `.auth-is-departing`; cover ไม่นิ่ง; `html` ไม่มี attribute `"true"` ตอน reduced motion (น่าจะเป็นผลจากการปรับ motion ในรอบ 16 ธ.ค.) |
| `security.spec.ts` | 1 | เคส inactive/locked ไม่พบ `.auth-error[role=alert]` (เคส session-touch ผ่านแล้ว) |

ข้อมูลดิบ: `docs/quality/ux-login-evidence/e2e-results.json` (Playwright JSON reporter; ไฟล์นี้เป็น output ที่ไม่ track) และ `test-results/` (trace/error-context)
หลักฐานประกอบ: `docs/evidence/fix-e2e-release-20261216/summary.md`, `docs/evidence/qa-e2e-release-20261216/report.md`

## 3) การตัดสินของเจ้าของ

**17 ธ.ค. 2026 — MaxWell สั่ง descope ชั่วคราว:** ให้ถือ 9 เคสนี้เป็น known issue ของ handover เพื่อไปทำ CI และเอกสาร handover ต่อก่อน; ห้ามรายงานว่า e2e subset เขียว และห้ามลด/ข้าม assertion เพื่อให้ผ่าน

ดังนั้นสถานะที่ต้องรายงานต่อ IT/ผู้ตรวจคือ: **`test:e2e:release` ยังไม่เขียว (76/85)** — งานซ่อม 9 เคสถูกพักไว้ (WIP patch ของ developer เก็บใน Hermes scratch เท่านั้น ไม่ได้ commit)

## 4) Spec นอก subset — known drift

spec กลุ่ม composition/fixture (esbuild bundle หน้า React จริงใน browser) ไม่ได้อยู่ในชุด release-blocking และยัง drift กับ UI ปัจจุบัน:

- `e2e/admin-auth-unified-composition.spec.ts` — 68 tests; รอบล่าสุดที่วัดได้ 37 ผ่าน / 31 ล้ม (ส่วนใหญ่คาดโครงสร้าง admin shell เดิม)
- `e2e/buildings-unified-composition.spec.ts`, `e2e/car-booking-unified-composition.spec.ts`, `e2e/duct-rental-unified-composition.spec.ts`, `e2e/guarantees-unified-composition.spec.ts` — ยังมี failure (car-booking composition ล้ม ~71 เคสใน partial run 16 ธ.ค.)
- `e2e/operational-command.spec.ts`, `e2e/work-mine-prototype.spec.ts`, `e2e/work-rollout-batch1.spec.ts`, `e2e/work-rollout-batch2.spec.ts`, `e2e/work-rollout-batch3.spec.ts`, `e2e/work-unified-composition.spec.ts`
- `e2e/navigation-theme-focus.spec.ts` — 28/28 ผ่านหลังแก้ 16 ธ.ค. (ไม่อยู่ใน subset ทางการ), `e2e/permission-ux-motion.spec.ts` — 2/2 ผ่าน

ไม่มีการรัน full 27-spec ใหม่ให้เสร็จหลังการแก้ล่าสุด (round-2 full run เมื่อ 16 ธ.ค. ได้ 107 passed / 104 failed / 14 timedOut / 540 skipped ก่อนแก้ E1–E2b) — ตัวเลข composition ที่เหลือจึงเป็นค่าล่าสุดที่วัดได้ ไม่ใช่ผล full run รอบใหม่

## 5) ถ้าจะกลับมาปิดภายหลัง

1. `npm run build` แล้ว `npm run test:e2e:release` (fresh webServer; ต้องมี Postgres loopback `.data/pg17-portable` ทำงาน)
2. เริ่มจาก 3 cluster ใน §2 (building-editor 403 → ตรวจ grant/role ของ fixture; login-transition → ตรวจ `src/components/auth/login-transition.tsx` หลังปรับ motion; security locked → ตรวจหน้า login ว่า map error เป็น `.auth-error[role=alert]`)
3. ผ่านครบ 85/85 จึงขอ QA ตรวจอิสระซ้ำ แล้วจึงแก้ release-checklist ข้อ browser/accessibility
