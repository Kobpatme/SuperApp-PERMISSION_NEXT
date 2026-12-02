# Phase 3a-fix — runtime-vs-migrate guard บน Duct main pool

วันที่ตรวจสอบ: 2026-12-02

## สรุป

แก้ RV8 P1 ที่เส้นทาง `main` ของ Duct Rental เรียก `getDb()` โดยไม่ตรวจ credential ก่อนสร้าง/ใช้ pool แล้ว โดยรวม invariant ไว้ที่ `assertDuctRentalRuntimeCredential()` ใน `src/modules/duct-rental/server/db.ts` และเรียกผ่าน `resolveDuctRentalPoolUrl()` สำหรับ runtime pool ทุกประเภท:

- runtime URL ต้องมีค่า
- runtime URL ต้องไม่เท่ากับ `DATABASE_URL_MIGRATE`
- `DATABASE_URL_MIGRATE` ไม่ถูกใช้เป็น fallback หรือ alias
- ถ้าไม่ผ่าน จะ throw ก่อนเรียก `getDb()` หรือสร้าง Duct pool; ไม่มี fallback เงียบไป legacy

ทั้ง `getDuctRentalReadDb()` และ `getDuctRentalWriteDb()` เรียก `resolveDuctRentalPoolUrl("main")` ก่อน `getDb()` เมื่อเลือก `main` ส่วน identity path ใช้ `getDuctRentalReadDb()` จึงได้รับ guard เดียวกัน

## Regression coverage

เพิ่มใน `src/modules/duct-rental/tests/pool-adapter.test.ts`:

1. `DUCT_RENTAL_READ_SOURCE=main` และ `DATABASE_URL === DATABASE_URL_MIGRATE` → throw ก่อนสร้าง read pool
2. `DUCT_RENTAL_WRITE_TARGET=main` และค่าเดียวกัน → throw ก่อนสร้าง write pool
3. identity path ผ่าน main และค่าเดียวกัน → reject ด้วย guard เดียวกัน
4. `DATABASE_URL` ต่างจาก migrate URL → main read/write pool สร้างได้
5. ไม่ตั้ง rollout flags → ค่าเริ่มต้นยังเป็น legacy และ dual-write ปิดอยู่ (existing regression)

## Verification

คำสั่งทั้งหมดรันจาก repository root และไม่มีการสลับ flags, แก้ `.env.local`, restart server, DDL/DML หรือ push:

- `npm test -- --run src/modules/duct-rental/tests/pool-adapter.test.ts` — exit 0; 11 tests passed
- `npm run lint` — exit 0; 0 warnings
- `npm run typecheck` — exit 0
- `npm run verify` — exit 0; 244 test files, 7598 passed, 1 skipped; CSS/import gates ผ่าน
- `npm run build` — exit 0; Next production build สำเร็จ

เอกสาร `DEPLOY.md` ระบุ invariant และจุด enforce ในโค้ดแล้ว
