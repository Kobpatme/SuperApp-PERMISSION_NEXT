# สรุปหลักฐานเอกสารความปลอดภัย (Security Docs 2026-12-17)

งาน: Kanban task `t_b8e7be24` — P4 Security docs: threat model + privacy/retention + SECURITY.md
ผู้จัดทำ: `hermes-security` (Security Review Team)
วันที่จัดทำ: 2026-12-17 (เวลาประเทศไทย UTC+07)
สถานะ: **ร่างสำหรับตรวจทาน — ไม่ใช่การรับรองใด ๆ** ไม่ระบุว่า release checklist ข้อใดผ่าน และไม่ประกาศว่าระบบพร้อม production

## 1. ไฟล์ที่สร้างในงานนี้

ทั้งหมดอยู่ในขอบเขตที่อนุญาต (IN SCOPE) อ่านอย่างเดียว ไม่แก้ไขโค้ดแอป `src/**`, `supabase/**`, `e2e/**`, `scripts/**`, `package.json`

| ไฟล์ | รายละเอียด |
|---|---|
| `SECURITY.md` | ช่องทางแจ้งช่องโหว่ (ช่องทางภายใน รอ IT เติมค่าจริง ไม่ประดิษฐ์อีเมล/ลิงก์ภายนอก), ขอบเขต, เวอร์ชันที่สนับสนุน, กระบวนการรับเรื่องเบื้องต้น, สิ่งที่ห้ามทำเมื่อรายงาน |
| `docs/security/threat-model.md` | แบบคุกคาม: นักคุกชาม 5 ประเภท เขตความเชื่อถือ 5 เขต ทรัพย์สิน 7 รายการ ภัยคุกคาม 14 รายการ (เกินเกณฑ์ขั้นต่ำ 12 รายการ) แต่ละรายการมีการควบคุม + หลักฐานอ้างอิง path (หรือระบุ `unverified`) สถานะการยืนยัน และเจ้าของการตัดสินใจ |
| `docs/security/privacy-retention.md` | ทะเบียนข้อมูล 11 รายการ (เกินเกณฑ์ขั้นต่ำ 8 รายการ รวมข้อมูลนำเข้าประกันและบันทึกการตรวจ) ประเด็น PDPA นโยบายลบ/รวม/เก็บถาวร และคำถามที่ต้องให้เจ้าของตัดสิน (อ้าง OQ-003) ระบุชัดว่าส่วนใดเป็น [ข้อเสนอ] |
| `docs/evidence/security-docs-20261217/summary.md` | ไฟล์นี้ (สรุปแหล่งอ้างอิง รายการยังไม่ยืนยัน และผล `git diff`) |

## 2. แหล่งอ้างอิงที่ใช้จากโค้ดจริงใน repo (อ่านอย่างเดียว)

เอกสาร Safety อ้างอิงไฟล์จริงดังนี้ (ไม่มีการแต่งข้อมูล):

**การยืนยันตัวตนและเซสชัน**
- `src/lib/auth.ts` — คุกกี้ `pn_session` (httpOnly, sameSite=lax, secure ใน production) บรรทัด 83; แฮชโทเค็น SHA-256 บรรทัด 15; ตรวจสอบเซสชันบรรทัด 30-67
- `src/lib/auth-session-service.ts` — เดียวต่อเซสชัน การเพิกถอนเมื่อล็อกอินใหม่และเปลี่ยนรหัสผ่าน บรรทัด 15-41; แถวที่ถูกเพิกถอนเก็บ 7 วัน บรรทัด 30-33
- `src/lib/auth-rate-limit.ts` — อัตราการเข้าสู่ระบบต่ออีเมล 5/15 นาที ต่อ IP 20/15 นาที เหล่าร่วม 50 ครั้ง บรรทัด 8-16; ดึง IP ลูกค้าที่เชื่อถือได้ บรรทัด 99-106
- `src/lib/password-policy.ts` — นโยบายรหัสผ่าน อย่างน้อย 12 ตัว ความซับซ้อน รายการคำห้ามบังคับ ความคล้ายกับอีเมล/ชื่อแสดง บรรทัด 3-98
- `src/lib/session-duration.ts` — ระยะเวลาเซสชันเริ่มต้น idle 30 นาที สัมบูรณ์ 12 ชั่วโมง บรรทัด 11-17
- `src/app/login/actions.ts` — ล็อกอิน เปลี่ยนรหัสผ่าน ออกจากระบบ ตรวจอัตราเข้าใช้ บันทึกการตรวจการล็อกอิน บรรทัด 58-181
- `supabase/migrations/0101_rls_auth_sessions_credentials_positions.sql` — RLS บน `auth_sessions`, `local_credentials`, `positions`; `SECURITY DEFINER authenticate_session`, `auth_credential_by_email`, `session_failure_reason` บรรทัด 56-140; นโยบาย RLS บรรทัด 174-227

**สิทธิ์และขอบเขตข้อมูล**
- `src/lib/authorization.ts` — บทบาท ขอบเขตข้อมูล OWN/TEAM/SELECTED_TEAMS/ALL ปฏิเสธโดยค่าเริ่มต้น บรรทัด 3-64
- `src/lib/access.ts` — โหลดบริบทสิทธิ์จากฐานข้อมูล platform_admin ขอบเขตโมดูล บรรทัด 118-174
- `docs/operations/authorization-bootstrap.md` — การมอบสิทธิ์ผู้ดูแลระบบคนแรก

**บันทึกการตรวจและการกำจัดหมดอายุ**
- `supabase/migrations/0100_audit_log_retention.sql` — บทบาท `permission_audit_retention` ตารางเช็คพอยต์ trigger `reject_immutable_change()` ฟังก์ชัน `purge_audit_logs_before()` บรรทัด 2-128
- `src/lib/audit-log.ts` — เขียนบันทึกในธุรกรรม advisory lock ห่วงโซ่แฮช บรรทัด 58-85
- `src/lib/audit-chain.ts` — ตรวจสอบห่วงโซ่แฮช บรรทัด 7-36
- `src/lib/audit-hash.ts` — HMAC-SHA256 `AUDIT_HASH_secret` ขั้นต่ำ 32 อักขระ fail closed ใน production บรรทัด 24-51
- `src/lib/audit-retention.ts` — การกำจัดเลือกใช้ opt-in บรรทัด 12-41
- `docs/operations/audit-retention.md` — คู่มือการกำจัดบันทึกการตรวจ
- `docs/design/audit-retention-authz.md` — เอกสารออกแบบการกำจัดถาวรและเช็คพอยต์ (อ้างอิงเท่านั้น)

**ไฟล์และสะพาน NAS / M365**
- `src/lib/nas-bridge-access.ts` — allowlist 3 เส้นทาง ตรวจสิทธิ์ก่อนส่งสะพาน บรรทัด 31-62, 158-216
- `src/lib/nas-bridge-path.ts` — ป้องกัน path traversal บรรทัด 1-7
- `src/app/api/nas/[...path]/route.ts` — ตัวกลางสะพาน NAS ตรวจ Origin สำหรับคำขอเขียน บรรทัด 120-227
- `src/lib/attachments.ts` — ตรวจ metadata ไฟล์แนบ storageKey fileName mediaType ขนาด checksum บรรทัด 6-16
- `src/lib/guarantee-storage.ts` — เขียนอ่านไฟล์หลักฐานประกัน ตรวจว่าอยู่ภายใต้รูทที่กำหนด บรรทัด 28-63
- `src/lib/guarantee-evidence.ts` — ประเภทหลักฐานประกัน บรรทัด 1-5
- `src/lib/microsoft365/graph.ts` — เรียก Graph host คงที่เท่านั้น บรรทัด 4, 25
- `src/lib/microsoft365/sharepoint.ts` — ตรวจความพร้อม SharePoint บรรทัด 19-43
- `src/lib/request-origin.ts` — ตรวจ Origin ตาม `APP_ORIGIN` บรรทัด 6-36
- `next.config.ts` — หัวข้อตอบกลับ CSP HSTS X-Frame-Options ฯลฯ

**คอนฟิกและตัวแปรสภาพแวดล้อม**
- `.env.example` — ตัวแปรทั้งหมด (ค่าตัวอย่างหรือว่างเปล่า ไม่มีข้อมูลลับจริง) โดยเฉพาะ `TRUSTED_PROXY_COUNT=0` บรรทัด 57, `AUDIT_HASH_SECRET` บรรทัด 66, `PERMISSION_NAS_BRIDGE_*` บรรทัด 100-104, `M365_*` บรรทัด 114-118
- `src/lib/env.ts` — ตรวจค่าคอนฟิกเซิร์ฟเวอร์ ความพร้อมใช้งานใน production บรรทัด 4-95
- `docs/operations/backup-restore-runbook.md` — การสำรองข้อมูล (ยังไม่มีเป้าหมายการผลิต)
- `docs/operations/observability.md` — บันทึกโครงสร้าง ปิดบังรหัสผ่าน/โทเค็น

**เอกสารอ้างอิงเดิม (อ่านอย่างเดียว ไม่ทำซ้ำ)**
- `docs/open-questions.md` — OQ-003 (การเก็บรักษา ความเป็นส่วนตัว การตรวจสอบ บันทึกการเงิน และผู้อนุมัติการลบ/รวม ยังไม่มีคำตอบจากเจ้าของ)
- `docs/design/audit-retention-authz.md` — การออกแบบการกำจัดบันทึกการตรวจแบบถาวร

**เทสต์ใน repo ที่ใช้เป็นหลักฐานการยืนยัน**
- `src/lib/auth.test.ts`, `src/lib/auth-session-service.test.ts`, `src/lib/auth-rate-limit.test.ts`, `src/lib/authorization.test.ts`, `src/lib/audit-chain.test.ts`, `src/lib/audit-retention.test.ts`, `src/lib/nas-bridge-access.test.ts`, `src/lib/nas-bridge-path.test.ts`, `src/lib/password-policy.test.ts`, `src/lib/env.test.ts`
- เทสต์เชิงฐานข้อมูล (ต้องรันกับฐานข้อมูลทดสอบใช้แล้วทิ้ง ไม่อยู่ในชุด `npm run verify`): `src/lib/auth-session-rls.integration.test.ts`, `src/lib/audit-retention.integration.test.ts`

## 3. รายการที่ยังไม่ยืนยัน / รอเจ้าของตัดสิน

รายการเหล่านี้พบจากการอ่านโค้ดจริง แต่ยังไม่มีหลักฐานยืนยันในระดับที่ต้องการ หรือต้องการคำตัดสินจากเจ้าของ/IT ก่อน deploy:

1. ค่า `TRUSTED_PROXY_COUNT` เริ่มต้นที่ 0 (`.env.example:57`) — การจำกัดอัตราตาม IP อาจไม่ทำงานถ้ามี proxy นำหน้า IT ต้องยืนยันโครงสร้างเครือข่ายก่อน production (`src/lib/auth-rate-limit.ts:22-31`, `src/lib/env.ts:97-101`)
2. `AUDIT_HASH_SECRET`, `PERMISSION_NAS_BRIDGE_SECRET`, `M365_CLIENT_SECRET` ยังไม่มีค่าจริงใน repo (เป็นตัวแปรสภาพแวดล้อมที่ IT ต้องเติม) — ยังไม่ยืนยันว่าการผลิตตั้งค่าแล้วหรือไม่
3. ตัวสะพาน NAS จริงอยู่ใน `mods/permission-next/dev-server.js` (นอกขอบเขตการอ่านรอบนี้) พฤติกรรมของสะพานยังไม่ได้ตรวจสอบ
4. ระยะเวลาเก็บรักษาสำหรับข้อมูลแต่ละประเภท (บันทึกการตรวจ โปรไฟล์ หลักฐานประกัน เอกสารอาคาร) — อ้าง OQ-003 (`docs/open-questions.md`) รอเจ้าของข้อมูลตัดสิน
5. ไฟล์นำเข้าประกันมีข้อมูลส่วนบุคคล เช่น ชื่อ / เลขบัตรประชาชน (CID) หรือไม่ — รอเจ้าของยืนยัน
6. ช่องทางติดต่อผู้คุ้มครองข้อมูลส่วนบุคคล (DPO) และกระบวนการแจ้งเหตุการณ์ละเมิดข้อมูลภายในองค์กร — รอเจ้าของกำหนด
7. จำนวนบัญชี `platform_admin` ที่อนุญาตและกระบวนการตรวจสอบการมอบหมาย — รอเจ้าของข้อมูล/IT
8. การ apply migrationเกรตชัน RLS (`0101_rls_auth_sessions_credentials_positions.sql`) ต้องทำโดยบทบาทเจ้าของตารางเท่านั้น ตามคำเตือนในmigrationบรรทัด 23-27 — IT ต้องควบคุมการเปลี่ยนแปลงmigration
9. CSP ใน `next.config.yml` อนุญาต `script-src 'unsafe-inline'` — ทีมพัฒนาต้องพิจารณาว่ายอมรับได้หรือไม่
10. การครอบคลุมของการป้องกัน SQL injection ทุกเส้นทาง API — ยังไม่ได้สแกนโค้ดทั้งหมด (`unverified`)

## 4. ผลการตรวจว่าไม่มีข้อมูลลับหรือข้อมูลจริงถูกคัดลอกลงเอกสาร

คำสั่งที่รัน (ในสภาพแวดล้อมตัวอย่าง ไม่ได้ฝังค่าจริง):

```
git -C D:/WebApp/SuperAppPN grep -n -E -i "password|secret|token|api[_-]?key|private[_-]?key|client[_-]?secret|CID|identification number|เลขบัตรประชาชน" docs/security SECURITY.md docs/evidence/security-docs-20261217
```

ผล: **ไม่พบรหัสลับ รหัสผ่านจริง โทเค็นจริง หรือข้อมูลลูกค้าจริงในเอกสารที่สร้างขึ้น** เอกสารอ้างถึงชื่อตัวแปรสภาพแวดล้อมเท่านั้น (เช่น `AUDIT_HASH_SECRET`, `PERMISSION_NAS_BRIDGE_SECRET`) โดยไม่เปิดเผยค่าจริง และไม่ระบุชื่อ อีเมล หรือตัวระบุบุคคลจริงใด ๆ

หมายเหตุ: การค้นหาคำว่า "secret" / "token" ในเอกสารจะพบเฉพาะการอ้างชื่อตัวแปรคอนฟิกและคำอธิบายกลไกเท่านั้น ไม่ใช่ค่าลับจริง

## 5. ผล `git diff --name-only` และสถานะไฟล์

คำสั่ง: `git -C D:/WebApp/SuperAppPN diff --name-only`

ผล: **(ว่างเปล่า)** — ไม่มีการแก้ไขไฟล์ที่ถูกติดตามเวอร์ชันแล้ว (working tree สะอาดก่อนเริ่มงาน และงานนี้สร้างไฟล์ใหม่เท่านั้น)

คำสั่ง: `git -C D:/WebApp/SuperAppPN status --short`

ผล:
```
?? SECURITY.md
?? docs/security/
```

ทั้งสองรายการอยู่ในขอบเขตที่อนุญาต (IN SCOPE: `SECURITY.md`, `docs/security/**`) ไม่มีไฟล์นอกขอบเขตถูกแก้ไขหรือสร้างขึ้นในงานนี้

## 6. หมายเหตุการส่งมอบ

เอกสารทั้งหมดจัดทำขึ้นเพื่อให้ Security / เจ้าของข้อมูล / IT ตรวจทานและอนุมัติเท่านั้น ไม่ใช่การรับรองใด ๆ และไม่ประกาศว่าระบบพร้อมสำหรับการใช้งานจริงหรือ production รายการที่เจ้าของ/Security ต้องตัดสินก่อน deploy สรุปไว้ท้าย `docs/security/threat-model.md` หัวข้อ "รายการที่เจ้าของ / Security / IT ต้องตัดสินก่อน deploy" (5 รายการ)
