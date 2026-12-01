# W2c fixes — evidence log

วันที่: 2026-12-01

## สิ่งที่แก้

1. **Duct identity:** เพิ่ม read-only check ใน Duct pool ก่อน render shell และ tracking; ผู้ที่ไม่มี entry เห็นสถานะ “ยังไม่เปิดใช้งานสำหรับคุณ” และไม่เห็น workflow controls. Transaction/API ตอบ `403 DUCT_IDENTITY_MISSING` แทน 403 ที่แยกไม่ออก
2. **Buildings:** authorization denial ของ `/api/buildings/list` ตอบ `403` พร้อมข้อความ `ไม่มีสิทธิ์เข้าถึงโมดูลอาคาร`; grant-loading/system failure ยังคง `503`
3. **Datasets:** ฟีเจอร์ยังไม่ implement จึงไม่เพิ่ม UI หรือสัญญาหลอก; `/api/duct-rental/datasets` ตอบ `404 DUCT_DATASETS_UNAVAILABLE` พร้อมข้อความภาษาไทยชัดเจน
4. **Audit chain:** ลบ fallback `sequence = 1` ที่ข้าม advisory lock. Transaction ที่ไม่มี `execute` จะ throw `AuditTransactionCapabilityError` (`AUDIT_TRANSACTION_REQUIRED`) และไม่มีการ insert

## หลักฐานทดสอบเฉพาะจุด

- `src/app/api/buildings/list/route.test.ts`: 403 authorization vs 503 grant/database failures
- `src/modules/duct-rental/tests/transaction-identity.test.ts`: identity missing หยุดก่อน business callback
- `src/modules/duct-rental/tests/api.test.ts`: datasets response contract
- `src/lib/audit-log.test.ts`: transaction capability fail-closed และไม่เรียก insert

## ADR

[ADR: Duct Rental identity ข้ามฐานข้อมูล](./adr-duct-identity.md)

## Gates

- `npm run verify` — exit **0** (lint 0 errors / 3 pre-existing warnings; typecheck passed; 236 files, 7,538 passed, 1 skipped; CSS 544 files clean; import closure passed)
- `npm run build` — exit **0** (Next.js 16.4.6 compiled, TypeScript passed, 25/25 static pages generated; 3 existing dynamic-filesystem tracing warnings)
- Targeted regression run — exit **0** (5 files, 89 tests passed)

## Commit

Scoped commit ถูกสร้างแล้ว; commit hash สุดท้ายแสดงใน task handoff/kanban comment (การ amend รายงานนี้ทำให้ hash เปลี่ยนตาม content)

ไม่มีการแก้ `.env.local`, restart server, push/deploy, หรือเขียน UPDATE/DELETE ลง `audit_logs`/`pout_*` ในงานนี้
