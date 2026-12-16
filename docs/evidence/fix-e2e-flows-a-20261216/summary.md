# E2a E2E flow fix checkpoint — 2026-12-16

สถานะ: **ยังไม่ผ่าน AC1 / รอ QA อิสระ** ไม่ประกาศ PASS

## ผลรันจริง

| Spec / command | Exit | ผล |
|---|---:|---|
| `UX_EXTERNAL_SERVER=1 npx playwright test e2e/auth.spec.ts --project=anonymous-auth --reporter=line` | 0 | 7 passed, 0 skipped |
| `UX_EXTERNAL_SERVER=1 npx playwright test e2e/security.spec.ts --project=anonymous-auth --reporter=line` | 1 | 3 passed, 3 failed |
| `UX_EXTERNAL_SERVER=1 npx playwright test e2e/building-editor.spec.ts --project=authenticated --reporter=line` | 1 | 4 passed, 5 failed |
| `UX_EXTERNAL_SERVER=1 npx playwright test e2e/workspace.spec.ts --project=authenticated --reporter=line` | 1 | 0 passed, 8 failed |
| `npm run verify` | 0 | lint (0 errors/2 existing warnings), typecheck, unit 7669 passed/5 skipped, privilege, CSS, import closure ผ่าน |

## สิ่งที่แก้

- `e2e/auth.spec.ts:18` — เปลี่ยน assertion เหตุผล `expired` จากคำว่า `อัตโนมัติ` เป็น copy ปัจจุบัน `ไม่ได้ใช้งานสักพัก` ตาม `src/lib/copy.ts:68` (copy drift ไม่แก้แอป)
- `e2e/security.spec.ts` — เติม `currentPassword` ใน first sign-in flow ให้ตรงกับฟอร์ม/สัญญา server action; ปรับ assertion rate-limit ให้ตรง copy จริง; ล้าง rate-limit fixture ก่อนกรณี locked; ตรวจ logout เฉพาะ active session (`revoked_at is null`)
- `e2e/fixture-db.ts` — grant test runtime role สำหรับ `password_history` เพื่อให้ flow เปลี่ยนรหัสผ่านทำงานใน isolated UX DB (พบจาก server log ว่า permission denied)
- `e2e/building-editor.spec.ts:110` — ใช้ `ON CONFLICT DO NOTHING` สำหรับ role permissions เพื่อไม่ให้ fixture เขียนซ้ำชน `role_permissions_pkey`
- `e2e/auth-state.ts` — ถ้า pre-seeded staff cookie หมดอายุ/ถูก revoke ให้ fallback login จริง เพื่อแยก test ระหว่างรันหลาย spec
- `e2e/settle.ts` — จำกัดการรอ fonts/finite animations 2 วินาที เพื่อไม่ให้หน้าแขวนจาก browser resource/animation state

## การจำแนก failure ที่ยังเหลือ

### security
- `security.spec.ts:33` — หลัง logout query เดิมนับ revoked row เป็น active; แก้เป็น query `revoked_at is null` แล้ว
- `security.spec.ts:56` — **บั๊กแอปจริงหรือ privilege/runtime defect ที่ยังต้อง QA ยืนยัน**: valid session ที่ปรับ `last_seen_at` ย้อน 65 วินาทีไม่ถูก touch หลัง `/work`; observed timestamp เท่าเดิม
- `security.spec.ts:74` — **ยังไม่ยืนยัน**: locked account ไม่ render `.auth-error` ตามที่คาด แม้ source `login/actions.ts:107-109` ระบุ generic error; ต้อง inspect response/runtime (อาจเป็น fixture/state transition)

### building-editor
- `building-editor.spec.ts:36` — **บั๊กแอป/fixture contract ที่ยังเหลือ**: save form ไม่ navigate ภายใน 60s
- `building-editor.spec.ts:65,88,114` — **fixture/permission contract defect**: API returns 403 where create expects 201; authenticated session/role capability does not match fixture contract
- accessibility tests `building-editor.spec.ts:127` ผ่าน 4/4 หลัง session fallback

### workspace
- `workspace.spec.ts:26` — **fixture/data contract defect or app rendering defect**: `.record-title` absent on dashboard for all 8 matrix cases after page settles
- earlier runs also showed `settlePresentation` hanging; bounded wait removed that hang, but dashboard data/selector failure remains

### auth
- 7/7 ผ่านหลังเปลี่ยน assertion ให้ตรง `src/lib/copy.ts`

## ข้อจำกัด/ความเสี่ยง

- ไม่มีการแก้ `src/**`; ยังไม่มีหลักฐานว่าบั๊ก session touch, locked-account rendering, building create permission หรือ workspace dashboard data เป็นที่ source หรือ fixture จนกว่าจะ QA ตรวจ independent
- `e2e/fixture-db.ts` grant เป็น test-only runtime setup; migration/ฐานข้อมูลจริงไม่ได้ถูกแก้
- ไม่มี `.only`, `test.skip`, `test.fixme` เพิ่ม และไม่มี assertion ถูกลบ

## `git diff --name-only` (รวมงานก่อนหน้าใน workspace)

```text
e2e/admin-auth-unified-composition.spec.ts
e2e/auth-state.ts
e2e/auth.spec.ts
e2e/building-editor.spec.ts
e2e/buildings-unified-composition.spec.ts
e2e/car-booking-unified-composition.spec.ts
e2e/duct-rental-unified-composition.spec.ts
e2e/fixture-db.ts
e2e/guarantees-unified-composition.spec.ts
e2e/operational-command.spec.ts
e2e/security.spec.ts
e2e/settle.ts
e2e/work-mine-prototype.spec.ts
e2e/work-rollout-batch1.spec.ts
e2e/work-rollout-batch2.spec.ts
e2e/work-rollout-batch3.spec.ts
e2e/work-unified-composition.spec.ts
```

หมายเหตุ: รายการ fixture composition จาก parent task เป็น pre-existing working-tree changes ไม่ได้แก้ซ้ำในงานนี้
