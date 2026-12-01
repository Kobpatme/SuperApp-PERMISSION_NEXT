# W3-fix2 — Dataset object scope / safe errors / effective preview

วันที่ตรวจ: 2026-12-02

## สรุป

- **P1-A ผ่านจาก source review + regression contract:** dataset listing, version metadata, source bytes และการ stage dataset ที่มี `datasetId` ใช้ `public.pout_access(capability, owner_id, team_id)` ใน query ที่อ่านข้อมูลจริง จึงไม่คืน metadata หรือ bytes ของ dataset ต่าง scope และ foreign UUID จะได้ผลลัพธ์ว่าง/404
- **P1-B ผ่าน:** Dataset Workspace แปลง error ผ่าน `workspaceErrorCopy`; ไม่ส่ง `message` จาก server/driver/stack/SQL ขึ้น UI
- **P2 ผ่าน:** effective preview แสดงจาก grant rows ที่ผ่าน `buildGrantValues` แล้ว ไม่คำนวณ scope ซ้ำจาก `scopeType`/override ในส่วน render
- ไม่แก้ RBAC semantics, migration, `.env.local`, dev server, บัญชีทดสอบ, staging DB หรือ deployment

## P1-A รายละเอียด

แก้ `src/modules/permission-out/service.ts`:

1. `listDatasets` เพิ่ม object predicate ต่อแถว dataset โดยใช้ capability ตาม module และ `d.owner_id,d.team_id`
2. `listVersions` เปลี่ยนเป็น join `pout_versions → pout_datasets` และตรวจ access ใน query เดียวกับการอ่าน version metadata
3. `downloadSourceFile` เปลี่ยนเป็น join dataset และตรวจทั้ง `dataset.manage` กับ `opex.read` (เฉพาะ site-facility) ต่อ owner/team ใน query เดียวกับการอ่าน bytes
4. `stageDataset` เมื่อรับ `datasetId` จะโหลด dataset ที่ตรง kind และตรวจ owner/team ก่อน parse/lock/read/write; ถ้าไม่พบหรือไม่มีสิทธิ์คืน 404 แบบกลาง
5. endpoint site-facility ใช้ service/query เดียวกัน จึงได้ enforcement เดียวกับ permission-out โดย capability ถูกเลือกจาก `actor.module`

### Scope coverage

`pout_access` เป็น policy เดิมของระบบ จึงรักษา semantics ของ OWN, TEAM, SELECTED_TEAMS และ ALL โดยไม่ duplicate policy ใน TypeScript ฝั่ง application; predicate ถูกประเมินต่อ object ใน SQL ทำให้ foreign UUID ไม่สามารถเปิด metadata/source ได้

### Query/performance impact

- `listDatasets`: เพิ่ม predicate เดียวใน query เดิม; ไม่มี N+1
- `listVersions`: query เดียวพร้อม join dataset + policy predicate; ไม่มี per-version authorization query
- `downloadSourceFile`: query เดียวพร้อม join dataset + policy predicates; bytes จะถูกเลือกหลัง predicate ผ่านเท่านั้น
- `stageDataset` ที่ update dataset เดิม: เพิ่ม object authorization read ก่อน lock และตรวจซ้ำใน transaction ที่เขียน (รวม 2 bounded queries ต่อ request ก่อน/ใน transaction; ไม่โตตามจำนวน rows)
- ไม่มี loop/query ต่อ dataset หรือ version; existing batch writes ของ import ไม่เปลี่ยน
- ยังไม่ได้รัน DB integration gate ตามกติกางาน (ห้ามเขียน staging DB); ผลข้างต้นเป็น source-level/query-plan review และ unit regression contract

## P1-B / P2 tests

เพิ่ม regression assertions ใน `src/modules/w3b-quickwins.test.tsx`:

- stack/SQL/network error ไม่หลุดจาก `workspace-error-copy` และ Dataset Workspace ไม่มี `setError(...message)`
- ตรวจ contract ว่า list/version/source/stage มี dataset object predicate และใช้ join ที่จำเป็น

## Verification จริง

- `npm test -- --run src/modules/w3b-quickwins.test.tsx src/components/map-workspace/dataset-workspace.test.tsx` — exit 0, 2 files, 14 tests passed
- `npm run verify` — exit 0, 241 files, 7564 passed, 1 skipped; lint มี 3 warnings เดิมใน `admin-user-list.tsx`
- `npm run build` — exit 0; มี 3 Turbopack dynamic filesystem tracing warnings เดิมใน `guarantee-storage.ts`
- `npm run typecheck` — exit 0
- `git diff --check` — exit 0
