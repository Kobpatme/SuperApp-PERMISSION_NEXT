# CI Runner Requirements — Known Infrastructure Blocks

สถานะ: **verify stage เขียวครบแล้ว** (quality / po_database / secret_scan) — เหลือเฉพาะขั้น `build` ที่ติดข้อจำกัดของ runner ซึ่งแก้ฝั่ง server ไม่ใช่ใน repository

## 1) container_build — Docker-in-Docker TLS cert ไม่ถูก mount (KNOWN-INFRA, 2026-12-10)

**อาการ (pipeline #1458, main @ `c431080`)**
- Job: `container_build` (job 4578) — https://gitlab.uih.cloud/kobpat/permission-next/-/jobs/4578
- ล้มทันทีที่ `before_script`:
  ```
  $ docker info
  Failed to initialize: unable to resolve docker endpoint:
  open /certs/client/ca.pem: no such file or directory
  ```
- `registry_push` / `deploy_todo_it` ถูก skip ต่อท้าย

**สาเหตุ**
`.gitlab-ci.yml` ตั้งค่า DinD แบบ TLS ตาม default recipe:
```
DOCKER_HOST: tcp://docker:2376
DOCKER_TLS_CERTDIR: /certs
DOCKER_TLS_VERIFY: "1"
DOCKER_CERT_PATH: /certs/client
```
แต่ runner ไม่ได้ mount volume `/certs/client` จาก service `docker:28-dind` (หรือ runner ไม่ได้อยู่ใน privileged DinD mode) จึงไม่มีไฟล์ `ca.pem`

**สิ่งที่ IT/ops ต้องทำ (เลือกหนึ่งทาง)**
1. **Privileged DinD + shared certs (แนะนำ, ตรงกับ CI ที่เขียนไว้):** ตั้ง GitLab Runner (docker executor) ให้ job container เป็น privileged และมี volume `/certs/client` ร่วมกับ service container — ตาม GitLab DinD docs
2. **Non-TLS DinD:** เปิด service `docker:28-dind` แบบไม่ใช้ TLS (`DOCKER_TLS_CERTDIR: ""`, `DOCKER_HOST: tcp://docker:2375`) — ต้องแก้ `.gitlab-ci.yml` และต้องมี security review เพราะ registry ภายใน
3. **Runner ที่ build image ได้เอง:** ใช้ Kaniko/Buildah หรือ registry buildx บน runner ที่ไม่ต้อง privileged (ต้องแก้ CI เช่นกัน)

**ข้อควรรู้**
- `TODO(IT)` ใน `.gitlab-ci.yml` ระบุเรื่องนี้ไว้แล้ว (lines ~4-7 และ ~48-51) — ไม่ใช่ regression ใหม่
- `deploy_todo_it` เป็น **manual placeholder** ที่ `exit 1` — ยังไม่มีการ deploy จริงใน pipeline นี้
- หลัง IT แก้ runner แล้ว: กด Retry เฉพาะ stage `build` ของ pipeline ล่าสุด หรือ push ใหม่ → `container_build` → `registry_push` (tag `latest` เฉพาะ default branch)

## 2) สถานะ verify stage (อ้างอิง)
| Job | ผล | หมายเหตุ |
|---|---|---|
| quality | ✅ success | lint + typecheck + unit tests + documents/deployment/kpi |
| po_database | ✅ success | fixture seed 237 แถว + role/audit-secret bootstrap สำหรับ cluster สด |
| secret_scan | ✅ success | gitleaks 293 commits, 0 findings (มี `.gitleaksignore` เฉพาะ false positive เอกสาร) |

## 3) บทเรียนที่ควรอยู่ใน fixture (กัน regression)
- cluster สดต้องมี role `permission_core_app` (login) + `permission_car_booking_runtime` (nologin) ก่อน apply migration 0092/0101
- ต้องตั้ง `AUDIT_HASH_SECRET` (≥32 chars) ไม่งั้น audit chain insert ได้ hash = null แล้วล้มด้วย `AuditChainIntegrityError`
- teardown ของ `po_lines` ห้าม DELETE (guard 0063) — ใช้ 상태 `closed` แทน
- seed ต้องใช้ id แบบ deterministic (เช่น ผูก `source_row_number`) เพราะ query เรียง `order by po_number, id` — UUID สุ่มทำให้ assertion ไม่คงที่
