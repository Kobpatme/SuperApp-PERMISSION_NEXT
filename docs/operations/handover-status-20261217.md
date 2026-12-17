# Handover status — Permission Next (2026-12-17)

ขอบเขต: สถานะที่ตรวจได้บนเครื่องนี้ ณ commit `7fc8f14` บน branch `codex/system-improvements-round-1`
(push ขึ้น `origin` (gitlab) และ `github` แล้ว; `main` ยังไม่ merge — รอ IT/เจ้าของตรวจ)
เอกสารนี้ **ไม่ใช่การอนุมัติ deploy** และไม่แทน [release checklist](release-checklist.md) ซึ่งยังเปิดทุกข้อระดับ production

## 1) ผลรันจริงล่าสุดที่ตรวจได้ (16–17 ธ.ค. 2026)

| คำสั่ง | ผล |
|---|---|
| `npm run verify` | exit 0 · lint 0 err / 2 warn (unused directive เดิม) · typecheck ผ่าน · unit **7,670 passed / 5 skipped** · privilege inventory 5/5 · CSS 561 ไฟล์ 0 violations · import closure 788 ไฟล์ · import-closure fixture 6/6 |
| `npm run build` | exit 0 · Next.js 16.4.6 · 25 static pages |
| `npm run test:e2e:release` | exit 1 · **85 total · 76 passed · 9 failed** — known issue ตามข้อ 4 (ดู [e2e-release-subset](e2e-release-subset.md)) |
| DB suites (16 ธ.ค.) | `test:car:schema` 10/10 · `test:car:import` 10/10 · `test:car:services` 17/17 · `test:position-scope` 3/3 · `test:permission-out:db` 10 passed + 1 skip · `test:admin-delete:db` 10/10 |
| staging DB (`permission_superapp_staging_20261104_1157`) | ledger 102 แถว (0103 = `0103_guarantee_import_reconciliation.sql` อยู่แล้ว) — ใช้ข้อมูลเดิมต่อ ไม่ลบ/สร้างใหม่; ก่อน apply 0103 มี `pg_dump` ที่ `.data/backups/pre-0103-20261216.dump` (1.1 MB) |

หมายเหตุ: `test:admin-delete:db` ถูก QA ข้ามในรอบตรวจอิสระเพราะสคริปต์แตะ role ระดับคลัสเตอร์บนฐาน dev (นอกขอบเขต QA) — developer รันผ่าน 10/10 บนฐานทดสอบของตัวเอง; ก่อนใช้เป็นหลักฐาน release ให้ QA/IT รันซ้ำบน environment ที่แยกจริง

## 2) สภาพแวดล้อมที่ใช้ทดสอบบนเครื่องนี้

- PostgreSQL 17 portable ที่ `.data/pg17-portable` (127.0.0.1:5432) — ต้องเปิดก่อนรันเทสต์ (`pg_ctl -D .data/pg17-portable/data -l .data/main-postgresql.log -o "-h 127.0.0.1 -p 5432" start`)
- `.env.local` ชี้ `permission_superapp_staging_20261104_1157` (ข้อมูลที่เจ้าของใช้ประจำ, ledger 102) และ `DATABASE_URL_MIGRATE` เป็น superuser สำหรับ migrate — ห้าม hardcode/คัดลอกรหัสลงเอกสาร
- e2e ใช้ฐานแยก `permission_next_ux_test` ผ่าน `scripts/ux-test-db.mjs` เท่านั้น; integration suites ใช้ฐานทดสอบของตัวเอง (`permission_next_car_booking_test` ฯลฯ)
- `npm run verify` ควรรันโดยไม่ source env ที่ทำให้ health/auth tests เปลี่ยนผล (ดู AGENTS.md)

## 3) งานที่ปิดในรอบ 16–17 ธ.ค. (branch `codex/system-improvements-round-1`)

- security: locked-account ตอบข้อความ generic เดียวกัน + audit `account_locked` (G1) · rate limit ต่อ IP ตรวจ proxy config/IP spelling (G4) · production ปฏิเสธ audit actor `development-session` (G7) + `TRUSTED_PROXY_COUNT` validation
- work: activity links/filters + read-model paging
- UX: เมนู/ป้าย, Tab order ในผลค้นหา, Escape ซ้อนจุด, shell label
- map: leaflet zoom touch target 44px, filter overlap, fullscreen credit clearance
- car-booking: อ่าน settings จาก test DB ที่ตั้งไว้ + log failure
- guarantees: durable import reconciliation + migration 0103
- e2e infra: isolated fixture DB (migrate URL), test-only session (storageState), browser Buffer shim, `test:e2e:release` script, fixture stubs 11 spec, contract/copy fixes
- integration suites: ใช้ `DATABASE_URL_MIGRATE` เป็น operator เฉพาะฐานทดสอบ + bootstrap role NOLOGIN/NOBYPASSRLS + reset fixture
- แผนงาน: `docs/plans/production-readiness-plan-20261216.md`

## 4) Known issues ที่เจ้าของรับทราบแล้ว (17 ธ.ค. 2026)

1. **e2e release subset ยังไม่เขียว 76/85** — 9 เคส: building-editor 4 (403 + timeout), login-transition 4 (dark/cover/reduced-motion), security 1 (locked-account `.auth-error`) — MaxWell สั่ง descope เป็น known issue เพื่อไปทำ CI/handover ต่อ (รายละเอียด + วิธีกลับมาซ่อมใน [e2e-release-subset](e2e-release-subset.md))
2. **spec composition/fixture อีก 11 ตัว** เป็น test drift กับ UI ปัจจุบัน (ไม่ได้อยู่ใน release-blocking subset) — ลิสต์ในเอกสารเดียวกัน
3. **CI stage `build` ยังล้มที่ DinD cert ฝั่ง runner** (`/certs/client/ca.pem`) — สิ่งที่ IT ต้องตั้งดู [ci-runner-requirements](ci-runner-requirements.md); `deploy_todo_it` เป็น manual placeholder `exit 1`
4. `.gitlab-ci.yml` ยังไม่ได้เพิ่ม integration/e2e job (รอ runner + e2e subset เขียว)

## 5) สิ่งที่ฝั่ง IT/ops ต้องทำตอนรับงาน

1. ตรวจ branch `codex/system-improvements-round-1` → merge/review ตามกระบวนการ; ตั้ง CI runner ให้ stage `build` ผ่าน (privileged DinD + shared `/certs/client` หรือทางเลือกอื่นใน `ci-runner-requirements.md`)
2. เตรียม env จริงตาม `DEPLOY.md` / `docs/operations/on-premise-deployment.md`: `DATABASE_URL`, `DATABASE_URL_MIGRATE`, `AUDIT_HASH_SECRET` (≥32), `APP_ORIGIN`, `GUARANTEE_STORAGE_DIR`, `TRUSTED_PROXY_COUNT`, NAS bridge/MAIL/M365 ตามที่ใช้จริง — ระบบจะ report readiness ที่ `/api/health`
3. ก่อน deploy: `npm run db:migrate` (ledger ต้องถึง 0103) และ `npm run check:predeploy` กับ target จริง (read-only catalog) — ห้ามข้าม
4. backup/restore drill, monitoring/alert, rollback plan — ยังไม่ปิดใน checklist

## 6) ยังไม่ปิด (release checklist 10/10)

ดู [release-checklist](release-checklist.md) — ณ วันนี้ยังไม่มีข้อระดับ production ใดถูกเซ็น (มีเพียง checklist ย่อย local 3 ข้อ) รวมถึง: data profile อนุมัติ, live migration dry run, RLS negative-path บน runtime role จริง, threat model/PDPA, backup/restore production, load/a11y/browser targets, secrets/domain/M365 จริง, monitoring/on-call, deploy/rollback rehearsal, และการอนุมัติกฎ KPI/เงินประกัน/ราคาโดยเจ้าของโดเมน

## 7) เอกสารที่เพิ่มเพื่อให้เจ้าของ/Security/IT ตรวจและลงนาม (17 ธ.ค. 2026)

- Security: [threat model](../security/threat-model.md) · [privacy/retention](../security/privacy-retention.md) · [`SECURITY.md`](../../SECURITY.md) — เป็นร่าง ต้องตรวจ/อนุมัติก่อน deploy; ทุกข้อควบคุมอ้าง path ในโค้ดหรือระบุ `unverified`
- UAT: [uat plan](uat-plan-20261217.md) · [uat scripts (34 สถานการณ์)](uat-scripts-20261217.md) · [sign-off template](uat-signoff-template.md) · [business rules decisions](business-rules-decisions.md) — ช่องผู้รับผิดชอบ/ผู้อนุมัติเป็น "รอเจ้าของระบุ"
- CI: [ci-runner-requirements](ci-runner-requirements.md) (สถานะล่าสุดหลังแก้ `.gitlab-ci.yml` ฝั่ง repo) · e2e: [e2e-release-subset](e2e-release-subset.md)
