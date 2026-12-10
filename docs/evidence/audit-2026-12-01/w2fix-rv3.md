# W2 RV3 fix — OWN building denial and audit-chain fallback

วันที่: 2026-12-01
Finding: RV3 (`t_100f46f5`), P1/P2

## P1 — `BUILDING_OWN_SCOPE_UNSUPPORTED`

### หลักฐานก่อนแก้

- `listPermissionBuildings()` เรียก `readScope(access)` ก่อน `try` จึงปล่อย `BuildingScopeError` หลุดจาก server-rendering path ของ `/buildings` และ `/buildings/map`.
- API `/api/buildings/list` แยกเพียง `AuthorizationError` และ `BUILDING_FORBIDDEN`; OWN จึงถูกตอบเป็น `503 BUILDINGS_UNAVAILABLE`.
- ไม่มี regression test ที่สร้าง `BuildingScopeError` จริงสำหรับ API หรือ page/map.

### การแก้และหลักฐานหลังแก้

- ย้าย `readScope(access)` เข้า `try` และ rethrow เฉพาะ `BuildingScopeError`; database/availability failures ยังเป็น `unavailable` แยกต่างหาก.
- API จับ `error instanceof BuildingScopeError` และตอบ `403` ด้วย code `BUILDING_OWN_SCOPE_UNSUPPORTED` และข้อความกลางภาษาไทยที่ไม่เปิดเผยข้อมูล.
- `/buildings` และ `/buildings/map` จับเฉพาะ `BuildingScopeError` แล้ว render `AccessDenied`; error ชนิดอื่นยังไม่ถูกแปลงเป็น 403 แบบกว้าง.
- เพิ่ม regression tests สำหรับ list helper, API route, page และ map path. OWN path ไม่คืน `items: []` เป็น `ready` และไม่ throw ระหว่าง render.

## P2 — audit log chain integrity

### หลักฐานก่อนแก้

- `writeAuditLog()` มี direct insert fallback เมื่อ adapter ไม่มี `transaction`; row ดังกล่าวไม่มี `sequence`/`prevHash` และไม่ผ่าน chain lock/insert helper.
- `writeAuditLogDurably()` สามารถ queue pending ได้โดยไม่ระบุว่าเป็น external side effect.

### การแก้และหลักฐานหลังแก้

- ลบ direct insert fallback และ fail closed ด้วย `AuditTransactionCapabilityError` (`AUDIT_TRANSACTION_REQUIRED`) เมื่อ adapter ไม่มี transaction capability จึงไม่มีทางสร้าง chain-less row.
- กำหนด policy ใน code comment และ implementation: `writeAuditLogDurably()` required path จะ throw แทนการ queue; external side effect ต้องเรียก API แยกชื่อ `writeExternalSideEffectAuditLogDurably()` เท่านั้น.
- เพิ่ม validation ว่า previous chain row ต้องมี `sequence` และ `hash` ที่ถูกต้อง มิฉะนั้น throw `AUDIT_CHAIN_INVALID` ก่อน insert เพื่อไม่ต่อ chain ที่เสียหาย.
- ปรับ regression tests ให้พิสูจน์ทั้ง fail-closed adapter, malformed previous row และ external-side-effect queue policy.

## Verification

คำสั่งที่รัน:

- `npx vitest run "src/app/api/buildings/list/route.test.ts" "src/app/(platform)/buildings/page.own-scope.test.tsx" "src/app/(platform)/buildings/map/page.own-scope.test.tsx" "src/lib/permission-building-server.test.ts" "src/lib/audit-log.test.ts"` — exit 0; 5 files, 23 tests passed.
- `npm run typecheck` — exit 0.
- `npm run verify` — exit 0; 238 files, 7544 tests passed, 1 skipped; lint had 3 pre-existing warnings and no errors; CSS/import gates passed.
- `npm run build` — exit 0; production build compiled and generated all routes; 3 existing dynamic-filesystem tracing warnings remain.

## Final gate

ทั้ง `npm run verify` และ `npm run build` ผ่าน exit 0 แล้ว.
