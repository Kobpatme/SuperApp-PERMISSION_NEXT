# W3-fix3 — Object authorization closure

วันที่ตรวจ: 2026-12-02 01:42 (local)
Commit: `246cf31f4acbb0e63f7341d5b71d70cbfd134ab0`

## สรุป

ปิด object-level authorization สำหรับ dataset/version ที่ใช้กับ `publish`, `stage`, `versions` และ `source` โดยให้ query ที่อ่าน/ล็อก dataset มี `public.pout_access(capability, owner_id, team_id)` อยู่ใน query เดียวกันกับ object lookup/read/write

- `publishDataset`: ย้ายจาก `permit(..., null)` เป็น scoped predicate ใน `select ... for update` ด้วย `dataset.publish` และ owner/team ของ dataset
- `stageDataset`: dataset ที่มีอยู่แล้วใช้ dataset owner/team สำหรับ `dataset.manage` และ `opex.read`; final dataset lock query ก็มี scoped predicate
- `updateSite`: `opex.read` ใช้ owner/team ของ dataset แทน global `null`
- `listVersions` และ `downloadSourceFile`: ตรวจพบว่ามี scoped dataset predicate อยู่แล้ว และเพิ่ม contract assertion กันการถอดออก
- ไม่เปลี่ยน RBAC policy/grant และไม่แตะ `.env.local`, staging DB หรือ dev server

## ตารางทุก `permit(` ใน permission-out/service.ts

| บรรทัดหลังแก้ | ฟังก์ชัน/ความสามารถ | ประเภท | สถานะหลังแก้ |
|---:|---|:---:|---|
| 29 | `permit` helper implementation | — | ใช้ `pout_access(capability, owner, team)` |
| 77 | `stageDataset` / `dataset.manage` เมื่อไม่มี `datasetId` | A | อนุญาต `null` พร้อม `authz-contract: A` |
| 86 | `stageDataset` / `opex.read` สำหรับ dataset เดิม | B | ใช้ `dataset.owner`, `dataset.team` |
| 89 | `stageDataset` / `dataset.manage` เมื่อสร้างใหม่ | A | อนุญาต `null` พร้อม `authz-contract: A` |
| 92 | `stageDataset` / `opex.read` ระหว่างสร้างใหม่ | A | เป็น global capability ก่อนมี object พร้อมเหตุผลกำกับ |
| 159 | `createFormula` / `formula.manage` | A | สร้าง formula ใหม่ พร้อมเหตุผลกำกับ |
| 166 | `runAnalysis` / `analysis.run` (`actor.userId`, `input.teamId`) | B/scoped | owner/team ถูกส่งเข้า `permit` |
| 177a | `runAnalysis` / `analysis.run` | B/scoped | owner/team ถูกส่งเข้า `permit` |
| 177b | `runAnalysis` / `project.manage` | B/scoped | owner/team ถูกส่งเข้า `permit` |
| 234 | `archiveProject` / `project.manage` | B | อ่าน owner/team แล้วส่งเข้า `permit` |
| 277a | `updateSite` / `site.read` | B | owner/team ของ dataset |
| 277b | `updateSite` / `site.update` | B | owner/team ของ dataset |
| 285 | `updateSite` / `opex.read` | B | แก้จาก `null` เป็น owner/team ของ dataset |
| 301 | `siteComments` / `site.read` | B | owner/team ของ dataset |
| 303 | `siteComments` / `comment.create` | B | owner/team ของ dataset |

`publishDataset`, `listVersions` และ `downloadSourceFile` ไม่มี `permit(..., null)` เหลือ: ทั้งสาม path ใช้ `pout_access` ใน object query โดยตรง

## Contract tests

เพิ่ม `src/modules/permission-out/object-authz.contract.test.ts` ซึ่ง:

1. สแกน source จริงและยอมรับ `permit(..., null)` ได้เฉพาะ allowlist A ที่มีเหตุผลกำกับ (`stageDataset` creation, global OPEX ตอนสร้าง, `createFormula`)
2. ตรวจ `publishDataset`, `listVersions`, `downloadSourceFile`, `stageDataset` ว่ามี object id และ `pout_access` scoped predicate

เพิ่ม `src/modules/permission-out/api.object-authz.test.ts` ซึ่งเรียก `permissionOutApi` handler จริงครบ 4 scope labels (`OWN`, `TEAM`, `SELECTED_TEAMS`, `ALL`) × 4 operations (`publish`, `versions`, `source`, `stage`) รวม 16 cases และตรวจ response เป็น 403/404 โดยไม่มี filename/contents/metadata/bytes/stack ใน body

> Route matrix เป็น handler-boundary contract test โดย service seam ถูกกำหนดให้คืน foreign-object denial; live PostgreSQL integration suite เดิมยังต้องเปิดด้วย `PERMISSION_OUT_DB_TEST=1` และไม่ได้รันตามกติกาห้ามเขียน staging DB

## Verification evidence

| Command | Exit | ผล |
|---|---:|---|
| `npx vitest run src/modules/permission-out/api.object-authz.test.ts src/modules/permission-out/object-authz.contract.test.ts src/modules/permission-out/api.test.ts` | 0 | 26 passed |
| `npm run typecheck` | 0 | ผ่าน |
| `npm run verify` | 0 | 243 files, 7,585 tests: 7,585 passed, 1 skipped; CSS/import closure ผ่าน |
| `npm run build` | 0 | Next production build ผ่าน; มี Turbopack tracing warnings เดิมใน `guarantee-storage.ts` |
| DB integration (`PERMISSION_OUT_DB_TEST=1`) | ไม่รัน | หลีกเลี่ยงการสร้าง/เขียนฐานข้อมูลตามกติกางาน |

Lint มี warning เดิม 3 จุดใน `src/components/admin-user-list.tsx` และไม่มี error
