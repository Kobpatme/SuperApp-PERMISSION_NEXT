# W3e — Admin review fidelity + dataset context

วันที่ตรวจสอบ: 2026-12-02 00:49 (local)

## ผลลัพธ์

| Finding | การแก้ไข | Regression test / evidence | ผลกระทบผู้ใช้ |
|---|---|---|---|
| F04 — save ผู้ใช้ล้มเหลวแล้ว error อยู่หลัง drawer | ส่ง error ของ action เข้า review dialog ซึ่งเป็น active layer, ใส่ `role=alert`, focus ไปที่ error และคง state ของฟอร์ม/ไม่ปิด drawerเมื่อ action ล้มเหลว | `src/components/admin-user-list.test.tsx` — `keeps the drawer open and focuses the active review error when save fails` | ผู้ดูแลเห็นสาเหตุทันที แก้ค่าต่อได้โดยไม่ต้องกรอกใหม่ |
| F05 — review ไม่เห็น effective scope | ใช้ `buildGrantValues` ตัวคำนวณเดียวกับ server เพื่อแสดง scope จริงต่อ capability พร้อมชื่อทีม TEAM/SELECTED_TEAMS และจำนวน grant ก่อนอนุมัติ | `src/lib/assignment-grant-plan.test.ts` ครอบ default/selected-team/override expansion; UI ใช้ผลลัพธ์จาก helper เดียวกัน | ลดความเสี่ยงอนุมัติสิทธิ์กว้างหรือผิดทีมโดยไม่รู้ตัว |
| F07 — dirty drawer ถามซ้ำ | ใช้ `beforeClose` เป็นจุดยืนยันเดียว; ตัด prompt ซ้ำจาก `onOpenChange` และคงสถานะ guard ข้าม rerender | `src/lib/use-unsaved-guard.test.tsx` — `keeps one confirmation decision across rerenders` | ผู้ใช้ตัดสินใจครั้งเดียวต่อการปิดหนึ่งครั้ง |
| F19 — version ข้าม dataset/race | ผูกรายการ version กับ `selected` ผ่าน `versionsDatasetId`, เคลียร์การแสดงผลทันทีเมื่อบริบทเปลี่ยน และใช้ request key กัน stale response | `src/components/map-workspace/dataset-workspace.test.tsx` — stale dataset A response ถูกละทิ้งเมื่อ B เป็น current | ไม่แสดงหรือเลือก version ของ dataset เดิมผิดบริบท |

## Verification

- `npm run verify` — exit 0 (241 test files, 7,563 passed, 1 skipped; CSS/import gates ผ่าน)
- `npm run build` — exit 0 (Next.js 16.4.6; มี 3 pre-existing Turbopack dynamic filesystem tracing warnings)
- `npm run typecheck` — exit 0
- `npm run lint` — exit 0; 3 pre-existing unused eslint-disable warnings ใน `admin-user-list.tsx`
- Targeted regression: `npm test -- --run src/components/admin-user-list.test.tsx src/components/map-workspace/dataset-workspace.test.tsx src/lib/use-unsaved-guard.test.tsx src/lib/assignment-grant-plan.test.ts` — ผ่าน

ไม่มีการเปลี่ยน semantics ของ RBAC, ไม่แก้ `.env.local`, ไม่ restart server, ไม่แตะบัญชีทดสอบ, ไม่ push/deploy.
