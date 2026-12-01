# ADR: Duct Rental identity ข้ามฐานข้อมูล

- **สถานะ:** Park เพื่อแก้อาการโดยไม่เปลี่ยนสถาปัตยกรรม
- **วันที่:** 2026-12-01
- **ขอบเขต:** การแสดงผล shell และการตอบ API เมื่อบัญชี Core ไม่มี identity ใน Duct pool

## บริบท
Core เปิดโมดูลได้จากสิทธิ์ในฐานข้อมูลหลัก แต่ Duct runtime ตรวจ `duct_rental_has_entry()` ใน pool แยก หากไม่มี entry ผู้ใช้เดิมจะเห็น shell แล้วกดคำสั่งที่ได้ 403 ทำให้สถานะสับสนและเกิดคำขอซ้ำโดยไม่จำเป็น รอบนี้ห้ามย้ายฐานข้อมูลและห้ามทำ identity sync ตามการตัดสินใจเชิงออกแบบของ MaxWell

## ทางเลือก

| ทางเลือก | ข้อดี | ข้อเสีย / ต้นทุน |
|---|---|---|
| **(a) แยก DB + identity sync** | แยกขอบเขตความเสี่ยงและสิทธิ์ได้ชัด, Duct scale/maintenance อิสระ | ต้องกำหนด source of truth, sync/retry/deprovision, monitoring และแก้ race/ความสอดคล้องของ identity; ต้นทุนพัฒนาและปฏิบัติการสูง |
| **(b) ย้ายเข้า DB หลัก** | identity เดียว, transaction และสิทธิ์อ่านง่าย, ลด cross-DB failure | migration ใหญ่, coupling สูงขึ้น, ต้องทบทวน RLS/role/backup/rollback และอาจกระทบ parity ของ Duct |
| **(c) Park (เลือก)** | เปลี่ยนน้อยและย้อนกลับง่าย; ไม่แตะข้อมูลหรือสถาปัตยกรรม; ให้ผู้ใช้เห็นสถานะจริงก่อนกด | ผู้ใช้ที่ไม่มี entry ยังใช้งานไม่ได้ และผู้ดูแลต้องเปิด identity แยก; มี query ตรวจเพิ่มก่อน render และใน transaction |

## การตัดสินใจ
เลือก **(c) Park** ชั่วคราว: ตรวจ identity ใน Duct pool ก่อน render หน้า shell/tracking; หากไม่มีให้แสดง “ยังไม่เปิดใช้งานสำหรับคุณ กรุณาติดต่อผู้ดูแลระบบ” และไม่ render controls ของ workflow. API ใช้ error code `DUCT_IDENTITY_MISSING` พร้อม HTTP 403 เพื่อแยกจาก permission denial ทั่วไป ส่วนการตรวจล้มเหลวของระบบยังคงเป็น server error ตามชั้นที่เกี่ยวข้อง

การเรียกตรวจเป็น read-only (`set_config` เฉพาะ transaction-local และ `duct_rental_has_entry()`); ไม่มีการ insert/update/delete และไม่มี identity synchronization

## เงื่อนไขทบทวน
MaxWell ควรเลือก (a) หรือ (b) เมื่อมี owner ของ identity, SLA การ sync/deprovision, แผน migration/rollback และหลักฐานปริมาณผู้ใช้/การเชื่อมต่อที่คุ้มต้นทุนแล้ว
