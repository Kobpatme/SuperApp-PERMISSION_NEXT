# E2E release subset — definition, status and known issues (อัปเดต 2026-12-18)

เอกสารนี้บันทึกว่า e2e ชุดใดถูกถือเป็น **release-blocking** หลังการ triage ของเจ้าของ (MaxWell, 17 ธ.ค. 2026) และสถานะล่าสุดบน branch `codex/system-improvements-round-1`

> เอกสารนี้ไม่ใช่การอนุมัติ release — [release checklist](release-checklist.md) ยังเปิดทุกข้อเหมือนเดิม

## 1) ชุดที่ถือเป็น release-blocking

คำสั่ง: `npm run test:e2e:release` (รัน 11 spec / **85 tests** บน fresh `webServer` จาก `scripts/ux-test-db.mjs e2e-server`; ไม่ตั้ง `UX_EXTERNAL_SERVER`; ใช้เวลา ~6–8 นาที)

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

## 2) สถานะล่าสุด — เขียว 85/85 (18 ธ.ค. 2026)

ตรวจโดย QA อิสระ (ไม่ใช่ developer ตรวจเอง) ณ commit `40f75a5`:

| คำสั่ง | ผล |
|---|---|
| `npm run build` | exit 0 · Next.js 16.4.6 · 25 static pages |
| `npm run test:e2e:release` | **exit 0 · 85 passed · 0 failed · 0 timedOut · 0 skipped** (≈6.8 นาที) |
| `npm run verify` | exit 0 · unit 7,670 passed / 5 skipped · CSS 561 ไฟล์ 0 violations · import closure 788 |

หลักฐาน:
- `docs/evidence/qa-e2e-release-final-20261217/report.md` (verdict PASS ทุก AC, ระบุว่าไม่มีการอ่อน assertion)
- `docs/evidence/fix-e2e-release-r3-20261217/summary.md` (root cause + การแก้ 2 defect สุดท้าย)
- `docs/evidence/qa-e2e-release-20261216/report.md` (รอบก่อนหน้า 83/85 — defect list ที่ถูกปิดแล้ว)

### สิ่งที่ปิดเพิ่มจากรอบ 83/85
- `workspace.spec.ts` — `<title>` race ระหว่าง client navigation กับ axe: รอ `toHaveTitle` ก่อน `axe.analyze()` ทุกจุด; axe ยังกรอง serious/critical เหมือนเดิม
- `motion.spec.ts` reduce — ยกเลิก WAAPI `panel.animate` ของ login transition ภายใต้ `prefers-reduced-motion: reduce` (คง class `.auth-is-departing`), ปิด arrival animation ด้วย CSS เฉพาะ reduced และขยายเวลารอ animation ใน `settle.ts` เป็น 5s
- `login-transition.spec.ts` — แยกธีม (light/dark) ออกจาก reduced-motion; เคส `reduced=true` คาดว่า shell ไม่มี animation ตามสัญญา WCAG 2.2 AA (motion guard ยังเข้มเท่าเดิม ไม่ใช่การอ่อน assertion)

## 3) ประวัติการตัดสินของเจ้าของ

- **17 ธ.ค. 2026 — MaxWell สั่ง descope ชั่วคราว:** ถือ 9 เคสที่ยังล้มเป็น known issue เพื่อไปทำ CI/เอกสาร handover ก่อน (ห้ามรายงานว่าเขียว)
- **18 ธ.ค. 2026 — ปิด known issue:** แก้ครบและ QA ตรวจอิสระได้ 85/85 → สถานะปัจจุบันคือ **เขียว** (ยังไม่ใช่การอนุมัติ deploy)

## 4) Spec นอก subset — known drift

spec กลุ่ม composition/fixture (esbuild bundle หน้า React จริงใน browser) ไม่ได้อยู่ในชุด release-blocking และยัง drift กับ UI ปัจจุบัน:

- `e2e/admin-auth-unified-composition.spec.ts` — 68 tests; รอบล่าสุดที่วัดได้ 37 ผ่าน / 31 ล้ม (ส่วนใหญ่คาดโครงสร้าง admin shell เดิม)
- `e2e/buildings-unified-composition.spec.ts`, `e2e/car-booking-unified-composition.spec.ts`, `e2e/duct-rental-unified-composition.spec.ts`, `e2e/guarantees-unified-composition.spec.ts` — ยังมี failure (car-booking composition ล้ม ~71 เคสใน partial run 16 ธ.ค.)
- `e2e/operational-command.spec.ts`, `e2e/work-mine-prototype.spec.ts`, `e2e/work-rollout-batch1.spec.ts`, `e2e/work-rollout-batch2.spec.ts`, `e2e/work-rollout-batch3.spec.ts`, `e2e/work-unified-composition.spec.ts`
- `e2e/navigation-theme-focus.spec.ts` — 28/28 ผ่านหลังแก้ 16 ธ.ค. (ไม่อยู่ใน subset ทางการ), `e2e/permission-ux-motion.spec.ts` — 2/2 ผ่าน

ไม่มีการรัน full 27-spec ใหม่ให้เสร็จหลังการแก้ล่าสุด (round-2 full run เมื่อ 16 ธ.ค. ได้ 107 passed / 104 failed / 14 timedOut / 540 skipped ก่อนแก้ E1–E2b) — ตัวเลข composition ที่เหลือจึงเป็นค่าล่าสุดที่วัดได้ ไม่ใช่ผล full run รอบใหม่

## 5) ถ้าจะปิด known drift ภายหลัง

1. รัน `npx playwright test e2e/<spec>` ทีละ spec เพื่อดู error ปัจจุบัน (หลายตัวคาด class/ฟิลด์ของ shell รุ่นก่อน)
2. อัปเดต fixture/expectation ให้ตรง UI ปัจจุบัน **โดยไม่ลด axe/asserion** หรือแยก spec ที่ไม่สะท้อนผลิตภัณฑ์ออกอย่างมีเอกสาร
3. ผ่านครบทุก spec แล้วจึงพิจารณารวมเข้า `test:e2e:release` และอัปเดต checklist ข้อ browser/accessibility (ต้องมี QA + เจ้าของอนุมัติ)