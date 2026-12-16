# แผนปิดงานถึงProduction Grade — Permission Next (2026-12-16)

เป้าหมาย: ปิด [release checklist](../operations/release-checklist.md) ครบ 10/10 ด้วยหลักฐานที่ตรวจซ้ำได้บน environment จริง ไม่ใช่แค่ `npm run verify` ผ่าน

นิยาม "production grade" ของแผนนี้ = ทุกข้อต่อไปนี้เป็นจริงพร้อมหลักฐาน

1. `npm run verify` เขียวบน commit ที่ push แล้ว และ CI (`quality` / `po_database` / `secret_scan` / `build`) เขียวครบ
2. e2e เต็มชุด (765 เคส) และ integration/DB suites ผ่านครบแบบ fresh run โดย QA ตรวจอิสระ
3. release checklist 10/10 ถูกเซ็นโดยเจ้าของที่ระบุ ไม่มีข้อไหนติ๊กแทนด้วยหลักฐาน local
4. มี UAT จากเจ้าของโมดูลจริง และมีบันทึกการตัดสินกฎธุรกิจ (KPI / เงินประกัน / ราคา / identity)
5. มี runbook ที่ซ้อมแล้ว: deploy, rollback, backup/restore, monitoring + on-call, incident

## สถานะตั้งต้น (16 ธ.ค. 2026, ตรวจโดย Joy)

- `npm run verify` exit 0 บน working tree: lint/typecheck, unit 7,669 passed / 5 skipped (251 ไฟล์), CSS 561 ไฟล์ 0 violations, import closure 783, privilege inventory 5/5, fixture 6/6
- **ยังไม่ commit**: 45 ไฟล์แก้ (+867 บรรทัด) + 34 ไฟล์ใหม่; commit ล่าสุด 11 ธ.ค.; branch `codex/system-improvements-round-1` ahead `github/codex/system-improvements-round-1` 3 commits
- **e2e เต็มชุดยังไม่ผ่าน**: รอบ 14 ธ.ค. timeout 1800s + fixture compile failure; ผ่านเฉพาะ login-transition + error-presentation 16/16
- **DB integration ยังไม่เขียว**: `test:car:import` / `test:car:uat` / `test:car:services` ล้มที่สิทธิ์ role test DB (`permission denied for table car_booking_cars`); position-scope ผ่าน 3
- **CI build ล้ม**: stage `build` (DinD `/certs/client/ca.pem`), `deploy_todo_it` เป็น placeholder `exit 1`
- **DB drift**: `.env.local` ชี้ `permission_superapp_staging_20261104_1157` (ledger ถึง 0100) แต่โค้ดถึง 0102 → `permission-out`, `site-facility` ปิดบนเครื่องนี้
- **release checklist 10/10 ยังเปิด** (ติ๊กได้เฉพาะ checklist ย่อย local 3 ข้อ)
- ยังไม่มี human UAT; OQ-001, OQ-002, OQ-003, OQ-004, OQ-005, OQ-006, OQ-008, OQ-009, OQ-011 ยังไม่มีคำตอบ

## Phase P0 — ปิด repo ให้สะอาดและพิสูจน์ได้ (Owner: Joy + hermes-developer, ตรวจ: hermes-reviewer)

| # | งาน | Gate / DoD |
|---|---|---|
| P0.1 | ตรวจ diff 45 ไฟล์ให้เป็นชุด commit ตามหัวข้อ (security G1/G4/G7, login, audit, work read-model, UX, car-booking) | reviewer ตรวจ diff อิสระ ไม่มีไฟล์นอก scope / ไม่มี secret |
| P0.2 | commit + push ขึ้น remote (ต้องอนุมัติ MaxWell) | CI `verify` stage เขียวบน commit นั้น |
| P0.3 | แก้ DB drift: สร้าง staging ใหม่จาก `permission_superapp_dev` หรือ apply 0101–0102 (ต้องอนุมัติเพราะแตะ DB) | ledger ตรง 102, `permission-out`/`site-facility` แสดงใน Admin |
| P0.4 | อัปเดต `docs/implementation-status.md` + handover ให้ตรงสถานะจริง | เอกสารอ้างหลักฐานได้ ไม่มี claim เกินจริง |

## Phase P1 — e2e + integration เขียวครบ (Owner: hermes-developer + hermes-qa)

| # | งาน | Gate / DoD |
|---|---|---|
| P1.1 | แก้ fixture compile failure และรัน e2e เต็มชุด (765) บน `e2e-server` ที่ fresh + test-only session | exit 0, จำนวนผ่าน/ข้าม/ล้ม รายงานครบ, ไม่มี timeout |
| P1.2 | แก้สิทธิ์ role test DB ให้ `test:car:*` รันได้ แล้วรัน import/uat/services/schema | ทุก suite exit 0 บน DB ที่สร้างใหม่ |
| P1.3 | รัน integration ชุดอื่น (duct, position-scope, admin-delete, permission-out) ในรอบเดียว | ทุกชุด exit 0 พร้อมหลักฐาน |
| P1.4 | QA ตรวจอิสระทั้งชุด (ไม่ใช่ developer ตรวจเอง) | QA PASS เป็นลายลักษณ์ พร้อม evidence path |

## Phase P2 — CI/CD ใช้งานได้จริง (Owner: hermes-devops, ต้องอนุมัติจาก IT/runner)

| # | งาน | Gate / DoD |
|---|---|---|
| P2.1 | แก้ runner ให้ stage `build` ผ่าน (TLS ca.pem / DinD) ตาม [ci-runner-requirements](../operations/ci-runner-requirements.md) | `container_build` เขียวบน runner จริง |
| P2.2 | ทำให้ CI รัน integration + e2e ตามที่計画 §8.3 ระบุ (ไม่ใช่แค่ lint/typecheck/unit) | pipeline ครบทุก stage บน MR |
| P2.3 | แทน `deploy_todo_it` ด้วย manual deploy job ที่ผูก environment + approval | job ทำงานได้จริงหรือถูก disable อย่างมีเอกสาร |
| P2.4 | ตรวจ `npm audit --omit=dev`, gitleaks, dependabot/renovate | 0 critical/high, secret scan ผ่าน |

## Phase P3 — Staging rehearsal บน environment จริง (Owner: hermes-devops + Ops/IT)

ต้องได้คำตอบ OQ-001 (production inventory) และ OQ-011 (environment ที่ใช้ทดสอบ) จาก MaxWell ก่อนเริ่ม

| # | งาน | Gate / DoD |
|---|---|---|
| P3.1 | เตรียม production-like host (Docker + Postgres 17) ตาม [on-premise-deployment](../operations/on-premise-deployment.md) | compose ขึ้นได้, `/api/health` ready |
| P3.2 | Migration dry run จาก backup production-like + `npm run check:predeploy` | ทุก check ผ่าน, reconciliation ตัวเลขตรง, บันทึกเวลา/ขนาด |
| P3.3 | RLS/authorization negative-path ด้วย runtime role (ไม่ใช่ owner/BYPASSRLS) | test ชุด negative ผ่านครบ, ไม่มีข้อมูลรั่ว |
| P3.4 | Backup/restore drill แบบแยก environment | restore สำเร็จ, counts ตรง, จับเวลาได้ |
| P3.5 | Deploy container + rollback rehearsal (ปิดโมดูล/ย้อน image) | ทำได้ทั้งสองทาง, runbook ตรงกับที่ทำจริง |
| P3.6 | Monitoring/alert + on-call/incident ownership | alert ทดสอบแล้ว, มีชื่อผู้รับผิดชอบ |
| P3.7 | ตรวจ secrets/domains/storage/M365/NAS บน target จริง | ค่าจริงผ่าน zod, health ครบ |

## Phase P4 — Security & compliance (Owner: hermes-security + เจ้าของข้อมูล)

| # | งาน | Gate / DoD |
|---|---|---|
| P4.1 | Threat model + privacy/retention review (OQ-003) | เอกสารอนุมัติ, retention/audit policy ชัด |
| P4.2 | Load test ตาม volume จริง (OQ-009, <100 users) | ผลผ่าน target ที่ตกลง, บันทึก index/query plan |
| P4.3 | Accessibility audit WCAG 2.2 AA + browser matrix | axe 0 violations หน้าหลักทั้งหมด, keyboard/reflow ผ่าน |
| P4.4 | ตรวจ dependency/container image (non-root, image size) | ผ่านเกณฑ์ที่ตกลง |

## Phase P5 — UAT และการตัดสินกฎธุรกิจ (Owner: MaxWell + เจ้าของโมดูล, ประสาน: hermes-product)

| # | งาน | Gate / DoD |
|---|---|---|
| P5.1 | ระบุตัวแทน UAT ต่อโมดูล (OQ-008) และเขียนสคริปต์ UAT | มีรายชื่อ + สคริปต์ที่รันได้ |
| P5.2 | UAT: login/RBAC/Admin, Work/KPI, Buildings, Guarantees, Car booking, Duct rental, Cable PEA/MEA | ผล UAT ลงนามต่อโมดูล |
| P5.3 | ยืนยันกฎธุรกิจ: KPI (OQ-004), เงินประกัน (OQ-005), ราคา/ภาษี (OQ-012), identity crosswalk (OQ-006) | มติเป็นเอกสาร ผูกกับเวอร์ชัน |
| P5.4 | ตัดสินเรื่องข้อมูลจริง/legacy cutover (OQ-002, OQ-007, OQ-010) | แผนย้ายข้อมูลหรือแผนคง legacy ที่อนุมัติ |

## Phase P6 — Release sign-off (Owner: MaxWell)

- เซ็น release checklist 10/10 โดยอ้าง evidence ของ P0–P5
- ประกาศวัน deploy + windows + rollback plan + ผู้รับผิดชอบ on-call
- หลัง deploy: smoke test ตาม runbook + ตรวจ health/audit/alert

## Critical path

P0.1 → P0.2 → P1.1/P1.2 → P1.4 → P2.1 → P3.1 → P3.2 → P3.3/P3.4 → P4 → P5 → P6

งานที่ขนานได้: P1 กับ P2 (คนละคน), P4.1/P4.4 กับ P3, P5.1 เตรียมล่วงหน้าได้ก่อน P3 จบ

## สิ่งที่ MaxWell ต้องตัดสินก่อนเริ่ม

1. อนุมัติ push งาน 45 ไฟล์ขึ้น remote (P0.2)
2. อนุมัติการแก้ DB drift ของ staging (P0.3)
3. ตอบ OQ-001 / OQ-011: production target และ environment ที่ใชซ้อม (P3)
4. ตัวแทน UAT ต่อโมดูล (OQ-008) และเจ้าของกฎ KPI/เงินประกัน/ราคา (P5)
5. นโยบาย retention/privacy (OQ-003) (P4.1)
6. ใครรับผิดชอบ runner/CI ฝั่ง server และ monitoring/on-call

## ความเสี่ยงหลักและทางถอย

- **ไม่มี runner ที่ build ได้** → P2.1 อาจต้องรอ IT; ทางเลี่ยง: build image บนเครื่อง staging แล้ว push registry ด้วยมือ พร้อมบันทึกว่าเป็น manual
- **ไม่มี target environment** → P3 ทั้งเฟสหยุด; ห้ามใช้ local staging แทนการเซ็น checklist
- **UAT ไม่มีคนมา** → ใช้สคริปต์ UAT ที่เตรียมไว้รันกับตัวแทนขั้นต่ำ และคง legacy read access ไว้
- **DB drift / migration** → ทุกการแตะ DB ต้องมี backup ก่อนและขออนุมัติ; ห้าม force apply
 
