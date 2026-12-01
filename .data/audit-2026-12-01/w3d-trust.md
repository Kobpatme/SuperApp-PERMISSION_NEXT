# W3d — ความน่าเชื่อถือของตัวเลขและ partial failure

สถานะเอกสารนี้อ้างอิง source code ปัจจุบันและผลคำสั่งที่รันจริงใน working tree ของ W3d

## สิ่งที่แก้

| Finding | ผลลัพธ์ |
|---|---|
| F06 | คิวคำขอสิทธิ์ query เฉพาะ `pending` ด้วย server paging ครั้งละ 50, มี `count(*)` แยกเพื่อแสดงจำนวนจริง และมีลิงก์ก่อนหน้า/ถัดไป ไม่ใช้ recent 50 เป็นยอดรวม |
| F09 | Work report ใช้ `readWorkReportSummary` กับ predicate เดียวกับ read scope; regression เดิมของ `work-report-server`/`work-overview` ยังคงผ่าน และไม่เพิ่มการคำนวณ KPI ใหม่ |
| F12 | Guarantees list summary เพิ่ม `onServiceCount`/`offServicePendingCount` จาก query scope เดียวกับ rows; On Service UI ใช้ค่าจาก `remotePage` เมื่อเป็น server list และไม่แสดงค่าท้องถิ่นแทน silently เมื่อกำลังโหลด/ข้อมูลถูกตัด |
| F13 | เพิ่ม `refundProcessCount` ใน read summary จาก workflow predicate เดียวกับตาราง; UI ระบุว่าเป็นฐานเดียวกับรายการตามตัวกรอง ไม่ผสม remote/local คนละชุด และไม่แก้สูตรเงิน/ภาษี/การปัดเศษ |
| F18 | Car Booking เปลี่ยน aggregate `Promise.all` เป็น `Promise.allSettled`; รถ, booking, calendar และ settings อัปเดตแยก resource เก็บข้อมูลเดิมไว้เมื่อ resource ใดล้ม และแจ้ง “บางส่วนของข้อมูลรถไม่พร้อมใช้งาน” |
| F21 | Duct tracking แยก `error`/loading/unknown ออกจากค่าจริง: metric แสดง `ไม่พร้อม` เมื่อ error และ `—` เมื่อยังไม่มีผล ไม่แปลงเป็น `0`; ค่า `0` จะแสดงเฉพาะเมื่อ API สำเร็จและส่ง 0 จริง |
| F24 | Site Facility แยก request ตารางและ map; ตารางที่สำเร็จยัง render ต่อเมื่อ map ล้ม และ map มี ErrorState/retry แยกตาม DS-3 |

## ที่มาและกฎธุรกิจ

- ตัวเลข server-side ของ Guarantees ถูกเพิ่มใน `readSummary` และใช้ `depositWorkflowSql`/scope เดียวกับ rows; ไม่มีการเปลี่ยนสูตรเงิน คืนเงิน ภาษี หรือ KPI
- เมื่อข้อมูลมีขอบเขตจำกัด/กำลังโหลด/อ่านไม่ได้ UI ใช้สถานะ `—`, `ไม่พร้อม` หรือข้อความ partial แทน `0`
- ไม่พบข้อขัดแย้งของนิยามเงินหรือ KPI ที่ต้อง block งานนี้

## ข้อที่ต้องตัดสินใจเชิงธุรกิจ

ไม่มี decision ที่ต้องขอเพื่อ merge งานนี้ งานนี้เลือกใช้ source-of-truth เดียวตามนิยามเดิมของโค้ด: authorized query scope + workflow predicate เดิม

## Verification

- `npm test -- --run src/lib/deposit-list-server.test.ts src/lib/work-overview.test.ts src/lib/guarantee-view-model.test.ts src/modules/site-facility/split-contract.test.ts src/modules/car-booking/car-booking-unified.test.tsx src/modules/duct-rental/tests/tracking-ux.test.tsx` — exit 0 (22 tests; Vitest reported 4 existing matching files)
- `npm run typecheck` — exit 0
- `npm run lint` — exit 0 (3 pre-existing unused eslint-disable warnings in `src/components/admin-user-list.tsx`, no errors)
- `npm run verify` — exit 0 (lint 0 errors/3 existing warnings; typecheck; 240 files / 7,560 passed, 1 skipped; CSS 548 files/0 violations; imports 772 files; closure tests 6/6)
- `npm run build` — exit 0 (Next.js 16.4.6; 25 static pages generated; 3 pre-existing dynamic-filesystem tracing warnings)
