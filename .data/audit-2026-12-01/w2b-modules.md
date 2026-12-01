# W2b — schema/module lifecycle

วันที่ตรวจ: 2026-12-01

Commit: ดู hash ล่าสุดใน comment ของงาน Kanban

## ผลลัพธ์

- ลงทะเบียน `core_module_settings` ใน `src/db/schema.ts` ให้ตรงกับ migration `0036_core_module_lifecycle.sql`: `module_id` (PK), `enabled`, `version`, `changed_by`, `updated_at` รวม check constraint ของ module id/version และใช้ table เดียวกันจาก `module-lifecycle.ts` เพื่อลด drift ซ้ำซ้อน
- เพิ่ม `src/db/core-module-settings-schema.test.ts` ตรวจทั้ง definition ใน migration และ metadata ของ Drizzle (ชื่อคอลัมน์, nullable, primary key, default)
- แก้ทะเบียนโมดูลให้ `duct-rental` เป็นหมายเลข 6 ส่วน `po-tracking` คงหมายเลข 5: ลำดับเดิม 1 งาน, 2 อาคาร, 3 เงินประกัน, 4 จองรถ, 5 PO เป็นลำดับของโมดูลที่เปิดใช้งานอยู่ จึงไม่ย้ายหมายเลขของ PO เพื่อแก้ข้อมูลซ้ำ และใช้หมายเลขถัดไป 6 สำหรับโมดูลเช่าท่อที่เดิมถูกกำหนดซ้ำโดยไม่พบการใช้งานเป็น foreign key/สิทธิ์/เส้นทาง
- เพิ่ม invariant ใน `defineModuleRegistry` และ regression test ให้ id, href และ number ไม่ซ้ำกัน
- เพิ่มสถานะกลาง `ModuleUnavailable` โดยใช้ CSS/class เดิมของ core utility state และให้ platform layout แสดงเมื่อโมดูลที่ร้องขอยังไม่เปิด (`duct-rental`, `permission-out`, `site-facility`) แยกจาก `AccessDenied`; ข้อความระบุชัดว่า “ยังไม่เปิดใช้งาน”, ไม่ใช่ “ยังไม่มีสิทธิ์”, ให้ติดต่อผู้ดูแลระบบ และกลับหน้าภาพรวมได้

## Migration / owner command

ไม่มี migration ใหม่และไม่มีคำสั่ง apply ที่ต้องให้ owner รัน: หมายเลขโมดูลอยู่ใน manifest ไม่ใช่คอลัมน์ฐานข้อมูล และ schema lifecycle มีอยู่แล้วใน migration 0036 การเปลี่ยนแปลงนี้ไม่ UPDATE/DELETE ตารางใด ๆ และไม่แตะ `audit_logs` หรือ `pout_*`.

## Verification จริง

- `npx vitest run src/db/core-module-settings-schema.test.ts src/lib/module-registry.test.ts src/components/access-denied.test.tsx --reporter=dot` — exit 0, 3 files / 6 tests ผ่าน
- `npm run verify` — exit 0; 235 test files, 7,535 passed, 1 skipped; CSS 0 violations; import closure ผ่าน
- `npm run build` — exit 0; Next.js compile/typecheck/static generation ผ่าน
- `npx tsc --noEmit --pretty false` — exit 0
- lint มี warning เดิม 3 รายการใน `src/components/admin-user-list.tsx` (unused eslint-disable) ไม่ใช่ error
- build มี warning เดิม 3 รายการเรื่อง dynamic filesystem tracing ใน `src/lib/guarantee-storage.ts`

## ขอบเขตไฟล์

ไฟล์ W2b ที่แก้: `src/db/schema.ts`, `src/db/core-module-settings-schema.test.ts`, `src/lib/module-lifecycle.ts`, `src/lib/access.ts`, `src/lib/module-contract.ts`, `src/lib/module-contract.test.ts`, `src/lib/module-registry.test.ts`, `src/modules/duct-rental/manifest.ts`, `src/components/access-denied.tsx`, `src/components/access-denied.test.tsx`, `src/app/(platform)/layout.tsx`, และรายงานนี้

ไฟล์อื่นที่แสดงใน `git status` เป็นงานก่อนหน้าที่มีอยู่แล้วใน working tree และไม่ได้รวมใน W2b
