# GL release preparation — 2026-12-10

ขอบเขต: local PostgreSQL `127.0.0.1:5432`; source `permission_superapp_staging_20261104_1157` อ่านอย่างเดียว; restore ลง `permission_next_restore_drill` ซึ่งสร้างและลบในรอบนี้ ไม่ใช่ production/staging restore. Branch `codex/system-improvements-round-1`, HEAD `5bdb7f4`. เวลาตาม Asia/Bangkok (+07:00). ไม่มีการ source `.env.local`; `check:predeploy` อ่านเองผ่าน dotenv และใช้ read-only transaction ตามสคริปต์.

| หัวข้อ | คำสั่งที่รัน (จาก root; `PG=.data/pg17-portable/pgsql/bin`) | Exit code | ผลจริง |
|---|---|---:|---|
| Source ก่อน dump | `$PG/psql.exe -h 127.0.0.1 -p 5432 -U postgres -d permission_superapp_staging_20261104_1157 -AtX -c 'SELECT current_database(), (SELECT count(*) FROM public.profiles), (SELECT count(*) FROM public.buildings), (SELECT count(*) FROM public.guarantee_work_items), (SELECT count(*) FROM public.schema_migrations)'` | 0 | `permission_superapp_staging_20261104_1157|15|925|51|99` เวลา 09:47:52 |
| Backup | `node .data/backups/backup-staging.mjs` | 0 | 09:48:12, dump `.data/backups/staging/permission_superapp_staging_20261210-0948.dump` 2,897,208 bytes; script rotated 1 old matching dump and retained 5. ไฟล์ dump อยู่ใน ignored local storage ไม่ได้แนบ Git |
| Dump listing | `$PG/pg_restore.exe -l .data/backups/staging/permission_superapp_staging_20261210-0948.dump` (นับด้วย `wc -l` และ `awk '/^[0-9]+;/{n++}END{print n}'`) | 0 (ทั้งสอง pipeline: `0 0`) | 1,436 บรรทัดรวม header, 1,421 TOC entries. `stat` exit 0: 2,897,208 bytes, mtime 09:48:11 +07:00 |
| Source หลัง dump | `psql` ด้วย query เดิม | 0 | `15|925|51|99`; ไม่มี drift ของตัวเลขที่ตรวจระหว่างก่อน/หลัง dump (ไม่ใช่การพิสูจน์ row-level snapshot ทุกตาราง) |
| สร้างฐานซ้อม | `$PG/createdb.exe -h 127.0.0.1 -p 5432 -U postgres -T template0 permission_next_restore_drill` | 0 | readback `SELECT datname FROM pg_database WHERE datname='permission_next_restore_drill'` exit 0 พบฐานชื่อดังกล่าว; ก่อนสร้าง query เดียวกัน exit 0 ไม่พบฐาน |
| Restore | `$PG/pg_restore.exe --exit-on-error -h 127.0.0.1 -p 5432 -U postgres -d permission_next_restore_drill .data/backups/staging/permission_superapp_staging_20261210-0948.dump` | 0 | 09:48:45–09:48:58, ไม่ใช้ `--create` และชี้ `-d` ไปที่ฐานชั่วคราวเท่านั้น |
| นับฐานกู้คืน | `$PG/psql.exe ... -d permission_next_restore_drill -AtX -c 'SELECT current_database(), (SELECT count(*) FROM public.profiles), (SELECT count(*) FROM public.buildings), (SELECT count(*) FROM public.guarantee_work_items), (SELECT count(*) FROM public.schema_migrations), (SELECT count(*) FROM pg_constraint WHERE connamespace = (SELECT oid FROM pg_namespace WHERE nspname = '\''public'\'') AND NOT convalidated)'` | 0 | `permission_next_restore_drill|15|925|51|99|1`; source หลัง restore exit 0: `15|925|51|99` ตรงทุกตัวเลข. TOC 1,421 เป็น object/archive entries ไม่ใช่จำนวน migration: restored ledger มี 99 rows (เปรียบเทียบกับ source 99). Constraint ที่ยังไม่ validated คือ `roles_reserved_code_system_check` ทั้ง source/restore (readback queries exit 0); ไม่ได้แก้ |
| ลบฐานซ้อม | `$PG/dropdb.exe -h 127.0.0.1 -p 5432 -U postgres permission_next_restore_drill` | 0 | readback `SELECT count(*) FROM pg_database WHERE datname='permission_next_restore_drill'` exit 0 ได้ `0` |
| Predeploy | `npm run check:predeploy` | 0 | 09:49:32–09:49:36; target ที่พิมพ์โดยสคริปต์คือ `permission_superapp_staging_20261104_1157`; PASS 7/7: migration-ledger 0094→0095→0096, role-attributes, table-grants (11 ตาราง), audit-policy, enabled-triggers, audit-chain-sequences, duct-objects (11 ตาราง, 38 functions, 25 executable). ไม่ใช่ dry-run ของ migration จริงหรือ target production |
| Deployment config | `npm run test:deployment` | 0 | 09:49:43–09:49:46; tests 4, pass 4, fail 0, duration 216.6427ms |
| Production build | `npm run build` | 0 | 09:49:50–09:52:12; compiled 12.6s, TypeScript 24.2s, static generation 25/25 ใน 1997ms; เป็น build บนเครื่อง ไม่ใช่ container deploy |

## Verdict และขอบเขตที่ยังเปิด

- ยืนยัน **local staging backup + restore drill** ด้วย dump ใหม่, archive TOC, counts เทียบก่อน/หลัง และลบฐานชั่วคราวแล้ว; ไม่ได้ยืนยัน backup ของ production, attachments, checksum รายไฟล์, RPO/RTO หรือ login/RBAC ของฐานกู้คืน. รอ Ops/เจ้าของระบบสำหรับ target และ backup set จริง.
- ยืนยัน **read-only local predeploy catalog check** ผ่าน 7/7; ยังไม่ใช่ live migration dry run/reconciliation หรือ approval; รอ DBA/Ops และเจ้าของระบบใน target ที่กำหนด.
- ยืนยัน **deployment configuration tests + local build** ผ่าน; ยังไม่ได้ซ้อม container deployment, module rollback, migration rollback หรือ smoke test หลัง deploy. เครื่องนี้ไม่มี Docker ตามข้อมูลเจ้าของและไม่ได้ติดตั้ง; container rehearsal ยังไม่ได้ยืนยัน. รอ Ops/เจ้าของระบบจัด environment และแผน rollback.
- ไม่มี production approval, UAT, security/RLS negative-path, accessibility/load/browser acceptance, secrets/integration verification หรือ on-call assignment ในงานนี้. QA ตรวจแยก ไม่ได้อ้างว่า QA ผ่าน.

## Ship gate — รอบแรก (ก่อนแก้ test อาคาร)

`npm run verify` จาก repo root โดยไม่ source `.env.local`: **exit 1**, เวลา 09:53:57–10:00:56 +07:00. `lint` และ `typecheck` ผ่าน แต่ unit subset: 2 failed / 7,646 passed / 5 skipped (250 files: 2 failed, 247 passed, 1 skipped). Failure แรก `src/app/(platform)/buildings/buildings-workspace.render.test.tsx > keeps building controls, list rows and editor geometry within rollout targets`: assertion ต้องการ `.building-form-page { max-inline-size:min(100%,1200px);` แต่ CSS จริงใช้ `max-inline-size:none`. Failure ที่สอง `src/presentation-width.regression.test.tsx > renders the real Add Building page with a create-only screen marker`: assertion ต้องการ `.building-form-page { min-width:0; max-width:1280px` แต่ CSS จริงใช้ `max-width:none`. เป็นข้อขัดกันใน test/CSS ของอาคารซึ่งอยู่นอก scope งานนี้; ไม่แก้เพื่อให้ gate ผ่าน. เนื่องจาก `&&` ใน verify, gate หลัง Vitest (`test:db:privilege-inventory`, `check:css`, `check:imports`, import-closure fixture) **ไม่ได้รันในรอบนี้**. Release gate exit 0 จึงยังไม่สำเร็จ; รอเจ้าของงานอาคารแก้ assertion/contract ให้ตรงกับข้อกำหนดจริง แล้ว rerun verify.

ข้อความคัดเฉพาะบรรทัดที่เกี่ยวข้องจาก output จริงของ `npm run verify` (ไม่ใช่ raw log ต่อเนื่อง 20 บรรทัด):
```text
 FAIL  src/app/(platform)/buildings/buildings-workspace.render.test.tsx > BuildingsWorkspace rendered contract > keeps building controls, list rows and editor geometry within rollout targets
AssertionError: expected '/* Buildings-owned composition; all v…' to contain '.building-form-page { max-inline-size…'
- .building-form-page { max-inline-size:min(100%,1200px);
+ .building-form-page { min-width:0; max-width:none; margin:0; padding:var(--space-5); color:var(--color-text); }
 ❯ src/app/(platform)/buildings/buildings-workspace.render.test.tsx:187:26

 Test Files  2 failed | 247 passed | 1 skipped (250)
      Tests  2 failed | 7646 passed | 5 skipped (7653)
   Start at  09:58:35
   Duration  140.34s (import 47%, environment 26%, transform 14%, tests 13%, worker 1%)
verify_exit=1
2026-12-10T10:00:56+07:00
```
ข้อความ CSS `+` ด้านบนเป็นตัวอย่างบรรทัดที่เกี่ยวข้องจาก diff output ที่ยาวมาก ไม่ใช่ raw log ครบทุกบรรทัด.

## Ship gate — rerun หลัง owner แก้ test อาคาร

เจ้าของงานยืนยัน contract `max-width:none` แล้ว; การ์ด GL-DEV-FIXTEST (`t_2542acdb`) แก้ assertions สองจุดแยกจากงานนี้. รัน `npm run verify` ใหม่จาก repo root โดย **ไม่ source `.env.local`** เวลา **10:30:09–10:35:36 +07:00, exit 0**. [Raw command output](verify-20261210.log) (ไฟล์ log มี 78 บรรทัด; บรรทัดท้าย 20 บรรทัดอยู่ที่ 59–78). ผลจริง: Vitest **249 passed / 1 skipped files; 7,648 passed / 5 skipped tests**; DB privilege inventory **5 passed**; CSS quality **559 files, 0 violations**; import closure **789 files OK**, fixture **6 passed**. `lint` และ `typecheck` ผ่านตามลำดับ `&&` ของ script. ผลรอบแรก exit 1 ด้านบนเก็บไว้เป็นประวัติ ไม่ใช่สถานะ gate ล่าสุด.

| หัวข้อ | คำสั่ง | Exit code | หลักฐาน |
|---|---|---:|---|
| Gate สุดท้าย | `npm run verify` | 0 | [verify-20261210.log](verify-20261210.log), เวลา 10:30:09–10:35:36 +07:00 |

**Verdict:** ปิดได้เฉพาะ local subitems ทั้งสามใน checklist และ ship gate ของงานเอกสารนี้; parent production gates ยัง unchecked และรอผู้รับผิดชอบตาม checklist. ไม่ใช่ QA pass หรืออนุมัติ deploy production; container rehearsal ยังไม่ได้ยืนยัน.
