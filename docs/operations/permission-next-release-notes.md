# Release notes — Permission Next (รอบ Audit + Duct cutover)

อัปเดตล่าสุด: 2026-12-04 · branch `codex/system-improvements-round-1` (ยังไม่ push)

## สรุปสิ่งที่มีผลกับผู้ใช้งาน

| ด้าน | สิ่งที่เปลี่ยน |
|---|---|
| ความปลอดภัย | อัปเกรด Next 16.4.6 / zod 4.6.7 — `npm audit --omit=dev` = 0 |
| สิทธิ์/ขอบเขต | แก้ scope guard ของ building (OWN), notifications ตรวจสิทธิ์โมดูล, schema drift, หมายเลขโมดูลซ้ำ |
| Duct Rental | 403/503 แยกชัด, datasets 404, audit fail-closed, identity mapping |
| Quotation | draft/confirm, ถ้อยคำรวมศูนย์ (guarantee/quotation) ตาม glossary |
| Admin UI | list→drawer, ต้องมี review diff ก่อนอนุมัติ |
| Duct บน DB หลัก | Duct อ่าน/เขียนบน DB เดียวกับ Core ได้แล้ว (flags default `legacy`) |

## P2 ที่ยอมรับแล้ว (ต้องรู้ก่อน go-live)

**1) `duct_audit_boundary` ไม่ถูกบังคับที่ชั้น DB แล้ว**
- policy นี้เป็น **restrictive** และ `TO duct_rental_runtime` บังคับ `module_id='duct-rental'`
- หลัง cutover การเขียน Duct เกิดในนาม Core runtime (`permission_core_app`) จึงไม่ถูก policy นี้บังคับ
- เหตุผลที่เลือกทางนี้: `duct_rental_runtime` **ไม่มี SELECT บน `audit_logs`** ทำให้ `SET ROLE` แล้วคำนวณ hash chain ไม่ได้ (ทางเลือกอื่นคือให้ SELECT ทั้งตาราง = แย่กว่า)
- ตัวคุมที่เหลือ: `audit_insert_authenticated` บังคับ `actor_id = app.user_id` และ **module ถูกกำหนดฝั่ง server ไม่รับจาก client**
- ทางแก้ระยะยาว (ต้องอนุมัติแยก): แยก audit writer service หรือทำ DB-enforced module boundary
- อ้างอิง: `.data/duct-migration/rv11-optionA-review.md`

**2) RLS/สิทธิ์ของ Duct หลัง `0096`**
- `permission_core_app` มี SELECT/INSERT/UPDATE บนตาราง Duct ตาม ACL ของ duct role · **ไม่มี DELETE** · ไม่ได้เป็น owner · ไม่มี BYPASSRLS
- ไม่มี membership `duct_rental_runtime` แล้ว (กัน restrictive policy รั่วเข้า Core)

## Migration ที่ต้อง apply ตามลำดับ

`0094` (duct runtime membership — ประวัติ) → `0095` (membership แบบ INHERIT FALSE) → `0096` (ถอน membership + direct grants; **ตัวแก้ P0**)

## Definition of Done ที่ผ่านแล้ว

- `npm run verify` exit 0 · `npm run build` exit 0 · lint 0 warning · audit 0 vuln
- UAT: N05 PASS, F20 PASS (dialog ไม่ปิดเอง + dirty guard), F27 PASS (สร้าง+ยกเลิก quotation พร้อม confirm)
- RV11 security review: PASS-WITH-NOTES, P0/P1 = 0
- Fixture/บัญชีทดสอบถูกเก็บกวาดแล้ว (session 0, บัญชี inactive, ไม่มีข้อมูล UAT ค้าง)

## ยังค้างก่อน go-live

ดู `docs/operations/duct-rental-cutover-runbook.md` — ต้องมี target จริงก่อนเริ่มข้อ 0
