# หลักฐานแก้ชุดทดสอบ PostgreSQL — 2026-12-16

## ผลสรุป

ชุดทดสอบที่กำหนดใน AC รันจริงบน PostgreSQL loopback โดยใช้เฉพาะฐานทดสอบที่อนุญาต ไม่มีการ init cluster ใหม่, หยุด server, ลบฐาน staging หรือแตะ `permission_superapp_staging_20261104_1157` / `permission_superapp_dev`.

## Root cause ที่พิสูจน์ได้

1. `scripts/car-booking-test-db.mjs` เดิมใช้ `DATABASE_URL` (`permission_core_app`) เป็นทั้ง migration/operator และ test connection ทั้งที่ role นี้ไม่มี `CREATE` บน schema `public` และไม่มีสิทธิ์ตาราง car ในฐานทดสอบ: read-only probe ยืนยัน `current_user=permission_core_app`, `schema_create=false`, `table_select=false`; migration จึงล้ม SQLSTATE `42501` และ suite ต่อด้วย `permission denied`/RLS errors.
2. หลัง schema ถูกสร้างโดย owner อื่น `permission_core_app` ยังไม่มี membership ไป `car_booking_test_runtime`; `SET LOCAL ROLE car_booking_test_runtime` จึงล้ม SQLSTATE `42501` (`permission denied to set role`).
3. fixture car ถูก reuse โดยไม่ reset rows และ state tables หลังการรันก่อนหน้า ทำให้ unique employee codes และ OSP lease/settings/seed roles ค้างอยู่; reset แบบจำกัดเฉพาะฐาน car test และ seed เฉพาะข้อมูลสังเคราะห์ที่ suite ต้องใช้แก้ได้.
4. `test:position-scope` เดิมเป็น Vitest ตรง ๆ จึงไม่ bootstrap/migrate ฐานและไม่เปิด `PARITY_INTEGRATION`; เปลี่ยนให้ wrapper ทำ bootstrap + migration + test.
5. permission-out fixture ใช้ migration 0092 ที่อ้าง role `permission_car_booking_runtime` แต่ migration ใน scope ไม่ได้สร้าง roleนั้น (SQLSTATE `42704`). เพิ่ม role bootstrap เฉพาะ test operator และตั้ง `AUDIT_HASH_SECRET` สังเคราะห์สำหรับ audit-chain test; ไม่แก้ migration ตามข้อจำกัดงาน.

## คำสั่งและผลจริง

| คำสั่ง | ผล | ตัวเลข |
|---|---:|---|
| `npm run test:car:schema` | 0 | 10 passed, 0 failed |
| `npm run test:car:import` | 0 | 10 passed, 0 failed |
| `npm run test:car:services` | 0 | 17 passed, 0 failed |
| `npm run test:position-scope` | 0 | 3 passed, 0 failed |
| `npm run test:admin-delete:db` | 0 | 10 passed, 0 failed; privilege inventory PASS |
| `npm run test:permission-out:db` | 0 | 10 passed, 1 skipped, 0 failed |
| `npm run verify` | 0 | unit 7,669 passed, 5 skipped; 251 files passed + 1 skipped; lint/typecheck/CSS/import closure ผ่าน |
| `git diff --name-only` | 0 | รายการตรงกับด้านล่าง (ไม่มี commit/push) |

หมายเหตุ: output ของ migration มี NOTICE จาก `CREATE ... IF NOT EXISTS`/`DROP ... IF EXISTS` ตามปกติ ไม่ใช่ failure; ไม่มี `permission denied` ในผลสุดท้ายของ car services.

## ไฟล์ที่แก้ตาม `git diff --name-only`

- `scripts/car-booking-import.test.mjs`
- `scripts/car-booking-schema.test.mjs`
- `scripts/car-booking-test-db.mjs`
- `scripts/permission-out-test-db.mjs`
- `scripts/position-scope-test-db.mjs`
- `src/lib/car-booking-report-service.ts`
- `src/lib/car-booking-service.integration.test.ts`
- `src/modules/permission-out/service.integration.test.ts`

`git diff --name-only` ล่าสุดให้รายการ canonical 10 ไฟล์ด้านบนรวม `package.json` และ `scripts/admin-delete-test-db.mjs` (ทั้งหมด 10 ไฟล์):

```text
package.json
scripts/admin-delete-test-db.mjs
scripts/car-booking-import.test.mjs
scripts/car-booking-schema.test.mjs
scripts/car-booking-test-db.mjs
scripts/permission-out-test-db.mjs
scripts/position-scope-test-db.mjs
src/lib/car-booking-report-service.ts
src/lib/car-booking-service.integration.test.ts
src/modules/permission-out/service.integration.test.ts
```

ไฟล์หลักฐานนี้เป็น untracked artifact ที่สร้างตาม acceptance และจึงไม่แสดงใน `git diff --name-only` จนกว่าจะถูก add โดยผู้ดูแล; ไม่มี commit/push.

## การแก้หลัก

- migration/operator car ใช้ `DATABASE_URL_MIGRATE` ไปยังฐานทดสอบที่ allowlist; runtime assertions ใช้ app role และ `SET LOCAL ROLE` ตามเจตนา RLS.
- สร้าง/ตรวจ role runtime แบบ `NOLOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`; grant membership/privilege เฉพาะ fixture path.
- reset เฉพาะ public tables ของ `permission_next_car_booking_test` แล้ว seed settings, OSP state, roles และ permissions สังเคราะห์ที่ suite ต้องใช้.
- แยก elevated fixture connection กับ runtime connection ใน car service/schema/import integration tests.
- แก้ cursor encoding ให้รองรับ PostgreSQL timestamp ที่คืนเป็น string หรือ Date.
- ใช้ fixture operator cleanup ลบ membership car runtime ก่อน admin privilege inventory เพื่อไม่ให้เกิด global role drift ใน gate.

## ข้อจำกัด / defect ที่ยังไม่แก้

- ไม่แก้ `supabase/migrations/**` ตามข้อกำหนด; role ที่ migration 0092 อ้างถึงถูก bootstrap ใน test runner เท่านั้น.
- ไม่ได้รัน browser/E2E หรือฐาน staging จริง เพราะอยู่นอก scope.
- QA ต้องตรวจอิสระตามการ์ดแยก; รายงานนี้เป็นหลักฐาน implementation ไม่ใช่การอนุมัติสุดท้าย.
