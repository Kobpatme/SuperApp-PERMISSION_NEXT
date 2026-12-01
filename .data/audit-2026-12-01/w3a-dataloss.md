# W3a — ป้องกัน draft หายและ destructive action (N05/F27/F20)

วันที่ตรวจ: 2026-12-01
ขอบเขต: quotation draft/transition และ Site Facility detail dialog เท่านั้น

## N05 — Quotation validation fail ล้าง draft

**หลักฐานก่อนแก้**

- UX runtime ยืนยันว่า submit ใบเสนอราคาที่ `customer=UXAUDIT-validation-repro`, `customerFloor=UXAUDIT-invalid`, `wmFloor=1` แล้วเกิดข้อความ “ชั้นอาคารไม่ถูกต้อง” แต่ค่าที่กรอกใน customer และ floor หาย (`ux2-n05-validation-before.png` / `ux2-n05-validation-after.png`, อ้างอิง `ux-authenticated.md` §N05)
- โค้ดเดิมใช้ uncontrolled inputs (`defaultValue`) และ action state คืนเพียงข้อความรวม จึงไม่มี field error หรือ state สำหรับคืนค่าหลัง React action reset form

**การแก้และหลักฐานหลังแก้**

- `QuotationForm` ใช้ `draft` state เป็น controlled values สำหรับทุกช่อง รวม policy/notes จึงไม่ reset เป็นค่าว่างเมื่อ action validation fail
- `saveQuotationAction` คืน `fieldErrors` จาก Zod path และผูก error กับ `FormField`; กรณี “ชั้นอาคารไม่ถูกต้อง” ระบุ `customerFloor`/`wmFloor` จากค่าที่ parse ไม่ผ่าน
- ไม่ navigate เมื่อ `state.ok === false`; navigation ยังเกิดเฉพาะ successful save
- Regression test: `src/modules/w3a-dataloss.test.ts` กรณี “keeps quotation draft values controlled while showing server field errors” และ full unit suite ผ่าน

## F27 — ยกเลิก quotation ต้องยืนยันก่อน mutation

**หลักฐานก่อนแก้**

- UX runtime ยืนยันว่ากด “ยกเลิกใบเสนอราคา” ครั้งเดียวเปลี่ยน draft → cancelled โดยไม่มี confirm (`ux2-f27-own-quotation-draft.png` / `ux2-f27-cancelled-one-click.png`, อ้างอิง `ux-authenticated.md` ตาราง F27)

**การแก้และหลักฐานหลังแก้**

- ปุ่มเริ่มต้นเป็น `variant="danger"` และเปิด `ConfirmDialog` กลางเดิม ไม่ส่ง `target=cancelled` จนกว่าจะยืนยัน
- Dialog ระบุผลกระทบภาษาไทยว่า “การยกเลิกกู้คืนไม่ได้” และต้องสร้างใบเสนอราคาใหม่; ยกเลิก dialog ไม่เรียก submit/mutation
- Regression test: `src/modules/w3a-dataloss.test.ts` กรณี “requires confirmation before quotation cancellation mutation”; existing `ux-confirm-dialog.test.ts` ยืนยันการใช้ ConfirmDialog กลาง

## F20 — Site Facility dialog ปิดเอง และ dirty guard

**หลักฐานก่อนแก้**

- UX runtime จับ event `added → close → removed` หลังเปิด Site dialog ก่อนแก้ไขหรือกด Esc (`ux3-r4-f20.json`, `ux3-r4-f20-auto-close.png`, อ้างอิง `ux-authenticated.md` ตาราง F20)
- root cause ใน cleanup ของ `SiteDetail` เรียก `element.close()` ทำให้ Strict Mode effect cleanup ปิด dialog ระหว่างรอบ effect

**การแก้และหลักฐานหลังแก้**

- ลบการเรียก `element.close()` จาก data-loading effect cleanup; cleanup ยกเลิก async update และคืน focus เท่านั้น จึงไม่ปิด dialog ที่ยัง mount อยู่หลัง render/effect รอบถัดไป
- `Esc` และปุ่มปิดใช้ `requestClose`; ถ้ามี draft จะเปิด `ConfirmDialog` กลางเดิมแทนการปิดทันที
- dirty state ถูกตั้งจากการเปลี่ยน form และ reset หลัง save สำเร็จ; dialog อธิบายว่าข้อมูลที่ยังไม่บันทึกจะต้องกรอกใหม่หากทิ้ง
- Regression test: `src/modules/w3a-dataloss.test.ts` ครอบคลุม no-self-close และ dirty guard contract; `workspace-ux.behavior.test.tsx` และ full suite ผ่าน

## Verification

- `npm test -- --run src/modules/w3a-dataloss.test.ts` → exit 0, 4 tests passed
- `npm run verify` → exit 0; 239 test files, 7,548 passed, 1 skipped; CSS/import gates ผ่าน
- `npm run build` → exit 0; production build compiled and generated 25 static pages
- Build มีคำเตือนเดิมจาก dynamic filesystem tracing ใน `src/lib/guarantee-storage.ts` (ไม่เกี่ยวกับ W3a)
