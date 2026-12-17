# Production release checklist

Local-only evidence (not production approval): [GL release preparation, 2026-12-10](../evidence/gl-releaseprep/release-checklist-20261210.md). Checked subitems below are scoped to this machine and the named local staging database only; they do not close their parent production gates.

- [ ] Production schema and data profile approved — รอเจ้าของระบบ/DBA อนุมัติ target และ data profile จริง
- [ ] Live migration dry run and reconciliation approved — รอ DBA/Ops และเจ้าของระบบซ้อม migration/reconcile บน target ที่อนุมัติ
  - [x] Local read-only predeploy catalog check ผ่าน 7/7 บน `permission_superapp_staging_20261104_1157` (ไม่ apply migration; [evidence](../evidence/gl-releaseprep/release-checklist-20261210.md#verdict-และขอบเขตที่ยังเปิด))
- [ ] Live authorization/RLS negative-path tests pass — รอ Security/QA ทดสอบกับ runtime role และ target จริง
- [ ] Threat model and privacy/retention review approved — รอ Security/เจ้าของข้อมูลอนุมัติ
- [ ] Production backup created and restore drill evidence current — รอ Ops/เจ้าของระบบกำหนด backup set ของ production และซ้อมกู้คืนแบบแยก environment
  - [x] Local staging DB dump ใหม่ + `pg_restore --exit-on-error` ลงฐานชั่วคราว, counts ตรงกันและลบฐานแล้ว ([evidence](../evidence/gl-releaseprep/release-checklist-20261210.md))
- [ ] Load/accessibility/browser tests meet targets — รอ QA/เจ้าของระบบรับรองผลตาม target
- [ ] Secrets, domains, storage provider and Microsoft 365 settings verified — รอ Ops/เจ้าของ integration ตรวจค่า target จริง
- [ ] Monitoring alerts and on-call/incident ownership assigned — รอ Ops/เจ้าของระบบมอบหมายและซ้อม alert
- [ ] Deployment and module rollback rehearsed — รอ Ops/เจ้าของระบบซ้อม container deployment และ rollback บน environment ที่อนุมัติ; เครื่องนี้ไม่มี Docker
  - [x] Local configuration tests 4/4 และ build static generation 25/25 เท่านั้น (ไม่ใช่ container/rollback rehearsal; [evidence](../evidence/gl-releaseprep/release-checklist-20261210.md))
- [ ] Domain owners approve KPI, guarantee and pricing rules — รอเจ้าของแต่ละโดเมนอนุมัติ

Repository gates alone do not satisfy this checklist.

Before every deployment, run `npm run check:predeploy` against the target environment using its read-only catalog credentials. Deployment is blocked unless every ledger, role, grant, policy, trigger, audit-chain, and Duct-object check passes; the command does not modify database objects.

## Known issues at handover (17 ธ.ค. 2026 — checklist นี้ยังไม่ปิดข้อใด)

- e2e release subset (`npm run test:e2e:release`) — **ปิดแล้ว 18 ธ.ค. 2026: 85/85 passed ผ่าน QA อิสระ**; ข้อ browser/accessibility ใน checklist นี้ยังต้องได้รับการรับรองจาก QA/เจ้าของตามเกณฑ์ release (การมี e2e เขียวไม่ใช่การเซ็น) — ดู [e2e-release-subset](e2e-release-subset.md)
- spec composition/fixture e2e อีก 11 ตัว drift กับ UI ปัจจุบัน (ไม่อยู่ใน release-blocking subset)
- CI stage `build` ยังติด DinD cert ฝั่ง runner และ `deploy_todo_it` เป็น placeholder — ดู [ci-runner-requirements](ci-runner-requirements.md)
- สรุปสถานะส่งมอบ/ขั้นตอน IT: [handover status 17/12](handover-status-20261217.md)
