# W3c — Navigation state evidence

## ผลลัพธ์

ปรับ navigation ให้ URL เป็น source of truth สำหรับรายการ → detail → กลับ โดยไม่ใช้ full reload และรักษา browser Back/Forward ตาม native history (`router.push` ตอนเปิด, `replaceState`/`router.replace` เฉพาะ sync state ที่ไม่สร้าง loop)

| ข้อ | การแก้ไข | Pattern Stock / ความต่าง | หลักฐานทดสอบ |
|---|---|---|---|
| F03 Work | `/work?record=<taskId>` อ่าน `record` จาก `searchParams` และ render `WorkTaskDetail` ของงานจริง พร้อมลิงก์กลับ `/work` | ใช้แนวคิดเดียวกับ Stock: id อยู่ใน URL; ต่างตรง Work ใช้ server-rendered detail จาก read model ไม่ใช่ dialog fetch | `npm test -- --exclude "**/*.integration.test.ts"` ผ่าน; `typecheck`/build ผ่าน |
| F08 Admin | คลิกผู้ใช้เขียน `userId` ลง query; deep link `/admin/users?userId=<id>` เปิด Drawer ตั้งแต่ initial render; ปิดแล้วลบเฉพาะ `userId` โดย preserve query อื่น | เหมือน Stock ตรง selected id เป็น URL state; ต่างตรง Admin drawer เป็น form ที่ server-provided access data | `src/components/admin-user-list.test.tsx`: 29 tests ผ่าน; full unit gate ผ่าน |
| F10 Buildings | คง `view`, filter, cursor/page และ `buildingId` ผ่าน `building-map-url`; เพิ่ม `returnFocusRef` ให้ปิด drawer กลับ focus card เดิม | ใช้ pattern URL sync + popstate ของ Stock; ต่างตรง Buildings มี map/list และ cursor pagination | `buildings-workspace.behavior.test.tsx` ผ่าน; full unit gate ผ่าน |
| F14 Guarantees | filter/view/sort/page ถูก hydrate และ sync กับ query (`q,status,owner,area,view,sort,page`); detail link carries encoded `returnTo`, direct detail มีทางกลับที่ปลอดภัย | ใช้ URL source-of-truth แบบ Stock; ต่างตรง Guarantees เป็น full detail route และ server-side list paging | `deposit-workspace.test.tsx` ผ่าน; full unit gate ผ่าน |
| F23 Permission Out / Duct | Permission Out project links ส่ง `q/page/returnTo`; detail มีลิงก์กลับ; Duct list เก็บ `detail` + filters + offset ใน URL และเปิด modal จาก deep link ได้ | เหมือน Stock ตรง selected/detail state อยู่ใน URL; ต่างตรงสองโมดูลใช้ API list ของตัวเองและรักษา filter schema เดิม | `request-list-ux.test.ts` และ Permission Out tests ผ่าน; full unit gate ผ่าน |

## คำสั่งและผลลัพธ์จริง

- `npm run lint` — exit 0 (มี warning เดิม 3 รายการเรื่อง unused eslint-disable ใน `admin-user-list.tsx`)
- `npm run typecheck` — exit 0
- `npm test -- --exclude "**/*.integration.test.ts"` — exit 0; 240 files, 7,560 passed, 1 skipped
- `npm run check:css` — exit 0; 548 files, 0 violations
- `npm run check:imports` — exit 0; 772 files checked
- `node --test scripts/check-import-closure.test.mjs` — exit 0; 6 passed
- `npm run verify` — exit 0
- `npm run build` — exit 0; Next.js 16.4.6 compiled and generated all routes

Build มี 3 warnings เดิมจาก dynamic filesystem tracing ใน `src/lib/guarantee-storage.ts`; ไม่ใช่ error และไม่เกี่ยวกับ navigation change

## Changed files

- `src/app/(platform)/work/page.tsx`
- `src/features/work/screens/org-overview.tsx`
- `src/components/admin-user-list.tsx`
- `src/app/(platform)/buildings/buildings-workspace.tsx`
- `src/features/guarantees/deposit-workspace.tsx`
- `src/app/(platform)/guarantees/[id]/page.tsx`
- `src/modules/permission-out/workspace.tsx`
- `src/modules/duct-rental/components/request-list.tsx`
