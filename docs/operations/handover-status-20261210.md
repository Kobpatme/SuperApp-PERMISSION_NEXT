# Handover status — Permission Next (2026-12-10)

ขอบเขต: สถานะที่ตรวจเองบนเครื่องนี้ ณ commit `d5c51b2` บน branch `codex/system-improvements-round-1`
(HEAD = `origin/main` = `origin/codex/system-improvements-round-1`). เอกสารนี้ไม่ใช่การอนุมัติ deploy
และไม่แทน [release checklist](release-checklist.md) ซึ่งยังเปิดทุกข้อระดับ production.

## 1) หลักฐานที่รันจริงในรอบนี้

| คำสั่ง | ผล |
|---|---|
| `npm run verify` | exit 0 · lint/typecheck ผ่าน · unit 7,649 passed / 5 skipped (249 passed / 1 skipped files) · privilege inventory 5 passed · CSS 559 files 0 violations · import closure 791 files · fixture 6 passed |
| `npm run dev` + `curl :3000/login` | HTTP 200 `<title>เข้าสู่ระบบ \| Permission Next</title>` |
| `curl :3000/api/health` | `status=ready`, `databaseReachable=true`, `auditHashConfigured=true`, `nasBridge=false` (คาดหมายเมื่อไม่มี bridge) |
| `git status` | working tree สะอาด (ไฟล์ probe/ภาพ/สคริปต์เฉพาะเครื่องถูก ignore ที่ `/scratch/`) |

`npm run verify` ต้องรัน **โดยไม่ source `.env.local`** (health/auth tests assert env ว่าง).

## 2) ความสะอาดของ repo ที่ปรับในรอบนี้ (commit `d5c51b2`)

- ลบไฟล์ที่หลุดเข้า git จากอุบัติเหตุ path (`c：/Users/.../phase0-signoff.json`) — สำเนาเก็บไว้ที่ scratch local
- ย้าย evidence ที่ tracked อยู่นอกที่: `.data/audit-2026-12-01/*` (37 ไฟล์) และ `.data/duct-migration/phase3a-fix.md`
  → `docs/evidence/audit-2026-12-01/`, `docs/evidence/duct-migration/` ทำให้ `.data/` ไม่มี tracked file เหลือ
- track `src/__security_evidence__/f06-audit-evidence.test.ts` (describe.skip, ใช้ disposable DB เท่านั้น)
  และแทนรหัสลับในเทสต์ด้วยค่าสังเคราะห์ `"x".repeat(32)`
- `.gitignore`: เพิ่ม `/scratch/`, `/gu-*.mjs`, `c：/`, `c:/`
- ลบ git worktree ที่ merge แล้ว (`wt/t_28b631ac`, `wt/rls-r3`) พร้อมตรวจว่าไฟล์ dirty ทุกไฟล์มีเนื้อหาตรงกับ HEAD ก่อนลบ

## 3) ความสะอาดของเครื่อง/ฐานข้อมูล

- ลบฐานข้อมูลชั่วคราวที่ test รั่วไว้ 13 ตัว (`permission_next_audit_retention_<epoch>`, รวม ~200 MB)
  คงไว้เฉพาะฐานที่มีสคริปต์สร้างใหม่ได้: `permission_next_audit_retention_test`, `permission_next_po_test`,
  `permission_next_ux_test`, `permission_next_car_booking_test`, `permission_next_position_scope_test`
- ปิด process ค้าง 36 ตัว (`next start` / `run-with-nas.cjs start` จาก session 8 ธ.ค.) ที่ยึด port 34xx และล็อก worktree
- คงเหลือ process ที่ตั้งใจเปิด: `npm run dev` บน `127.0.0.1:3000` + NAS bridge `127.0.0.1:8766`

## 4) ยังค้าง (local — ต้องอนุมัติก่อนทำ)

- **Drift ระหว่าง DB ที่แอปใช้กับ migration ในโค้ด**: `.env.local` ชี้ `permission_superapp_staging_20261104_1157`
  ซึ่ง ledger ถึง `0100` (99 rows) แต่ `permission_superapp_dev` ถึง `0102` (101 rows)
  ผลคือ `core_module_settings` บน staging ไม่มี `permission-out`/`site-facility` → สองโมดูลนั้นยังปิดบนเครื่องนี้
  ทางแก้ที่ตรงกับผังฐานข้อมูล: สร้าง staging ใหม่จาก `permission_superapp_dev` (ต้องอนุมัติ เพราะเป็นการ drop/สร้างฐาน)
  หรือ apply `0101`, `0102` ลง staging ตรง ๆ
- ไฟล์ probing/ภาพ QA ของรอบก่อน ๆ ยังอยู่ที่ `scratch/` (local-only ตาม `.gitignore`) — เก็บไว้เป็นหลักฐานย้อนหลัง

## 5) สำหรับทีมที่รับงาน deploy (ไม่ใช่งานของ repo)

- `.gitlab-ci.yml` stage `verify` เขียวครบ (quality / po_database / secret_scan) แต่ stage `build` ล้มที่ DinD
  (`open /certs/client/ca.pem: no such file`) → ต้องแก้ runner ฝั่ง server ตาม
  [CI runner requirements](ci-runner-requirements.md); `deploy_todo_it` ยังเป็น manual placeholder `exit 1`
- ห้ามใช้ `npm run verify` แทน release gate: ข้อ production ใน [release checklist](release-checklist.md)
  (data profile, live migration dry run, RLS negative-path, backup/restore production, load/a11y, monitoring)
  ยังไม่มีผู้รับผิดชอบลงนาม
