# W2a — Scope/locality ของสิทธิ์

วันที่: 2026-12-01

## ข้อสรุป

### 1. OWN scope ของ buildings: ไม่รองรับ (deny ชัดเจน)

ตรวจ schema จริงที่ `src/db/schema.ts:156-172` พบว่า `buildings` มี `owner_team_id` และ audit fields (`created_by`/`updated_by` จาก `timestamps`) แต่ไม่มี canonical `owner_id` ที่หมายถึงเจ้าของบุคคลของอาคาร ขณะที่ `isAuthorized()` นิยาม `OWN` เป็น `resource.ownerId === subject.userId` (`src/lib/authorization.ts:48-52`) และ query อาคารใช้ team ownership (`src/lib/permission-building-server.ts:50-52`). จึงไม่แต่ง predicate จาก `created_by` หรือแปลง team owner เป็นบุคคล

- คง `building.record.read.allowedScopes` เป็น `TEAM`, `SELECTED_TEAMS`, `ALL` ที่ `src/lib/capabilities.ts:41` (ไม่มีข้อความอ้างว่า buildings รองรับ OWN)
- เพิ่ม `BuildingScopeError` และ guard ใน `readScope()` (`src/lib/permission-building-server.ts:46-63`) เมื่อพบ OWN: throw code `BUILDING_OWN_SCOPE_UNSUPPORTED`, status 403 แทนการคืน `undefined` แล้วกลายเป็นรายการว่าง
- ครอบคลุม unit matrix `TEAM`, `SELECTED_TEAMS`, `ALL` และกรณี `OWN` ใน `src/lib/permission-building-server.test.ts:60-79`

### 2. `/notifications`: บังคับ capability ที่ server/data layer

ตรวจ role mapping จาก `supabase/migrations/0002_platform_foundation.sql:150-183`: `notification.inbox.read` และ `notification.inbox.update` ถูก grant ให้ `platform_admin`, `viewer` (ผ่าน read), `operations_manager`, `permission_specialist`, และ `sales_operator`; จึงไม่ต้องเพิ่ม migration/grant ใหม่ก่อนบังคับ

- `src/lib/notification-inbox.ts:8-39` ตรวจ `notification.inbox.read` ด้วย recipient-owned resource (`ownerId: access.userId`) ก่อน query และคืน state `denied` โดยไม่ query เมื่อไม่มีสิทธิ์
- `canUpdate` สะท้อน `notification.inbox.update`; server action `src/app/(platform)/notification-actions.ts:9-20` ตรวจ capability เดียวกันก่อน mutation
- test `src/lib/notification-inbox.test.ts:15-38` พิสูจน์ denied state/no query และ OWN read grant พร้อมยืนยัน update ที่ไม่มี grant ถูกปฏิเสธ

## คำสั่งและผลจริง

- `npx vitest run src/lib/permission-building-server.test.ts src/lib/notification-inbox.test.ts --reporter=dot` — exit 0; 2 files, 8 tests passed
- `npm run verify` — exit 0; lint 0 errors (มี warning เดิม 3 รายการใน `src/components/admin-user-list.tsx`), typecheck ผ่าน, 233 files / 7,533 passed / 1 skipped, CSS 0 violations, import closure 732 files OK, contract tests 6 passed
- `npm run build` — exit 0; Next.js 16.4.6 compiled, TypeScript ผ่าน, static pages 25/25; มีคำเตือนเดิมเรื่อง dynamic filesystem tracing ใน `src/lib/guarantee-storage.ts:51,54,135`

## ความเสี่ยง/ข้อจำกัด

- อาคารที่มี grant OWN จากข้อมูลเก่าหรือข้อมูลผิดรูปจะถูกปฏิเสธด้วย error code ที่อ่านได้ แทนการแสดงรายการว่าง; ต้องกำหนด canonical `owner_id` และ migration/semantics แยกต่างหาก หาก business ต้องการ OWN จริง
- `/notifications` เป็น server-rendered page จึงใช้ denied state ไม่ใช่ HTTP API 403; mutation action ปฏิเสธด้วยข้อความสิทธิ์ไม่เพียงพอ และทุก query ยังกรอง `recipient_id` ของผู้ใช้ปัจจุบัน
- ไม่ได้ล็อกอินหรือทดสอบ runtime ด้วยบัญชี `audit-*` ตามข้อกำหนด และไม่ได้ start/stop/restart dev server หรือแก้ `.env.local`
