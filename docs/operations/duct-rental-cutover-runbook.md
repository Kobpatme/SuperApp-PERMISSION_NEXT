# Runbook — Cutover Duct Rental เข้า DB หลัก (ใช้เมื่อมี target จริง)

เอกสารนี้คือลำดับขั้นที่ **รันตามได้ทันที** เมื่อมี environment จริง (staging/production)
สถานะที่พิสูจน์แล้วในเครื่อง (local portable pg17, DB `permission_superapp_staging_20261104_1157`):
ledger `0096` · Core+Duct ใช้ pool เดียวกันได้ · UAT N05/F20/F27 PASS · RV11 PASS-WITH-NOTES

> ค่า secret ทั้งหมด (DSN, bridge secret) **ห้ามอยู่ในเอกสารนี้หรือ commit** — ผู้ดูแลกรอกเองผ่าน popup/vault

## 0. เงื่อนไขก่อนเริ่ม (Pre-flight)

| ข้อ | เกณฑ์ผ่าน | หลักฐาน |
|---|---|---|
| โค้ด | branch ที่ merge แล้ว, `npm run verify` exit 0 | CI log |
| Schema | ledger มี `0094`, `0095`, `0096` ตามลำดับ | `schema_migrations` |
| Fingerprint | parity = true, drift = 0 กับ target canonical | `phase0-fingerprint.json` ของ env นั้น |
| Backup | full backup + restore rehearsal สำเร็จ | เวลา restore เทียบ SLA |
| Storage | manifest + checksum ไฟล์ Duct ครบ | `file-manifest.json` |
| Identity | unresolved owner/team = 0 หรือเข้า quarantine แล้ว | mapping report |

**ถ้าข้อใดไม่ผ่าน → หยุดที่ Gate นี้ ห้ามไปต่อ**

## 1. เตรียม target (additive only)

```bash
# รันด้วย operator credential เท่านั้น (DATABASE_URL_MIGRATE) — ไม่ใช่ runtime
DATABASE_URL_MIGRATE='<operator-dsn>' node scripts/migrate-postgres.mjs
```

- ต้องได้ `0094` → `0095` → `0096` ตามลำดับ (0096 คือตัวที่แก้ P0: ถอน membership + grant สิทธิ์ตรง)
- ตรวจว่าไม่มี object ถูกสร้างซ้ำ (fingerprint ก่อน/หลังเท่ากัน ยกเว้นที่ตั้งใจ)

**Gate A (DBA + Security):** fingerprint ตรง, ไม่มี DDL ที่ไม่คาดคิด, rollback SQL พร้อม

## 2. Credentials / flags

- `DATABASE_URL` = runtime least-privilege ของแอป (ห้ามใช้ owner/migrate)
- `DATABASE_URL_MIGRATE` = operator only, ไม่ถูกอ่านโดย runtime (มี guard อยู่แล้วใน `src/lib/env.ts`)
- flags เริ่มที่ค่าปลอดภัยเสมอ:

| flag | ค่าเริ่ม | เปลี่ยนเมื่อ |
|---|---|---|
| `DUCT_RENTAL_READ_SOURCE` | `legacy` | canary parity ผ่าน |
| `DUCT_RENTAL_WRITE_TARGET` | `legacy` | หลัง read=main นิ่งแล้ว |
| `DUCT_RENTAL_DUAL_WRITE` | `false` | ช่วง canary |

**Gate B (Security):** `credentialConfigured:true` ใน `/api/health`, audit 0 vuln, ไม่มี secret ใน log

## 3. ข้อมูล (Phase 2 — ทำเฉพาะเมื่อ source มีข้อมูลจริง)

- นับ row จริงทุกตาราง Duct ที่ source (local = 0 จึงยังไม่เคยรันกับข้อมูลจริง)
- import แบบ idempotent ตาม dependency: settings → requests → rates/documents/sign tasks → renewals/routes → cancellations/signoff/receipts
- reconcile: counts, FK orphan, money totals, JSON preservation, file checksum, ตัวอย่างตัวแทน
- identity ที่ map ไม่ได้ → **quarantine + คิว manual mapping** (ห้าม auto-create profile)

**Gate C (Domain owner):** delta ที่อธิบายไม่ได้ = 0, exception list ลงนามแล้ว

## 4. Canary (Phase 3)

1. shadow-read เทียบ normalized response / authz decision / version-ETag
2. เปิด `DUCT_RENTAL_DUAL_WRITE=true` + outbox (ไม่มีการอ้าง cross-DB atomic)
3. เฝ้า: 4xx/5xx, latency p95, lock/deadlock, pool utilization, queue lag, identity-denied rate

**Gate D (QA + Dev):** parity ตามเกณฑ์, error budget ไม่แตก, rollback = ปิด flag กลับ legacy ทันที

## 5. Cutover window (Phase 4) — เป้า downtime ≤ 15 นาที

```
T-15  ประกาศ maintenance + freeze legacy write
T-10  drain queue/outbox + cache invalidation
T-5   final delta check + backup ครั้งสุดท้าย (จับเวลา)
T-0   เปิด DUCT_RENTAL_READ_SOURCE=main → smoke read (list/detail/tracking)
T+3   เปิด DUCT_RENTAL_WRITE_TARGET=main → smoke write (create/update/cancel)
T+8   ตรวจ audit/activity/notification/outbox + identity denied
T+15  ประกาศจบ + เฝ้าต่อ 24 ชม.
```

**Gate E (Go/No-Go = MaxWell):** smoke ผ่านครบ + final reconciliation = 0 + ไม่มี error ใหม่ใน log

**Rollback (ภายใน rollback window):**
1. `DUCT_RENTAL_WRITE_TARGET=legacy`, `DUCT_RENTAL_READ_SOURCE=legacy`
2. drain/reconcile outbox ตาม runbook
3. ถ้ามี write หลัง cutover → reconcile delta **ก่อน** เปิด legacy write (ต้องมี owner ชัดเจน)
4. ห้าม purge ข้อมูล target ที่เขียนไปแล้ว — เก็บเป็นหลักฐาน

## 6. Observation + Retire (Phase 5)

- เฝ้า 1–2 สัปดาห์ → ปิด dual-write, ปิด legacy read, ลดสิทธิ์ legacy role
- เก็บ source DB **read-only 30 วัน** (ตามที่อนุมัติ) ก่อนทำลาย
- ทำลาย/ลบ schema หรือ storage = migration แยก + **destructive gate อนุมัติเป็นลายลักษณ์อักษรเท่านั้น** (กู้คืนไม่ได้)

## 7. ตรวจหลัง deploy (ทุกครั้ง)

```bash
curl -s http://<host>/api/health | jq '.status, .checks.ductRental'
npm run verify
```

- `/api/health` = ready และ duct flags ตรงกับที่ตั้งใจ
- ไม่มี `permission denied` / RLS violation ใน log
- audit chain ไม่มี sequence ซ้ำ

## 8. ข้อควรระวังที่เจอจริงมาแล้ว (บทเรียน)

- **role membership ลาก RLS policy มาด้วย**: `GRANT role TO app_role` แบบ inherit=true ทำให้ restrictive policy ของ role นั้นบังคับกับ session ของแอปทันที → เคยทำให้ Core เขียน audit ไม่ได้ทั้งระบบ (แก้ด้วย `0096`: ถอน membership + direct grants)
- **duct runtime ไม่มี SELECT บน `audit_logs`** → `SET ROLE` แล้วคำนวณ hash chain ไม่ได้ → ทางออกคือเขียนในนาม Core runtime (ยอมรับว่า `duct_audit_boundary` เป็น app-level แล้ว — ดู release notes)
- **ปิด trigger เพื่อ cleanup**: ต้อง disable → delete (commit) → enable **คนละ transaction** ถ้ามี pending trigger events
- **pg_dump/restore บน Windows**: ใช้ background + poll `pg_isready`, อย่าใช้ `-w` นาน ๆ

## 9. ผู้รับผิดชอบ

| ด้าน | ผู้เซ็น |
|---|---|
| DBA / migration & fingerprint | hermes-developer + จอย (รัน) |
| Security / RLS / grants | hermes-security |
| QA / UAT / smoke | hermes-qa |
| Go/No-Go + maintenance window | MaxWell |
