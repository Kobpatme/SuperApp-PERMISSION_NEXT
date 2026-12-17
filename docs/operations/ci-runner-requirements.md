# CI Runner Requirements — Known Infrastructure Blocks

สถานะ: **verify stage เขียวครบแล้ว** (quality / po_database / secret_scan) — **repo แก้ฝั่ง client แล้ว (non-TLS DinD)** เหลือ runner ต้องเป็น privileged DinD บน job network เดียวกัน หรือใช้ทางเลือก Kaniko/Buildah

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

**การแก้ฝั่ง repo (เสร็จแล้ว, 2026-12-17)**
`.gitlab-ci.yml` เปลี่ยนเป็น non-TLS DinD ภายใน job network:
```
DOCKER_HOST: tcp://docker:2375
DOCKER_TLS_CERTDIR: ""
# DOCKER_TLS_VERIFY และ DOCKER_CERT_PATH ถูก unset ขึ้นอยู่กับ non-TLS
```
- `.docker_job` / `container_build` / `registry_push` ใช้ค่าเหล่านี้ผ่าน `variables` ทั้งไฟล์ (บรรทัด 4–11)
- คำอธิบายและเงื่อนไข runner อยู่ใน `.docker_job` comment (บรรทัด 54–58)

**สิ่งที่ IT/ops ต้องทำ (เลือกหนึ่งทาง)**
1. **Privileged DinD + shared network (แนะนำ, ตรงกับ CI ที่เขียนไว้):** ตั้ง GitLab Runner (docker executor) ให้ job container เป็น privileged และ service `docker:28-dind` รันบน job network เดียวกัน — ตาม GitLab DinD docs
2. **Non-TLS DinD (repo แก้แล้ว):** ใช้ service `docker:28-dind` แบบไม่ใช้ TLS (`DOCKER_TLS_CERTDIR: ""`, `DOCKER_HOST: tcp://docker:2375`) — **ต้องมี security review** เพราะ registry ภายในและ traffic ใน job network ไม่ได้เข้ารหัส
3. **Runner ที่ build image ได้เอง:** ใช้ Kaniko/Buildah หรือ registry buildx บน runner ที่ไม่ต้อง privileged (ต้องแก้ CI เช่นกัน)

**ข้อควรพิจารณา non-TLS (Security Notes)**
- Traffic ระหว่าง job container ↔ DinD service ไม่ได้เข้ารหัส (plain HTTP บน port 2375) — เหมาะกับ trusted runner network เท่านั้น
- Registry ภายใน (internal registry) ต้องเข้าถึงได้จาก runner network โดยไม่ต้องผ่าน TLS termination เพิ่มเติม
- หาก runner ไม่ได้ isolate job network ให้พิจารณา MITM risk ระหว่าง job เดียวกัน
- ทางเลือกที่ปลอดภัยกว่า: ใช้ Kaniko/Buildah rootless บน runner ที่รองรับ (ไม่ต้อง privileged, ไม่ต้อง TLS cert mount)

**วิธี Retry / ตรวจผลหลัง IT แก้ runner**
1. ไปที่ pipeline ล่าสุดบน GitLab (branch `codex/system-improvements-round-1` หรือ `main`)
2. กด **Retry** เฉพาะ stage `build` (job `container_build`) — หรือ push commit ใหม่
3. ถ้า `container_build` เขียว → `registry_push` จะรันต่ออัตโนมัติ (tag `latest` เฉพาะ default branch)
4. ตรวจ artifact `images.tar.gz` ใน `container_build` และ image tags ใน registry

## 2) สถานะ verify stage (อ้างอิง)

| Job | ผล | หมายเหตุ |
|---|---|---|
| quality | ✅ success | lint + typecheck + unit tests + documents/deployment/kpi + **CSS quality + import closure + predeploy + audit high** |
| po_database | ✅ success | fixture seed 237 แถว + role/audit-secret bootstrap สำหรับ cluster สด |
| secret_scan | ✅ success | gitleaks 293 commits, 0 findings (มี `.gitleaksignore` เฉพาะ false positive เอกสาร) |

## 3) บทเรียนที่ควรอยู่ใน fixture (กัน regression)
- cluster สดต้องมี role `permission_core_app` (login) + `permission_car_booking_runtime` (nologin) ก่อน apply migration 0092/0101
- ต้องตั้ง `AUDIT_HASH_SECRET` (≥32 chars) ไม่งั้น audit chain insert ได้ hash = null แล้วล้มด้วย `AuditChainIntegrityError`
- teardown ของ `po_lines` ห้าม DELETE (guard 0063) — ใช้ สถานะ `closed` แทน
- seed ต้องใช้ id แบบ deterministic (เช่น ผูก `source_row_number`) เพราะ query เรียง `order by po_number, id` — UUID สุ่มทำให้ assertion ไม่คงที่

## 4) ข้อจำกัดที่ยังไม่ได้ทดสอบกับ runner จริง
- เครื่องพัฒนานี้ **ไม่มี Docker daemon** (มีแค่ CLI) จึงทดสอบ `docker`/pipeline ด้วย GitLab runner จริงไม่ได้
- การทำงานของ non-TLS DinD, privileged service, artifact transfer, registry push **ยังไม่ได้ยืนยันบน GitLab runner จริง** — IT ต้อง validate เองหลังตั้งค่า runner
- `deploy_todo_it` ยังคงเป็น manual placeholder (`exit 1`) — ไม่มีการ deploy จริงใน pipeline นี้