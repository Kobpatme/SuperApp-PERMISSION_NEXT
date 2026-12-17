# P5 UAT package evidence summary — 17 ธ.ค. 2026

## ไฟล์ที่จัดทำ
- `docs/operations/uat-plan-20261217.md`
- `docs/operations/uat-scripts-20261217.md`
- `docs/operations/uat-signoff-template.md`
- `docs/operations/business-rules-decisions.md`
- ไฟล์สรุปนี้

ยังไม่มีการรัน UAT จริงและไม่มีการลงนามหรือประกาศ PASS. สร้างเอกสารตามขอบเขต ไม่แก้โค้ดหรือฐานข้อมูล.

## จำนวนสถานการณ์ในสคริปต์
| Module | Count |
|---|---:|
| Login/password/session/RBAC | 6 |
| Admin users/roles/modules/audit | 5 |
| Work + KPI | 4 |
| Buildings | 3 |
| Guarantees | 3 |
| Car booking | 3 |
| Duct rental + Cable | 4 |
| Permission Out | 3 |
| Site Facility | 3 |
| **รวม** | **34** |

ทุกโมดูลมีอย่างน้อย 3 กรณี ครอบคลุม negative authorization; session expiry และ lockout อยู่ใน AUTH-03/AUTH-05. กฎที่ยังเปิดถูกกำหนดให้ BLOCKED หรือทดสอบเฉพาะ fail-safe.

## แหล่งที่อ่าน/อ้าง
`CODEX-MASTER-PLAN-V2.md`, `docs/open-questions.md`, `docs/operations/cable-trial-uat.md`, `docs/plans/car-booking-local-uat.md`, `docs/operations/handover-status-20261217.md`, `docs/operations/e2e-release-subset.md`, `docs/modules/admin.md`, `work.md`, `buildings.md`, `guarantees.md`, `duct-rental.md`, `permission-out.md`, `site-facility.md`, `docs/migration/guarantee-v2-integration.md`, `docs/security/privacy-retention.md`.

## รอเจ้าของ/MaxWell ตัดสินก่อน UAT
1. ระบุผู้แทนและผู้อนุมัติรายโมดูล (OQ-008); ไม่มีการแต่งชื่อ.
2. KPI: weights/dimensions/adjustment/backfill (OQ-004).
3. นิยามคืนเงิน/ยอดเงินประกันและองค์ประกอบภาษี/หัก/ค่าธรรมเนียม (OQ-005).
4. identity source of truth, conflict crosswalk และ SSO provider (OQ-006).
5. อัตราราคา/ภาษี/จุดปัดเศษ/ข้อยกเว้น (OQ-012). OQ-012 มีข้อยืนยันเดิมเรื่อง draft ห้ามส่งอนุมัติหากไม่มีค่าตั้งที่อนุมัติ แต่ยังไม่มีอัตราจริง.
6. ระยะเก็บข้อมูล/audit/financial records และผู้อนุมัติ deletion/merge (OQ-003).
7. ยืนยัน environment/backup/fixtures, data boundary และบัญชีทดสอบ; staging มีข้อมูลเดิม ห้ามลบโดยพลการ. ไม่ใช้ production.
8. Known issues ใน e2e release subset (9 failures) และ composition/fixture drift 11 specs ต้องไม่ใช้เป็นเกณฑ์ผ่าน UAT จนปิด/กำหนดใหม่ตามแผน.

## Git evidence
คำสั่ง: `git diff --name-only` (รันจริง; output เปล่า เนื่องจากเอกสารใหม่เป็น untracked) และ `git status --short`.

`git diff --name-only`:

```text
(empty — new files are untracked)
```

`git status --short` แสดงไฟล์ใหม่ตามขอบเขตนี้และ pre-existing files จากงานก่อนหน้า:

```text
?? SECURITY.md
?? docs/evidence/security-docs-20261217/
?? docs/operations/business-rules-decisions.md
?? docs/operations/uat-plan-20261217.md
?? docs/operations/uat-scripts-20261217.md
?? docs/operations/uat-signoff-template.md
?? docs/security/
```

หมายเหตุ: เนื่องจาก `git diff --name-only` โดยปกติไม่แสดง untracked files จึงใช้ `git status --short` แยกเพื่อระบุไฟล์ใหม่. ไม่ได้ stage ไฟล์.

## Verification
คำสั่ง `npm run verify` รันจริงและ exit 0: lint 0 errors/2 warnings เดิม, typecheck ผ่าน, unit 7,670 passed/5 skipped, privilege inventory 5/5, CSS 561 ไฟล์/0 violations, import closure 788 files, fixture tests 6/6. รายงาน 2 lint warnings เป็น unused eslint-disable ใน integration test เดิม; ไม่แก้.

จำนวนสคริปต์ตรวจจากหัวข้อ `### <ID> —` ในไฟล์: 34 ID; AUTH 6, ADM 5, WORK 4, BLD 3, GUA 3, CAR 3, DUCT 4, PO 3, SITE 3; ไม่พบ ID ซ้ำจากรายการที่ตรวจ.

คำสั่ง git `git diff --name-only` รันจริงและ output ว่าง เพราะไฟล์ที่สร้างใหม่ยังเป็น untracked (ไม่ได้ stage); `git status --short` ยืนยันไฟล์ UAT ใหม่ทั้งหมดอยู่ใน IN SCOPE. มี untracked pre-existing จากงานก่อนหน้า ได้แก่ `SECURITY.md`, `docs/security/`, `docs/evidence/security-docs-20261217/` ซึ่งไม่ได้แก้ในงานนี้. ไม่ได้ stage ไฟล์; ดังนั้น diff gate สำหรับ tracked changes ไม่แสดงพาธ และตรวจขอบเขต untracked ด้วย status แทน.

ไม่รัน UAT จริง/DB test/e2e และไม่ลงนาม. เงื่อนไขที่ยังรอเจ้าของตามรายการด้านบนยังคงเปิด.