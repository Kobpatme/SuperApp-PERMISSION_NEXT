# Threat Model — SuperApp Permission Next (internal web app)

สถานะเอกสาร: **ร่างสำหรับให้ Security / เจ้าของข้อมูล / IT ตรวจและอนุมัติ** — ไม่ใช่การรับรองใด ๆ และไม่ระบุว่า release checklist ข้อใดผ่าน เขียนจากการอ่านโค้ดและเทสต์จริงใน repo เท่านั้น (อ่านอย่างเดียว ไม่แก้ไขโค้ดแอป) ทุกข้อความที่อ้างว่า "ควบคุมแล้ว" มี path อ้างอิงจริง ส่วนใดที่ยังไม่มีหลักฐานในโค้ดระบุว่า `unverified`

## 1. บริบทและขอบเขต

- ระบบ: internal web app ผู้ใช้ภายในองค์กรน้อยกว่า 100 คน, Next.js 16 + PostgreSQL, deploy on-premise โดย IT
- Branch ที่ตรวจ: `codex/system-improvements-round-1`, HEAD `3eb8e53` (working tree สะอาดตอนเริ่มงาน)
- เข้าสู่ระบบด้วยข้อมูลรับรองในระบบ (local credentials) แฮชด้วย argon2id (`@node-rs/argon2`), session คุกกี้ชื่อ `pn_session`, เดียวต่อผู้ใช้ (single session), หมดเวลาไม่ กิจกรรมตาม `AUTH_IDLE_TIMEOUT_MINUTES` (เริ่มต้น 30 นาที) และหมดอายุสัมบูรณ์ตาม `AUTH_ABSOLUTE_TIMEOUT_HOURS` (เริ่มต้น 12 ชั่วโมง)
- สิทธิ์: RBAC + ขอบเขตข้อมูล `OWN` / `TEAM` / `SELECTED_TEAMS` / `ALL` บทบาท `admin` / `manager` / `permission` / `sale` / `viewer`
- ฐานข้อมูลเชื่อมต่อด้วยบทบาทรันไทม์ `permission_core_app` (สมาชิก `permission_core_runtime` เท่านั้น, ไม่มี `BYPASSRLS`), ผู้ดูแลระบบฐานข้อมูลใช้ `superapp_migrate` (`DATABASE_URL_MIGRATE`, ห้ามอินเจกต์เข้าคอนเทนเนอร์เว็บตาม `.env.example` บรรทัด 32-33)
- ห่วงโซ่การตรวจ (`audit_logs`) แฮชโซ่ด้วย HMAC-SHA256 ภายใต้ `AUDIT_HASH_SECRET` (ต้องยาว ≥ 32 ตัวใน production มิฉะนั้น fail closed ตาม `src/lib/audit-hash.ts:28-40`)
- การกำจัดแถว audit_logs หมดอายุเป็นการเลือกใช้ (opt-in) ผ่าน `AUDIT_LOG_RETENTION_DAYS` และฟังก์ชัน `SECURITY DEFINER public.purge_audit_logs_before` ที่จำกัดให้ `permission_core_app` เรียกเท่านั้น (`supabase/migrations/0100_audit_log_retention.sql`)
- สะพานเอกสารไปยัง NAS (`/api/nas/[...path]`, ตัวแปร `PERMISSION_NAS_BRIDGE_URL` / `PERMISSION_NAS_BRIDGE_SECRET`) และการเชื่อมต่อ Microsoft 365 / SharePoint (`M365_*`)

**ขอบเขตที่ไม่อยู่ในเอกสารนี้:** โค้ดแอป `src/**`, ไมโครเกรตชัน `supabase/**`, เทสต์ฝั่งเบราว์เซอร์ `e2e/**`, สคริปต์ `scripts/**`, `package.json`, ฐานข้อมูลจริง, การ deploy การแก้ไขใด ๆ ทั้งสิ้น เอกสารนี้อ้างอิงอ่านอย่างเดียว

## 2. นักคุกคาม (Actors)

| นักคุกคาม | คำอธิบาย | แรงจูงใจหลัก |
|---|---|---|
| ผู้ใช้ภายใน (staff) | พนักงานที่มีบัญชีและ session ถูกต้อง เข้าถึงตามบทบาทและขอบเขตข้อมูลของตน | ดูแก้ไขข้อมูลเกินสิทธิ์ ต่อยอดสิทธิ์ของตนเอง |
| ผู้ดูแลระบบ (admin / platform_admin) | มีสิทธิ์ครอบคลุมทุกโมดูลและขอบเขต `ALL` | ลบหรือแก้ไขข้อมูลโดยไม่เจตนา หรือตั้งใจปกปิดร่องรอย |
| ผู้โจมตีภายนอก | โจมตีผ่านเบราว์เซอร์/เครือข่ายภายนอกองค์กร (ไม่มีบัญชีในระบบ) | ลงชื่อเข้าใช้โดยเดารหัส ขโมย session โจมตีระบบให้หยุดชะงัก |
| Insider (บุคคลภายในที่จงใจ) | พนักงานหรือผู้ดูแลที่จงใจละเมิดนโยบาย | ขโมยข้อมูลส่วนบุคคล แก้ไขหรือลบบันทึกการตรวจ ส่งออกเอกสาร |
| บริการ/บัญชีระบบ (service accounts) | `permission_core_app`, `permission_car_booking_runtime`, `superapp_duct`, KPI worker, `superapp_migrate` | รหัสผ่านรั่วไหลทำให้โจมตีผ่านตัวตนของระบบได้ |

## 3. เขตความเชื่อถือ (Trust Boundaries)

| เขต | ทิศทาง | สิ่งที่ข้ามเขต | ข้อสังเกตด้านความปลอดภัย |
|---|---|---|---|
| Browser ↔ Next.js | สองทิศทาง | คุกกี้ `pn_session` (httpOnly, sameSite=lax, secure ใน production), หัวข้อคำขอ HTTP, Origin | คุกกี้เข้าถึงไม่ได้โดย JavaScript แต่ยังอ่อนต่อ XSS; CSRF ถูกควบคุมด้วยการตรวจ Origin ตาม `APP_ORIGIN` (`src/lib/request-origin.ts`) |
| Next.js ↔ Postgres | สองทิศทาง | คำถาม SQL ผ่านบทบาท `permission_core_app` ฯลฯ, GUC `app.user_id` ต่อธุรกรรม | RLS บังคับที่ฐานข้อมูล; `app.user_id` ต้องถูกตั้งทุกธุรกรรมเขียน (`supabase/migrations/0101...` หมายเหตุบรรทัด 12-13) |
| Next.js ↔ NAS bridge | ออกจากแอปไปยังสะพานภายใน | เส้นทางเอกสาร, หัวข้อ `x-permission-bridge-secret`, รหัสผู้ใช้ผู้ประมวลผล | อนุญาตเฉพาะเส้นทางใน allowlist 3 รายการ (`src/lib/nas-bridge-access.ts`), ตรวจ path traversal (`src/lib/nas-bridge-path.ts`) |
| Next.js ↔ Microsoft 365 | ออกจากแอปสู่ Microsoft Graph | Client credentials (`M365_CLIENT_SECRET`),โทเค็นเข้าถึงแอปในหน่วยความจำ | การเรียก Graph ลงที่ host คงที่เท่านั้น (`src/lib/microsoft365/graph.ts:4,25`) ไม่เปิดให้ผู้ใช้ป้อน URL ปลายทาง |
| CI ↔ registry | สร้างและดึง images | Dockerfile, `.gitlab-ci.yml`, image tags | ยังไม่มีหลักฐานใน repo ว่าตรวจสอบลายเซ็น image หรือ SBOM → `unverified` |

## 4. ทรัพย์สินที่ต้องปกป้อง (Assets)

1. ข้อมูลรับรองในระบบ: รหัสผ่านแฮช argon2id (`public.local_credentials.password_hash`)
2. Session (`public.auth_sessions`): token hash, `last_seen_at`, `expires_at`, `revoked_at`, ipAddress/userAgent ที่ตัดความยาวแล้ว
3. ข้อมูลส่วนบุคคล: อีเมล, ชื่อที่แสดง (`public.profiles`); ข้อมูลที่อาจนำเข้าจากไฟล์ guarantee (อาจมีชื่อ/เลขบัตรประชาชน — ยังต้องยืนยันจากเจ้าของข้อมูล)
4. บันทึกการตรวจ (`public.audit_logs`) พร้อมห่วงโซ่แฮชและ `AUDIT_HASH_SECRET`
5. เอกสารอาคารบน NAS / SharePoint (ผ่านสะพาน NAS และ M365 adapter)
6. หลักฐานประกันในที่เก็บไฟล์ (`GUARANTEE_STORAGE_DIR`, เริ่มต้น `.data/guarantee-evidence`)
7. โทเค็นอัตราการเข้าสู่ระบบ (`public.auth_rate_limits`): อีเมล/IP, จำนวนครั้ง, เวลาปิดกั้น

## 5. รายการภัยคุกคามและการควบคุม

สถานะใช้คำว่า:
- `verified in code` — พบการควบคุมในโค้ดหรือmigrationที่อ่านแล้ว
- `verified by test` — พบเทสต์ใน repo ที่ครอบคลุมพฤติกรรมนี้
- `unverified` — ยังไม่มีหลักฐานในโค้ดหรือเทสต์ที่อ่านแล้ว (รอเจ้าของ/IT ยืนยัน)

### T-01 การโจมตีรหัสผ่านซ้ำ / เดารหัสผ่าน (credential stuffing / brute force) — บัญชีผู้ใช้

**นักคุกคาม:** ผู้โจมตีภายนอก, insider  
**ทรัพย์สิน:** ข้อมูลรับรองในระบบ, บัญชีผู้ใช้  
**การควบคุมที่มีอยู่:**
- แฮชรหัสผ่านด้วย argon2id (`@node-rs/argon2`, `src/app/login/actions.ts:7`); นโยบายรหัสผ่านอย่างน้อย 12 ตัว ต้องมีตัวอักษร ตัวเลข สัญลักษณ์ ไม่อยู่ในบัญชีคำผ่านทั่วไปbundled ไม่คล้ายอีเมล/ชื่อแสดง (`src/lib/password-policy.ts:3-98`)
- อัตราการเข้าสู่ระบบจำกัดต่ออีเมล (5/15 นาที) และต่อ IP (20/15 นาที); เหล่าเกิน 50 ครั้งร่วมกันเพิ่มหน่วง 2 วินาที ไม่ปิดกั้น NAT ทั้งหมด (`src/lib/auth-rate-limit.ts:8-16,69-90`)
- ล็อกบัญชี 15 นาทีหลังผิด 5 ครั้ง (`src/app/login/actions.ts:114-115`); ข้อความผิดพลาดทั่วไปไม่เปิดเผยว่าบัญชีมีอยู่หรือไม่ (`copy.auth.genericError`, `src/app/login/actions.ts:91,104,109`)
- **หลักฐานเทสต์:** `src/lib/password-policy.test.ts`, `src/lib/auth-rate-limit.test.ts`
- **สถานะ:** verified in code / verified by test  
**ช่องว่าง / ความเสี่ยงคงเหลือ:** `TRUSTED_PROXY_COUNT` เริ่มต้นที่ 0 (`.env.example:57`) หมายถึงการจำกัดตาม IP จะไม่ทำงานถ้ามี proxy นำหน้าโดย IT ยังไม่ยืนยันโครงสร้างเครือข่าย (`src/lib/auth-rate-limit.ts:22-31`, `src/lib/env.ts:97-101` log คำเตือนใน production) ไม่มี CAPTCHA หรือการป้องกันการโจมตีแบบกระจาย (`unverified` สำหรับระดับโครงข่าย)  
**เจ้าของการตัดสินใจ:** IT (ยืนยันค่า `TRUSTED_PROXY_COUNT` และโครงสร้าง proxy ก่อน production)

### T-02 การขโมยหรือแอบฟัง session (session hijacking) — คุกกี้เซสชัน

**นักคุกคาม:** ผู้โจมตีภายนอก, insider  
**ทรัพย์สิน:** Session (`public.auth_sessions`), บัญชีผู้ใช้  
**การควบคุมที่มีอยู่:**
- คุกกี้ `pn_session` ตั้ง httpOnly, sameSite=lax, secure (เฉพาะ production), path="/", expires ตามอายุ session (`src/lib/auth.ts:83`)
- Token สุ่ม 32 ไบต์ base64url เก็บเฉพาะ hash (SHA-256) ในฐานข้อมูล (`src/lib/auth.ts:15,82`, `0101...` authenticate_session ค้นหาด้วย `token_hash`)
- หมดเวลาไม่ กิจกรรม (idle) เริ่มต้น 30 นาที (`src/lib/session-duration.ts:15-17`, `0101...:73`), หมดอายุสัมบูรณ์ เริ่มต้น 12 ชั่วโมง (`src/lib/session-duration.ts:11-13`)
- ตรวจสอบ session ผ่านฟังก์ชัน `SECURITY DEFINER public.authenticate_session()` ก่อนทราบตัวตนผู้ใช้ (`0101...:56-86`), คืนเฉพาะคอลัมน์ที่จำเป็น ไม่คืน `password_hash` (`0101...:16-18`)
- **หลักฐานเทสต์:** `src/lib/auth.test.ts` (การตรวจ session, การปฏิเสธคุกกี้ผิดรูปแบบ, การ fail closed เมื่อฐานข้อมูลล้มเหลวโดยไม่รั่วรายละเอียดการเชื่อมต่อ)
- **สถานะ:** verified in code / verified by test  
**ช่องว่าง / ความเสี่ยงคงเหลือ:** sameSite=lax (ไม่ใช่ Strict) และไม่มี token binding กับอุปกรณ์; XSS ในเบราว์เซอร์ยังอ่านคุกกี้ไม่ได้ (httpOnly) แต่อาจกระทำการแทนผู้ใช้ได้ คุกกี้ถูกส่งทุกข้ามซับโดเมนหากโดเมนต้นทางกว้างเกินไป (`unverified` —ขึ้นอยู่กับค่า `APP_ORIGIN` ที่ IT ตั้งจริง)  
**เจ้าของการตัดสินใจ:** IT / เจ้าของระบบ

### T-03 การแทนที่ session (session fixation / supersession misuse) — เดียวต่อผู้ใช้

**นักคุกคาม:** ผู้ใช้ภายใน, insider  
**ทรัพย์สิน:** Session, บัญชีผู้ใช้  
**การควบคุมที่มีอยู่:**
- `AUTH_SINGLE_SESSION=true` เริ่มต้น (`src/lib/env.ts:20`, `.env.example:68`); เมื่อล็อกอินใหม่จะเพิกถอน session เก่าที่ยังใช้งานได้ทั้งหมดและบันทึกเหตุการณ์ `auth.session.superseded` โดยเก็บเฉพาะจำนวน ไม่เก็บ token hash (`src/lib/auth-session-service.ts:21-41`, `src/app/login/actions.ts:126-128`)
- เปลี่ยนรหัสผ่านจะเพิกถอน session ทั้งหมดของผู้ใช้ด้วยเหตุ `password_changed` (`src/app/login/actions.ts:167`, `src/lib/auth-session-service.ts:15-20`)
- **หลักฐานเทสต์:** `src/lib/auth-session-service.test.ts` (เรียงลำดับธุรกรรม lock → cleanup → revoke → audit → insert; audit แถวไม่มี token hash; ไม่สร้างเหตุการณ์แทนที่สำหรับการล็อกอินครั้งแรก)
- **สถานะ:** verified in code / verified by test  
**ช่องว่าง / ความเสี่ยงคงเหลือ:** บัญชีร่วม (shared account) จะถูกเด้งออกเมื่อมีการล็อกอินใหม่ — ต้องแจ้งผู้ปฏิบัติการไว้ล่วงหน้า (บันทึกไว้ใน `docs/open-questions.md` ส่วน single active session policy) บริการ/บัญชี unattended ต้องมีคำตัดสินแยกต่างหาก (`unverified`)  
**เจ้าของการตัดสินใจ:** เจ้าของข้อมูล / IT

### T-04 การเพิ่มสิทธิ์ / IDOR / หลบขอบเขตข้อมูล (privilege escalation / IDOR / data scope bypass)

**นักคุกคาม:** ผู้ใช้ภายใน, insider  
**ทรัพย์สิน:** ข้อมูลทุกตารางที่ควบคุมโดย RBAC  
**การควบคุมที่มีอยู่:**
- ปฏิเสธโดยค่าเริ่มต้น (deny-by-default): `isAuthorized()` คืน false เมื่อ subject ว่าง หรือไม่มี grant ตรงสิทธิ์และขอบเขต (`src/lib/authorization.ts:56-64`); `assertAuthorized()` โยนข้อผิดพลาด 403 (`src/lib/authorization.ts:72-80`)
- ขอบเขตข้อมูล `OWN` / `TEAM` / `SELECTED_TEAMS` / `ALL` ตรวจทุกรายการ (`src/lib/authorization.ts:6,48-53`); platform_admin ผ่านทุกสิทธิ์ (`src/lib/authorization.ts:62`)
- โหลดบริบทสิทธิ์จากฐานข้อมูลทุกคำขอ (`src/lib/access.ts:118-174`), โมดูลต้องมีทั้งสถานะเปิดใช้และสิทธิ์เข้าโมดูล (`src/lib/access.ts:163-174`)
- ป้องกันการอัปโหลดเอกสารอาคารจำกัดเฉพาะ admin / permission (`src/lib/authorization.ts:40-42`)
- **หลักฐานเทสต์:** `src/lib/authorization.test.ts` (ปฏิเสธบทบาทไม่รู้จัก, ขอบเขต OWN/TEAM/SELECTED_TEAMS/ALL, platform_admin, isAssignedGuaranteeTl)
- **สถานะ:** verified in code / verified by test  
**ช่องว่าง / ความเสี่ยงคงเหลือ:** การเข้าถึงตารางโดยตรงของบทบาทแอปพึ่งพา GUC `app.user_id` ที่ตั้งถูกต้องทุกธุรกรรมเขียน — หากลืมตั้งในเส้นทางเขียนใหม่ RLS นโยบายอาจไม่กัน (`0101...:12-13`); การมอบสิทธิ์ผ่าน UI_admin ต้องตรวจสอบโดยผู้ดูแล (`docs/operations/authorization-bootstrap.md`)  
**เจ้าของการตัดสินใจ:** เจ้าของข้อมูล (มอบบทบาท/ขอบเขตจริง)

### T-05 ช่องโหว่ระดับแถว (RLS gaps) ทำให้ล็อกอินใช้งานไม่ได้ หรืออ่านข้อมูลข้ามแถว

**นักคุกคาม:** ผู้โจมตีภายนอก (ผ่านบัญชีที่ถูกสิทธิ์), insider  
**ทรัพย์สิน:** `public.auth_sessions`, `public.local_credentials`, `public.positions`  
**การควบคุมที่มีอยู่:**
- เปิด RLS บนตารางทั้งสาม และเพิกถอนสิทธิ์ทั้งหมดจาก PUBLIC (`0101...:149-172`)
- นโยบาย owner-or-platform-admin สำหรับ `auth_sessions`, `local_credentials` (SELECT/UPDATE/DELETE), `positions` (`0101...:174-227`)
- `local_credentials` อนุญาต INSERT สำหรับบทบาทรันไทม์เท่านั้น (สร้างผู้ใช้ใหม่ได้รับอนุญาตฝั่งเซิร์ฟเวอร์) (`0101...:201-204`)
- `authenticate_session()` / `auth_credential_by_email()` / `session_failure_reason()` เป็น `SECURITY DEFINER` ทำงานก่อนที่ `app.user_id` จะถูกตั้ง (`0101...:56-140`)
- ปัญหาเดิม: เก่าเปิด RLS แล้วนโยบายอ้าง `current_platform_user_id()` แต่แอปไม่เคยตั้ง GUC ก่อนอ่าน session ทำให้ล็อกอินใช้งานไม่ได้ — แก้ในmigrationนี้แล้ว (`0101...:4-13`)
- **สถานะ:** verified in code (migrationมีคำอธิบายการถดถอยและการแก้ไข); เทสต์เฉพาะ RLS: `src/lib/auth-session-rls.integration.test.ts` (integration, ต้องใช้ฐานข้อมูลทดสอบใช้แล้วทิ้ง จึงไม่อยู่ในชุดเทสต์ unit ของ verify) → **verified in code / unverified in current test gate**  
**ช่องว่าง / ความเสี่ยงคงเหลือ:** หากนำmigrationไปใช้โดยบทบาทที่ไม่ใช่เจ้าของตาราง RLS อาจทำงานผิด (`0101...:23-27` คำเตือน); หากมีตารางใหม่ที่ไม่เปิด RLS จะถูกควบคุมเฉพาะฝั่งแอป (`unverified`)  
**เจ้าของการตัดสินใจ:** IT (ผู้applymigration)

### T-06 การดัดแปลงหรือลบบันทึกการตรวจ (audit log tampering)

**นักคุกคาม:** Insider, ผู้ดูแลระบบ  
**ทรัพย์สิน:** `public.audit_logs`, ห่วงโซ่แฮช  
**การควบคุมที่มีอยู่:**
- ตาราง `audit_logs` เป็น append-only: trigger `reject_immutable_change()` ปฏิเสธทุกการ UPDATE/DELETE (`supabase/migrations/0100_audit_log_retention.sql:35-45` อ้างอิงรูปแบบจาก `0002_platform_foundation.sql`)
- แต่ละแถวมี `sequence`, `prev_hash`, `hash` (HMAC-SHA256 ภายใต้ `AUDIT_HASH_SECRET`) สร้างภายใต้ advisory lock `permission-next:audit-chain` (`src/lib/audit-log.ts:70-85`, `src/lib/audit-hash.ts:43-47`)
- ฟังก์ชัน `verifyAuditChain()` ตรวจห่วงโซ่ ตรวจจับ sequence-gap, prev-hash-mismatch, hash-mismatch (`src/lib/audit-chain.ts:7-36`)
- `AUDIT_HASH_SECRET` ต้องยาวอย่างน้อย 32 ตัวใน production มิฉะนั้นสร้างแฮชล้มเหลว (`src/lib/audit-hash.ts:28-40`); `src/lib/audit-retention.ts:8` ขว้างข้อผิดพลาดเมื่อเปิดใช้การกำจัดแต่ยังไม่ตั้งค่าลับ
- การเขียนบันทึกต้องอยู่ในธุรกรรมที่มี `execute` (ไม่รองรับ adapter ที่ไม่มีธุรกรรม) (`src/lib/audit-log.ts:58-67`)
- **หลักฐานเทสต์:** `src/lib/audit-chain.test.ts` (ห่วงโซ่ต่อเนื่อง, ตรวจจับการดัดแปลงหลัง checkpoint, sequence gap, แถวสลับกัน), `src/lib/audit-retention.test.ts`
- **สถานะ:** verified in code / verified by test  
**ช่องว่าง / ความเสี่ยงคงเหลือ:** เจ้าของschema (`superapp_migrate`) ยังสามารถแก้ trigger หรือตารางผ่าน DDL ได้ — ควบคุมนอกฐานข้อมูลโดยการตรวจสอบmigrationทุกไฟล์ก่อนอนุมัติ (`docs/design/audit-retention-authz.md:8` residual risk) `AUDIT_HASH_SECRET` ยังไม่มีค่าจริงใน repo (เป็นตัวแปรสภาพแวดล้อมที่ IT ต้องเติม) → `unverified` ว่า production ตั้งค่าแล้วหรือไม่  
**เจ้าของการตัดสินใจ:** IT (ตั้งค่า `AUDIT_HASH_SECRET`, ควบคุมการเปลี่ยนแปลงmigration)

### T-07 การลบหรือทำลายห่วงโซ่การตรวจผ่านฟังก์ชันกำจัดหมดอายุ (audit retention purge abuse)

**นักคุกคาม:** Insider ที่มีรหัสบทบาทรันไทม์  
**ทรัพย์สิน:** `public.audit_logs`, `public.audit_retention_checkpoint`  
**การควบคุมที่มีอยู่:**
- การกำจัดทำได้เฉพาะผ่าน `public.purge_audit_logs_before()` ซึ่งเป็น `SECURITY DEFINER` และตรวจว่า `session_user = 'permission_core_app'` เท่านั้น (`0100...:47-59`)
- ลบเฉพาะ prefix ที่ต่อเนื่องและหมดอายุแล้ว เหลือแถวอย่างน้อยหนึ่งแถว (`0100...:77-80`); บันทึก checkpoint (sequence, hash, cutoff, จำนวน, เวลา, ผู้สั่ง) ในธุรกรรมเดียวกัน fail-closed (`0100...:81-88`)
- ตาราง checkpoint เป็น append-only (ไม่มี UPDATE/DELETE สำหรับบทบาทใด) (`0100...:17-26` policies)
- การกำจัดเลือกใช้เท่านั้น: `retentionDays()` คืน 0 เมื่อค่าไม่ถูกต้องหรือไม่ใช่จำนวนเต็มบวก (`src/lib/audit-retention.ts:12-16`,ทดสอบใน `src/lib/audit-retention.test.ts`)
- สคริปต์ `npm run audit:purge-expired` ใช้ `DATABASE_URL` (บทบาทรันไทม์) ไม่ใช้ `DATABASE_URL_MIGRATE` (`src/lib/audit-retention.ts:21-23`, `docs/operations/audit-retention.md:3`)
- **สถานะ:** verified in code / verified by test (ระดับฟังก์ชัน retentionDays); เทสต์การกำจัดจริงอยู่ใน `src/lib/audit-retention.integration.test.ts` (ต้องใช้ฐานข้อมูลทดสอบใช้แล้วทิ้ง)  
**ช่องว่าง / ความเสี่ยงคงเหลือ:** ระยะเวลาการเก็บรักษาที่แน่ชัดยังรอเจ้าของตัดสิน (OQ-003); credential ของ `permission_core_app` รั่วจะทำให้โจมตีสั่งกำจัดผ่านฟังก์ชันที่อนุญาตได้ — ตรวจจับได้จาก checkpoint audit trail (`docs/design/audit-retention-authz.md:46`)  
**เจ้าของการตัดสินใจ:** เจ้าของข้อมูล (ระยะเวลาเก็บรักษา), IT (ควบคุม credential)

### T-08 การอัปโหลดไฟล์และการละเมิดเส้นทางไฟล์บน NAS (file upload / NAS path traversal)

**นักคุกคาม:** ผู้ใช้ภายใน, insider, ผู้โจมตีภายนอก (ผ่านบัญชีที่ถูกสิทธิ์)  
**ทรัพย์สิน:** เอกสารอาคารบน NAS / SharePoint, หลักฐานประกันในที่เก็บไฟล์  
**การควบคุมที่มีอยู่:**
- สะพาน NAS อนุญาตเฉพาะ 3 เส้นทางใน allowlist (`building-documents` list, `building-documents/upload`, `download token`) ทั้งหมดมีเมธอดที่ระบุ ชื่อเส้นทางอื่นปฏิเสธก่อนเรียกสะพาน (`src/lib/nas-bridge-access.ts:31-62,140-148`)
- ตรวจเส้นทางก่อนสร้าง URL: ปฏิเสธ `.` `..` ว่าง เครื่องหมายกลับ การอักขระ NUL ความยาวเกิน (`src/lib/nas-bridge-path.ts:1-7`,ทดสอบใน `src/lib/nas-bridge-path.test.ts`)
- Metadata ไฟล์แนบถูกตรวจโดย Zod: storageKey ต้องไม่มี `..` หรือขึ้นต้นด้วย `/` หรือ `\`, fileName ต้องไม่มีคั่นเส้นทาง, mediaType จำกัด 4 ชนิด, ขนาดสูงสุด 25 MB, ต้องมี checksum SHA-256 (`src/lib/attachments.ts:6-16`)
- การเขียนไฟล์หลักฐานประกันใช้ `safePath()` แก้เส้นทางจริงด้วย `realpath` และตรวจว่าอยู่ภายใต้รูทที่ตั้งไว้ (กัน symlink ออกนอกรูท) (`src/lib/guarantee-storage.ts:28-63`)
- คำขอเขียนทุกคำต้องมี Origin ตรงกับ `APP_ORIGIN` (`src/app/api/nas/[...path]/route.ts:124-126`, `src/lib/request-origin.ts:6-36`)
- **สถานะ:** verified in code / verified by test (`nas-bridge-access.test.ts` ครอบคลุม allowlist, ขอบเขตอาคาร, พื้นที่ว่าง, รหัสคำขอ; `nas-bridge-path.test.ts` ครอบคลุมการปฏิเสธ path traversal)
- **ช่องว่าง / ความเสี่ยงคงเหลือ:** ตัวสะพาน NAS จริงอยู่ใน `mods/permission-next/dev-server.js` (นอกขอบเขตการอ่านรอบนี้) — พฤติกรรมของสะพานยังไม่ได้ตรวจสอบ (`unverified`); `PERMISSION_NAS_BRIDGE_SECRET` ตัวอย่างใน `.env.example:104` เป็น placeholder ต้องเปลี่ยนเป็นค่าสุ่มจริงโดย IT ก่อนใช้งานจริง  
**เจ้าของการตัดสินใจ:** IT (ค่า `PERMISSION_NAS_BRIDGE_SECRET`, ตัวสะพาน NAS), เจ้าของข้อมูล (นโยบายเอกสารอาคาร)

### T-09 การขอทรัพยากรฝั่งเซิร์ฟเวอร์จากที่อื่น (SSRF) และการรั่วไหลของลับผ่านสะพาน NAS / M365

**นักคุกคาม:** ผู้ใช้ภายใน, ผู้โจมตีภายนอก  
**ทรัพย์สิน:** โทเค็น M365, รหัสลับสะพาน NAS, ข้อมูลภายในองค์กร  
**การควบคุมที่มีอยู่:**
- สะพาน NAS เรียกเฉพาะ URL ที่สร้างจาก `PERMISSION_NAS_BRIDGE_URL` บวกเส้นทางที่ตรวจแล้วเท่านั้น (`src/app/api/nas/[...path]/route.ts:31-53`) ไม่ส่งค่า `buildingId` ของผู้เรียกผ่านไป (`route.ts:38`)
- รหัสลับสะบบส่งผ่านหัวข้อ `x-permission-bridge-secret` (`src/app/api/nas/[...path]/route.ts:177`); ถ้าไม่ตั้งค่าจะคืน 503 และไม่เรียกสะบบ (`route.ts:164-174`)
- Microsoft Graph เรียก host คงที่ `https://graph.microsoft.com/v1.0` และ token endpoint `login.microsoftonline.com` เท่านั้น (`src/lib/microsoft365/graph.ts:4,25`); รหัสลับของแอปไม่ส่งในข้อความข้อผิดพลาดต่อผู้ใช้ (`graph.ts:62-66`)
- รหัสคำขอจากผู้ใช้ถูกเชื่อถือเฉพาะเมื่อตรงรูปแบบจำกัด มิฉะนั้นสร้าง UUID ใหม่โดยเซิร์ฟเวอร์ (`src/lib/nas-bridge-access.ts:240-250`)
- **สถานะ:** verified in code; **unverified** ว่าไม่มีเส้นทางอื่นในแอปที่ส่ง URL ที่ผู้ใช้ป้อนไปยังโฮสต์ภายนอก (ต้องสแกนโค้ดเพิ่มเติม)
**ช่องว่าง / ความเสี่ยงคงเหลือ:** โทเค็นแอป M365 แคชในหน่วยความจำกระบวนการ (`graph.ts:11`); หากกระบวนการถูกดูข้อมูลหน่วยความจำ โทเค็นจะรั่ว (`unverified` —ขึ้นอยู่กับการแยกคอนเทนเนอร์โดย IT)  
**เจ้าของการตัดสินใจ:** IT (ค่า `PERMISSION_NAS_BRIDGE_SECRET`, `M365_CLIENT_SECRET`, การแยกคอนเทนเนอร์)

### T-10 การแทรกคำสั่งฐานข้อมูล (SQL injection)

**นักคุกคาม:** ผู้ใช้ภายใน, ผู้โจมตีภายนอก  
**ทรัพย์สิน:** ข้อมูลทุกตาราง  
**การควบคุมที่มีอยู่:**
- สืบค้นฐานข้อมูลผ่านดรายฟเวอร์ postgres / drizzle โดยใช้ tagged template `sql\`...\` พร้อมพารามิเตอร์ ไม่มีการต่อสตริงผู้ใช้เข้าไปในคำสั่ง SQL ในเส้นทางที่อ่านแล้ว (เช่น `src/app/login/actions.ts:83-86`, `src/lib/auth-session-service.ts:24-40`)
- ฟังก์ชันฐานข้อมูลที่เปิดเผย (`authenticate_session`, `auth_credential_by_email`, ฯลฯ) รับพารามิเตอร์ตามชนิดข้อมูล (`0101...`)
- **สถานะ:** verified in code (รูปแบบคำสั่งที่อ่านแล้ว); **unverified** ว่าครอบคลุมทุกเส้นทาง API (ต้องสแกนโค้ดเพิ่มเติมหรือพึ่งการรีวิวโค้ดรอบถัดไป)
**เจ้าของการตัดสินใจ:** นักพัฒนา / เจ้าของระบบ

### T-11 การโจมตีฝั่งไคลเอนต์ (XSS, clickjacking, content-type sniffing)

**นักคุกคาม:** ผู้โจมตีภายนอก  
**ทรัพย์สิน:** sessionันคุกกี้ (ผ่านการกระทำแทนผู้ใช้), ข้อมูลในเบราว์เซอร์  
**การควบคุมที่มีอยู่:**
- หัวข้อตอบกลับทุกเส้นทาง: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy` (`next.config.ts`)
- CSP: `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'self'`, `form-action 'self'`, `base-uri 'self'` (`next.config.ts`)
- `poweredByHeader: false` (`next.config.ts`); HSTS ใน production เท่านั้น (`next.config.ts`)
- คุกกี้ session เป็น httpOnly (`src/lib/auth.ts:83`)
- **สถานะ:** verified in code (คอนฟิกจริง); **unverified** ว่า CSP อนุญาต `script-src 'unsafe-inline'` (บรรทัดใน `next.config.ts`) ซึ่งยังเปิดช่องให้ XSS แบบ inline ทำงานอยู่ — ต้องพิจารณาโดยทีมพัฒนา  
**เจ้าของการตัดสินใจ:** ทีมพัฒนา / IT

### T-12 การปฏิเสธการให้บริการ (availability / DoS)

**นักคุกคาม:** ผู้โจมตีภายนอก, ผู้ใช้ภายใน  
**ทรัพย์สิน:** จุดสิ้นสุดการเข้าสู่ระบบ, สะพาน NAS, ฐานข้อมูล  
**การควบคุมที่มีอยู่:**
- อัตราการเข้าสู่ระบบจำกัดและการหน่วงแบบค่อยเป็นค่อยไป (`src/lib/auth-rate-limit.ts:8-16`); ข้อผิดพลาดบริการทั่วไปไม่รั่วรายละเอียดภายใน (`src/app/login/actions.ts:65,133`)
- Session validation fail closed: เมื่อฐานข้อมูลมีข้อผิดพลาดจะคืน `SessionUnavailableError` โดยไม่บันทึกรายละเอียดการเชื่อมต่อ (`src/lib/auth.ts:63-66`,ทดสอบใน `auth.test.ts:170-183`)
- การอ่านข้อมูลสิทธิ์ล้มเหลวให้ปฏิเสธทุกโมดูล fail closed (`src/lib/access.ts:177-185`)
- **สถานะ:** verified in code / verified by test (บางส่วน)  
**ช่องว่าง / ความเสี่ยงคงเหลือ:** ไม่มี CAPTCHA หรือการจำกัดอัตราระดับโครงข่าย; สะพาน NAS เป็นจุดเดี่ยวที่อาจล้มเหลว (`unverified` —ขึ้นอยู่กับโครงสร้างพื้นฐานโดย IT) การสำรองข้อมูลยังไม่มีเป้าหมายการผลิตที่ตั้งค่าแล้ว (`docs/operations/backup-restore-runbook.md:9`)  
**เจ้าของการตัดสินใจ:** IT

### T-13 การเข้าถึงข้อมูลโดยบุคคลภายในที่มีสิทธิ์กว้าง (insider data access / export)

**นักคุกคาม:** Insider (platform_admin / manager)  
**ทรัพย์สิน:** ข้อมูลส่วนบุคคลทั้งหมด, เอกสารอาคาร, หลักฐานประกัน  
**การควบคุมที่มีอยู่:**
- platform_admin ได้รับทุกสิทธิ์ผ่าน `isPlatformAdmin` (`src/lib/authorization.ts:62`, `src/lib/access.ts:159`)
- การเปลี่ยนแปลงสำคัญถูกบันทึกการตรวจผ่าน `runMaterialChange` (`src/app/login/actions.ts:105-112,153-168`); การลบถาวรมีแถบการระบุตัวตนผ่าน `maskPiiForAudit()` (เก็บตัวระบุไว้เพื่อความรับผิดชอบตาม PDPA ซ่อนค่าระบุตัวบุคคล) (`src/lib/mask-pii-for-audit.ts:2-15`)
- การเข้าถึงเอกสารผ่านสะพาน NAS ถูกบันทึกผลลัพธ์จริงจากสะพาน (`src/app/api/nas/[...path]/route.ts:214-217`, `src/lib/nas-bridge-access.ts:230-238`)
- **สถานะ:** verified in code  
**ช่องว่าง / ความเสี่ยงคงเหลือ:** platform_admin อ่านข้อมูลทั้งหมดโดยออกแบบ — ต้องจำกัดจำนวนบัญชี platform_admin และตรวจสอบการมอบหมายผ่านเวิร์กโฟลว์ที่มีการตรวจ (`docs/operations/authorization-bootstrap.md:30`); ยังไม่มีหลักฐานว่าเทสต์ครอบคลุมการมอบสิทธิ์ผิดพลาดโดย admin (`unverified`)  
**เจ้าของการตัดสินใจ:** เจ้าของข้อมูล (จำนวนและตัวตนของ platform_admin)

### T-14 ห่วงโซ่อุปทานและค่าคอนฟิกเริ่มต้นที่ไม่ปลอดภัย (supply chain / insecure defaults)

**นักคุกคาม:** ผู้โจมตีภายนอก, insider  
**ทรัพย์สิน:** ระบบทั้งหมด  
**การควบคุมที่มีอยู่:**
- ตรวจสอบการนำเข้าโมดูล (`npm run check:imports`, `npm run check-import-closure.test.mjs`) ทำให้การนำเข้าโมดูลที่หายไปในการคอมมิตล้มเหลว
- `package-lock.json` ถูกคอมมิตไว้ (เวอร์ชันการพึ่งพาถูกบันทึก)
- ตัวแปรลับทั้งหมดเป็นตัวอย่างหรือว่างเปล่าใน `.env.example` ไม่มีค่าจริงถูกคอมมิต
- **สถานะ:** verified in code (คอนฟิกและสคริปต์ตรวจสอบ); **unverified** ว่า CI ตรวจสอบช่องโหว่ของการพึ่งพา (เช่น `npm audit`) หรือลายเซ็น image หรือไม่
**ช่องว่าง / ความเสี่ยงคงเหลือ:** ค่าเริ่มต้น `TRUSTED_PROXY_COUNT=0`, `DATABASE_SSL=disable` (`.env.example:45,57`) ต้องได้รับการยืนยันจาก IT ก่อนใช้งานจริง  
**เจ้าของการตัดสินใจ:** IT

## 6. สรุปสถานะการยืนยัน

| รายการ | หลักฐานในโค้ด | หลักฐานในเทสต์ | สถานะรวม |
|---|---|---|---|
| การควบคุมรหัสผ่านและอัตราเข้าใช้ | `src/lib/password-policy.ts`, `src/lib/auth-rate-limit.ts`, `src/app/login/actions.ts` | `password-policy.test.ts`, `auth-rate-limit.test.ts` | verified in code / verified by test |
| คุกกี้ session และหมดอายุ | `src/lib/auth.ts`, `src/lib/session-duration.ts`, `0101...` | `auth.test.ts`, `auth-session-service.test.ts` | verified in code / verified by test |
| เดียวต่อผู้ใช้ / เพิกถอนเมื่อเปลี่ยนรหัสผ่าน | `src/lib/auth-session-service.ts`, `src/app/login/actions.ts` | `auth-session-service.test.ts` | verified in code / verified by test |
| RBAC + ขอบเขตข้อมูล ปฏิเสธโดยค่าเริ่มต้น | `src/lib/authorization.ts`, `src/lib/access.ts` | `authorization.test.ts` | verified in code / verified by test |
| RLS + SECURITY DEFINER สำหรับ session/credential | `0101_rls_auth_sessions_credentials_positions.sql` | `auth-session-rls.integration.test.ts` (ต้องใช้ DB ทดสอบ) | verified in code |
| ห่วงโซ่การตรวจ append-only + แฮช | `0100_audit_log_retention.sql`, `src/lib/audit-log.ts`, `src/lib/audit-chain.ts`, `src/lib/audit-hash.ts` | `audit-chain.test.ts`, `audit-retention.test.ts` | verified in code / verified by test |
| การกำจัดหมดอายุ opt-in + checkpoint | `0100...`, `src/lib/audit-retention.ts`, `scripts/audit-purge-expired.mjs` | `audit-retention.test.ts`, `audit-retention.integration.test.ts` (ต้องใช้ DB ทดสอบ) | verified in code / verified by test (บางส่วน) |
| NAS allowlist + path traversal ป้องกัน | `src/lib/nas-bridge-access.ts`, `src/lib/nas-bridge-path.ts`, `src/app/api/nas/[...path]/route.ts` | `nas-bridge-access.test.ts`, `nas-bridge-path.test.ts` | verified in code / verified by test |
| M365 host คงที่ + ไม่รั่วข้อผิดพลาด | `src/lib/microsoft365/graph.ts`, `src/lib/microsoft365/sharepoint.ts` | — | verified in code |
| SQL injection ป้องกันโดยพารามิเตอร์ | อ่านแล้วในหลายเส้นทาง | — | verified in code (บางส่วน) |
| ความปลอดภัยฝั่งไคลเอนต์ (headers/CSP) | `next.config.ts`, `src/lib/auth.ts` | — | verified in code (CSP ยังมี `unsafe-inline`) |
| ค่าคอนฟิกเริ่มต้น / proxy | `.env.example`, `src/lib/env.ts` | `env.test.ts` | verified in code (ค่าเริ่มต้นยังไม่ยืนยันใน production) |

## 7. รายการที่เจ้าของ / Security / IT ต้องตัดสินก่อน deploy

1. ยืนยันค่า `TRUSTED_PROXY_COUNT` ที่ถูกต้องตามโครงสร้าง proxy ก่อนเปิดใช้งานจริง (ค่าเริ่มต้น 0 ทำให้การจำกัดอัตราตาม IP ไม่ทำงาน)
2. ยืนยันว่า `AUDIT_HASH_SECRET`, `PERMISSION_NAS_BRIDGE_SECRET`, `M365_CLIENT_SECRET` ถูกตั้งค่าจริงในสภาพแวดล้อม production และไม่ใช่ placeholder
3. ยืนยันระยะเวลาการเก็บรักษาบันทึกการตรวจและหลักฐานประกันตาม PDPA (อ้าง OQ-003, `docs/open-questions.md`)
4. ยืนยันว่าตัวสะพาน NAS จริง (`mods/permission-next/dev-server.js`) ได้รับการตรวจสอบความปลอดภัยแล้วหรือไม่
5. ยืนยันว่าการ apply migrationเกรตชันทำโดยบทบาทเจ้าของตารางเท่านั้น ตามคำเตือนใน `0101_rls_auth_sessions_credentials_positions.sql:23-27`

เอกสารนี้จัดทำขึ้นเพื่อการตรวจทานเท่านั้น ไม่รับรองว่าระบบพร้อมสำหรับการใช้งานจริง
