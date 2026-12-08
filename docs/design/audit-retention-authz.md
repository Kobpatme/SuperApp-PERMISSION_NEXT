# SEC-DESIGN: Pattern authorization ระดับ DB สำหรับ purge audit_logs (trigger immutable)

การ์ด: `t_29142253` · ผู้จัดทำ: `hermes-security` (Security Review Team) · สถานะ: **มติพร้อมให้ RT-1 implement** (design gate)

> **ข้อจำกัดของเอกสารนี้ (อ่านก่อน):** เป็น **design sketch เท่านั้น** ยังไม่ได้แก้ migration/trigger จริง ยังไม่ได้แตะฐานข้อมูลจริง (staging/production และ disposable DB) และยังไม่ได้ commit/push RT-1 เป็นผู้นำไป implement ตามมตินี้ (migration, helper ใน `src/lib`, script `npm run audit:purge-expired`, integration test บน disposable DB, `docs/operations/audit-retention.md`) และต้องทำให้ `npm run verify` ออก `exit 0`

---

## 1. มติ (Verdict)

**เลือก pattern (a): Dedicated DB role + trigger allowlist เฉพาะบทบาทนั้น** โดยการบังคับใช้สิทธิ์อยู่ที่ **ฐานข้อมูลเอง** (trigger + SECURITY DEFINER function) ไม่ใช่ให้แอปตั้ง session GUC แล้วลบเอง ตามคำชี้ขาดของ Joy (12:12, การ์ด `t_ae0e49b0`) ว่า BEFORE DELETE trigger + DB-enforced authorization คือแนวทางที่ยอมรับได้ และ GUC-based bypass ไม่ใช่ตัวเลือก

### เหตุผลที่ไม่เลือก (b) และ (c)

| ตัวเลือก | คำวินิจฉัย | เหตุผล |
|---|---|---|
| (a) dedicated role + trigger allowlist | ✅ เลือก | บังคับที่ DB layer, least privilege, สอบย้อนหลังได้ (checkpoint anchor), ตรงกับรูปแบบ 0097-0098 ที่รีวิวผ่านแล้ว (SECURITY DEFINER + `REVOKE ALL FROM PUBLIC` + `GRANT EXECUTE` ให้เฉพาะ `permission_core_app`) |
| (b) partition-based retention (DROP partition) | ❌ ไม่เลือก | `audit_logs` ยังไม่ได้ partition ต้องออกแบบตารางใหม่ทั้งหมด; DROP partition เป็น DDL ต้องใช้สิทธิ์ owner ทำให้ควบคุมสิทธิ์ในรอบระบบแอปได้ยาก; การลบpartition ตัดห่วงโซ่กลางทำให้ `sequence` ขาด (`sequence-gap`) เข้ากันไม่ได้กับ checkpoint trust anchor ที่อนุมัติแล้ว (verify เริ่มจาก `{sequence_N, hash_N}` แล้วต้องต่อเนื่อง) |
| (c) deny-and-defer = keep-forever | ❌ ไม่เลือก | ขัดกับหลัก storage limitation ของ PDPA (ไม่ควรเก็บข้อมูลส่วนบุคคลนานกว่าจำเป็น) ภารกิจ P-del กำหนดให้มีการกำจัดถาวรได้ (mask before permanent delete) keep-forever ยอมรับต่อเมื่อ snapshot แล้ว mask ปิดบังตัวบุคคลแล้วเท่านั้น แต่ไม่ใช่กลยุทธ์หลักของระบบนี้ |

---

## 2. โมเดลบทบาทและสมมติฐานภัยคุกคาม

บทบาทที่เกี่ยวข้อง (อ้างอิงจาก `supabase/migrations` และ `.env.example` ที่มีอยู่จริง):

- `permission_core_app` — login ของ Core runtime (`DATABASE_URL`), สมาชิกเฉพาะของ `permission_core_runtime` เท่านั้น มี **SELECT/INSERT** บน `public.audit_logs` (ผ่าน allowlist ใน `0059_core_runtime.sql`) **ไม่มี DELETE** ในทุกกรณี
- `permission_core_runtime` — nologin/noinherit/nobypassrls group ตาม `0059_core_runtime.sql` สิทธิ์ allowlist ตารางละเอียด (ไม่รวม future tables, DDL, ownership)
- `permission_audit_retention` (**ใหม่**) — nologin, noinherit, nosuperuser, **nocreaterole, nobypassrls** ไม่มีสมาชิกใด ๆ (ไม่มีมนุษย์ ไม่มีแอปอื่นอยู่ในบทบาทนี้) เป็นเจ้าของฟังก์ชัน purge (รันแบบ SECURITY DEFINER)
- `superapp_migrate` (`DATABASE_URL_MIGRATE`) — operator/schema owner ใช้สำหรับ migration/bootstrap เท่านั้น **ห้าม inject เข้าเว็บคอนเทนเนอร์** (`.env.example` บรรทัด 32-33, `DEPLOY.md`, docker-compose)
- Application / human ops / direct `psql` — **ไม่มีสิทธิ์ลบ `audit_logs` ในทุกกรณี** แม้จะเป็น owner ของตาราง (trigger ปิดกั้น)

สมมติฐานภัยคุกคามที่ออกแบบรับมือ:
1. แอปถูกโจมตีหรือคนพัฒนาตั้ง session GUC แล้วพยายาม `DELETE` เอง → ติดทั้ง missing DELETE privilege และ trigger
2. บุคคลที่มีรหัส `superapp_migrate` เข้าผ่าน `psql` โดยตรง → trigger ปฏิเสธทุกการลบ (`append-only`)
3. บทบาท retention รั่ว credential → ยังต้องเรียกผ่านฟังก์ชัน SECURITY DEFINER โดย `session_user = permission_core_app` และทุกการกำจัดถูกบันทึกใน checkpoint
4. Schema owner ลบ trigger/ตารางผ่าน DDL → ควบคุมนอกฐานข้อมูล (review migration ทุกไฟล์ อนุมัติโดยผู้ควบคุมการเปลี่ยนแปลง) ดูความเสี่ยงที่เหลือในท้ายเอกสาร

---

## 3. DDL sketch (ยังไม่นำไปใช้จริง)

รหัสด้านล่างเป็น **sketch สำหรับ RT-1 นำไปเขียนเป็น migration** ห้ามนำไปรันกับฐานข้อมูลจริงในรอบนี้

### 3.1 สร้างบทบาทกำจัดถาวร (dedicated retention role)

```sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'permission_audit_retention') THEN
    CREATE ROLE permission_audit_retention
      NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;
```

### 3.2 ตาราง checkpoint แบบ append-only (ไม่เก็บ payload ของแถวที่ถูกกำจัด)

```sql
CREATE TABLE IF NOT EXISTS public.audit_retention_checkpoint (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  purge_upto_sequence INTEGER NOT NULL,   -- ลำดับ sequence สูงสุดที่กำจัดแล้ว (trust anchor)
  purge_upto_hash       TEXT NOT NULL,    -- hash ของแถวลำดับนั้น (ย้อนกลับไม่ได้ ไม่มี payload)
  purge_before          TIMESTAMPTZ NOT NULL, -- กำจัดแถวที่สร้างก่อนเวลานี้
  deleted_count         INTEGER NOT NULL,
  actor                 TEXT NOT NULL     -- รหัสผู้สั่ง purge (อ้างอิง profiles = ผู้ปฏิบัติการ ไม่ใช่เจ้าของข้อมูลในแถวที่ลบ)
);

ALTER TABLE public.audit_retention_checkpoint ENABLE ROW LEVEL SECURITY;

-- append-only โดยการให้สิทธิ์: ไม่มีบทบาทใดได้ UPDATE/DELETE; เพิ่ม trigger immutable คั่นไว้ได้อีกชั้น (defense in depth)
```

### 3.3 ฟังก์ชันกำจัด (SECURITY DEFINER, fail-closed, transaction เดียวกับ checkpoint)

รูปแบบเดียวกับ `public.permanent_delete_blockers` / `public.permanent_delete_attribution_references` ใน `0098` / `0099` (`SECURITY DEFINER`, `SET search_path = pg_catalog, public`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO permission_core_app`)

```sql
CREATE OR REPLACE FUNCTION public.purge_audit_logs_before(p_retention_days INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_caller   TEXT   := session_user;   -- ผู้เชื่อมต่อตัวจริง (ไม่เปลี่ยนตาม SECURITY DEFINER)
  v_cutoff   TIMESTAMPTZ;
  v_last_seq INTEGER;
  v_last_hash TEXT;
  v_checkpoint_id UUID;
  v_deleted  INTEGER;
BEGIN
  -- (1) เฉพาะรันไทม์แอปตัวจริงเท่านั้นที่ขอ purge ได้ (กัน direct psql / operator อื่น)
  IF v_caller <> 'permission_core_app' THEN
    RAISE EXCEPTION 'purge_audit_logs_before: caller must be permission_core_app, got %', v_caller
      USING ERRCODE = '42501';
  END IF;

  -- (2) กันค่าระยะเวลาต่ำเกินไป (นโยบายการเก็บรักษาขั้นต่ำกำหนดโดยองค์กร; ตัวอย่าง 90 วัน)
  IF p_retention_days IS NULL OR p_retention_days < 90 THEN
    RAISE EXCEPTION 'purge_audit_logs_before: retention must be >= 90 days' USING ERRCODE = '22023';
  END IF;

  v_cutoff := now() - (p_retention_days || ' days')::interval;

  -- (3) ลบเฉพาะ prefix ของห่วงโซ่ (sequence <= ลำดับสุดท้ายที่อยู่ในช่วงกำจัด)
  -- เพื่อให้ verifyAuditChain ต่อจาก checkpoint anchor ได้ไม่มี sequence gap
  SELECT MAX(sequence), MAX(hash) INTO v_last_seq, v_last_hash
  FROM public.audit_logs
  WHERE sequence IS NOT NULL AND created_at < v_cutoff;

  IF v_last_seq IS NOT NULL THEN
    -- แทรก checkpoint ก่อนลบ; ทุกอย่างอยู่ในธุรกรรมเดียวกัน (fail-closed)
    INSERT INTO public.audit_retention_checkpoint
      (purge_upto_sequence, purge_upto_hash, purge_before, deleted_count, actor)
    VALUES (v_last_seq, v_last_hash, v_cutoff, 0, v_caller)
    RETURNING id INTO v_checkpoint_id;

    DELETE FROM public.audit_logs
    WHERE sequence IS NOT NULL
      AND sequence <= v_last_seq
      AND created_at < v_cutoff;

    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    UPDATE public.audit_retention_checkpoint
    SET deleted_count = v_deleted
    WHERE id = v_checkpoint_id;

    RETURN v_deleted;
  END IF;

  RETURN 0;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_audit_logs_before(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_audit_logs_before(INTEGER) TO permission_core_app;
```

### 3.4 แก้ trigger allowlist (เฉพาะ sketch Diff ของ `public.reject_immutable_change()` ใน `0002_platform_foundation.sql`)

ปัจจุบัน trigger `audit_logs_immutable` (BEFORE UPDATE OR DELETE) เรียก `reject_immutable_change()` ซึ่งปฏิเสธ **ทุกกรณี** ไม่เว้นแม้แต่ owner ของตาราง Sketch ให้อนุญาต `DELETE` เฉพาะเส้นทางกำจัดที่ได้รับรองเท่านั้น:

```sql
CREATE OR REPLACE FUNCTION public.reject_immutable_change() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- อนุญาต DELETE ก็ต่อเมื่อรันในฐานะบทบาทกำจัดถาวร (current_user = เจ้าของฟังก์ชัน SECURITY DEFINER)
  -- และผู้เรียกเดิมคือแอปตัวจริง (session_user = permission_core_app)
  -- บทบาทอื่น รวมทั้ง permission_core_app, superapp_migrate (owner), และมนุษย์ที่เข้าผ่าน psql โดยตรง
  -- ถูกปิดกั้นทุกกรณี ไม่ว่าจะตั้ง session GUC อะไรก็ตาม
  IF tg_op = 'DELETE'
     AND current_user = 'permission_audit_retention'
     AND session_user = 'permission_core_app' THEN
    RETURN OLD;  -- ดำเนินการลบต่อได้
  END IF;

  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$;
```

เหตุผลที่ต้องตรวจสอบ **ทั้ง `current_user` และ `session_user`**: `current_user` ถูกแทนที่โดย `SECURITY DEFINER` เป็นเจ้าของฟังก์ชัน (`permission_audit_retention`) ในขณะที่ `session_user` ยังคงเป็นผู้เชื่อมต่อเดิม ซึ่งทำให้ (i) บทบาท retention ใช้เองนอกบริบท purge ไม่ได้ (ไม่มีใครเป็นสมาชิกจึง `SET ROLE` เข้าไปไม่ได้) และ (ii) ผู้ถือรหัส `permission_core_app` ก็ลบตรง ๆ ไม่ได้ ต้องผ่านฟังก์ชันที่บันทึก actor ไว้เสมอ

การให้สิทธิ์ระดับตาราง (จำเป็น เพราะ PostgreSQL ตรวจสอบ privileges ก่อนยิง trigger):

```sql
GRANT USAGE ON SCHEMA public TO permission_audit_retention;
GRANT SELECT, DELETE ON TABLE public.audit_logs TO permission_audit_retention;
GRANT INSERT, SELECT ON TABLE public.audit_retention_checkpoint TO permission_audit_retention;
GRANT SELECT ON TABLE public.audit_retention_checkpoint TO permission_core_runtime;  -- verifier อ่าน anchor ได้เท่านั้น
```

หมายเหตุการสืบทอดสิทธิ์: `permission_core_runtime` สร้างแบบ `NOINHERIT` RT-1 ต้องยืนยันว่า `permission_core_app` อ่าน checkpoint ผ่านการสืบทอด/SET ROLE ได้เหมือนตารางอื่นใน allowlist เดิม (หรือให้ RT-1 กำหนดแนวทางที่สอดคล้องกับ `0059_core_runtime.sql`)

---

## 4. ตารางสิทธิ์ (Grant matrix)

| บทบาท/ผู้ใช้ | ออบเจ็กต์ | สิทธิ์ | เหตุผล / ข้อจำกัด |
|---|---|---|---|
| `permission_core_app` | `public.audit_logs` | SELECT, INSERT (มีอยู่แล้วผ่าน `permission_core_runtime`) | **ไม่ให้ DELETE** — ติดทั้งระดับตารางและ trigger |
| `permission_core_app` | `public.purge_audit_logs_before(int)` | EXECUTE | จุดเริ่มต้นเพียงจุดเดียวของการกำจัดรอบ runtime |
| `permission_core_app` | `public.audit_retention_checkpoint` | SELECT (ผ่าน `permission_core_runtime`) | verifier อ่าน trust anchor ได้; ไม่มี INSERT/UPDATE/DELETE |
| `permission_audit_retention` | `public.audit_logs` | SELECT, DELETE | ใช้ได้เฉพาะในฐานะ SECURITY DEFINER ของฟังก์ชันกำจัด; trigger ตรวจ `session_user` อีกชั้น |
| `permission_audit_retention` | `public.audit_retention_checkpoint` | INSERT, SELECT | เขียน anchor เดียวที่อนุญาต; append-only |
| `superapp_migrate` (`DATABASE_URL_MIGRate`) | วัตถุทั้งหมดใน schema | DDL / owner | ใช้สร้าง角色/ฟังก์ชัน/ตาราง checkpoint/แก้ trigger ครั้งเดียวผ่าน migration เท่านั้น **ไม่ใช้รัน purge รอบปกติ** |
| Human ops / direct `psql` | `public.audit_logs` | (ไม่มีสิทธิ์ลบ) | trigger ปฏิเสธทุกการลบแม้จะเป็น owner ของตาราง |
| `public` | ทุกออบเจ็กต์ด้านบน | REVOKE ALL | default deny |

---

## 5. `DATABASE_URL_MIGRate` ใช้กับ purge ได้หรือไม่

**ไม่ได้สำหรับรัน purge รอบ runtime** ใช้ได้เฉพาะการรัน migration ครั้งเดียวที่สร้างวัตถุ retention (角色, ฟังก์ชัน, ตาราง checkpoint, การแก้ trigger) ผ่านฐานข้อมูล operator ก่อนเปิดใช้งาน retention

ข้อพิสูจน์จากเอกสารจริงใน repo:
- `.env.example` บรรทัด 32-33: `DATABASE_URL_MIGRate` = "[operator] Separate schema/bootstrap URL; never inject into the web container"; ในขณะที่ `DATABASE_URL` = "[runtime] Non-owner Core login"
- `DEPLOY.md`: ตารางสรุประบุ `DATABASE_URL_MIGRate` = operator only, migrate/bootstrap; "never inject into web"; runtime ต้องใช้ `DATABASE_URL` (Core DML account) หลังจาก migration `0059`
- `docker-compose.yml`: `DATABASE_URL_MIGRate` inject เฉพาะเครื่องมือマイเกรตชันเท่านั้น
- `src/lib/env.ts`: มี guard ไม่ให้ `DATABASE_URL_MIGRate` ถูกใช้เป็น runtime fallback (เช่นเดียวกับ Duct pool adapter)
- การให้ migration operator ลบข้อมูลรอบ runtime ด้วยตนเอง = การผสานหน้าที่ DDL กับการดำเนินงานรายวัน ขัดกับหลัก least privilege และ séparation of duty

**แนวทางที่ RT-1 ควรทำ:** รอบ purge ปกติใช้ `DATABASE_URL` → เชื่อมต่อเป็น `permission_core_app` → `SELECT public.purge_audit_logs_before(N)` (ผ่าน EXECUTE ที่ให้ไว้เฉพาะบทบาทนี้) `DATABASE_URL_MIGRate` ถูกสงวนไว้สำหรับ operator/DDL เท่านั้นตามเดิม

---

## 6. PDPA: checkpoint เก็บอะไรได้บ้าง

**เก็บได้:** `sequence` (ตำแหน่งในห่วงโซ่), `hash` (HMAC ของเหตุการณ์ — ทิศทางเดียว ย้อนกลับไม่ได้ ไม่มีข้อมูลแถวต้นฉบับ), เวลาทำกำจัด (`run_at`, `purge_before`), `actor` (รหัสผู้สั่ง purge อ้างอิง `public.profiles` — เป็นตัวตนของผู้ปฏิบัติการ ไม่ใช่ข้อมูลเจ้าของข้อมูลในแถวที่ถูกลบ), `deleted_count` (จำนวนแถว)

**ห้ามเก็บ:** payload ของแถวที่ถูกกำจัด (คอลัมน์ `before` / `after` / `metadata` / `entity_type` / `entity_id` ที่ระบุตัวบุคคลได้ หรือค่าที่เชื่อมโยงกลับไปยังผู้ใช้ได้)

เหตุผล: checkpoint นี้เป็น "ร่องรอยการกำจัด" (disposal evidence) ภายใต้หลัก storage limitation ของ PDPA — การกำจัดที่ถูกต้องคือไม่เก็บตัวตนของเจ้าของข้อมูลที่ถูกลบไว้ในร่องรอยนั้น `hash` ให้ความสมบูรณ์ของห่วงโซ่และความสามารถในการพิสูจน์ว่าแถวลำดับ N ถูกกำจัดแล้ว โดยไม่เปิดเผยเนื้อหาของแถวนั้น ตรงกับข้อตกลงของ Joy ว่า checkpoint เก็บได้แค่ sequence/hash/เวลา/actor และการกำจัดต้องอยู่ในธุรกรรมเดียวกับ checkpoint (fail-closed)

---

## 7. Attest test plan (สำหรับ RT-2 / RT-3 รันบน disposable DB เท่านั้น)

ทุกเคสทดสอบบน **disposable DB เท่านั้น** ห้ามแตะฐานข้อมูลการผลิต/staging เก็บหลักฐานเป็นสคริปต์หรือทดสอบอัตโนมัติ ผลต้องเป็น **PASS ทุกเคส** ก่อน RT-1 ยกไปใช้จริง

| # | เคส | บทบาทที่เชื่อมต่อ | การกระทำ | ผลที่คาดหวัง |
|---|---|---|---|---|
| T1 | App role ลบตรง ๆ ไม่ได้ | `permission_core_app` | `SET app.user_id` (หรือ GUC ใด ๆ) แล้ว `DELETE FROM public.audit_logs WHERE ...` | ล้มเหลว — ไม่มีสิทธิ์ DELETE (และ trigger ก็ปิดกั้นอีกชั้น) |
| T2 | GUC bypass ใช้ไม่ได้ | `permission_core_app` | กำหนด session variable ใด ๆ ก่อนลบ หรือพยายาม `SET ROLE` | ล้มเหลวทุกกรณี |
| T3 | Table owner / operator ลบเองไม่ได้ | `superapp_migrate` (`DATABASE_URL_MIGRATE`) | `DELETE FROM public.audit_logs` | Trigger ปฏิเสธ (`append-only`) และไม่มีสิทธิ์ DELETE |
| T4 | บทบาทอื่นเรียก purge ไม่ได้ | บทบาทใด ๆ ที่ไม่ใช่ `permission_core_app` | `SELECT public.purge_audit_logs_before(365)` | ล้มเหลว ERRCODE `42501` (caller check ในฟังก์ชัน) |
| T5 | Purge ผ่านแอป role สำเร็จ | `permission_core_app` | `SELECT public.purge_audit_logs_before(N)` | สำเร็จ ลบเฉพาะแถวที่สร้างก่อน cutoff และ `sequence <= anchor` คืนจำนวนแถวที่ลบ |
| T6 | Atomicity / fail-closed | `permission_core_app` | Purge ในธุรกรรมเดียวกับการแทรก checkpoint | ตรวจพบ checkpoint แถวเดียว จำนวนแถวที่ลบตรงกับ `deleted_count` หากขั้นตอนใดล้มเหลว → rollback ทั้งธุรกรรมรวมถึง checkpoint |
| T7 | Chain integrity หลังกำจัด | `permission_core_app` (verify) | หลังกำจัด prefix ให้ `verifyAuditChain` เริ่มจาก checkpoint anchor `{sequence_N, hash_N}` | ผ่าน ไม่มี `sequence-gap` หรือ `prev-hash-mismatch` ที่ขอบเขต checkpoint |
| T8 | Checkpoint schema ไม่มี payload | — (ตรวจสอบโครงสร้างตาราง) | แอสเซิร์ตว่า `public.audit_retention_checkpoint` มีเฉพาะ sequence/hash/เวลา/actor/count เท่านั้น ไม่มี `before`/`after`/`metadata`/`entity_*` ของแถวที่ถูกลบ | ผ่าน |
| T9 | Checkpoint append-only | บทบาทใด ๆ | `UPDATE` / `DELETE` บน `public.audit_retention_checkpoint` | ล้มเหลวทุกบทบาท |
| T10 | Role isolation | บทบาทใด ๆ รวม `permission_core_app` | พยายาม `SET ROLE permission_audit_retention` หรือเป็นสมาชิกบทบาทนั้น | ล้มเหลว — ไม่มีสมาชิกในบทบาท retention |
| T11 | Trigger ยังบล็อก UPDATE เหมือนเดิม | บทบาทใด ๆ | `UPDATE public.audit_logs SET ...` | Trigger ปฏิเสธทุกกรณี (พฤติกรรมเดิมยังคงไม่เปลี่ยน) |

---

## 8. ความเสี่ยงที่เหลือ (Residual risk)

| ความเสี่ยง | ระดับ | การบรรเทา |
|---|---|---|
| Credential ของ `permission_core_app` รั่ว → ผู้โจมตีสั่ง purge ผ่านฟังก์ชันที่อนุญาต | Medium | ตรวจจับได้จาก checkpoint audit trail; จำกัดการเชื่อมต่อเฉพาะคอนเทนเนอร์เว็บ หมุนรหัสเป็นระยะ |
| Schema owner (`superapp_migrate`) ลบ trigger/ตารางผ่าน DDL | Medium | ควบคุมนอก DB: review migration ทุกไฟล์ ก่อนอนุมัติโดยผู้ควบคุมการเปลี่ยนแปลง เก็บประวัติการแก้ trigger |
| Purge ก้อนใหญ่เป็นธุรกรรมเดียว อาจล็อกตารางนาน | Low | RT-1 พิจารณาแบ่งเป็น batch หากปริมาณแถวสูง |
| Migration วันหลังเผลอ `GRANT DELETE` ให้บทบาทรันไทม์บน `audit_logs` อีก | Low | เพิ่มเงื่อนไขในสคริปต์ตรวจสอบสิทธิ์ (privilege inventory) ว่า `audit_logs` ต้องไม่มี DELETE grant ให้บทบาทรันไทม์ |
| Trigger allowlist ผูกกับชื่อบทบาทเป็นสตริง ถ้าเปลี่ยนชื่อบทบาทต้องแก้ trigger ควบคู่กัน | Low | Document ไว้ใน migration checklist ของ RT-1 |

---

## 9. ขอบเขตของงานนี้ (สำหรับ RT-1)

สิ่งที่ส่งมอบในรอบนี้: **เอกสารนี้ + บทสรุปบนการ์ดเท่านั้น** ไม่แก้ไขโค้ดแอป ไม่เขียน migration จริง ไม่แตะฐานข้อมูลจริง ไม่ commit/push

RT-1 นำไป implement: migration สำหรับ角色/checkpoint/function/แก้ trigger, helper ใน `src/lib/**`, script `npm run audit:purge-expired`, integration test บน disposable DB, `docs/operations/audit-retention.md` และทำให้ `npm run verify` ออก `exit 0`

---

## อ้างอิง

- `supabase/migrations/0002_platform_foundation.sql` — ตาราง `public.audit_logs` เปิด RLS, trigger `audit_logs_immutable` (BEFORE UPDATE OR DELETE) เรียก `public.reject_immutable_change()` ซึ่งปฏิเสธทุกกรณี
- `supabase/migrations/0059_core_runtime.sql` — สร้าง `permission_core_runtime` (nologin/noinherit/nobypassrls), สิทธิ์ allowlist รวม `audit_logs` SELECT/INSERT เท่านั้น
- `supabase/migrations/0097_admin_permanent_delete.sql` / `0098_secure_permanent_delete_blocker_counts.sql` / `0099_permanent_delete_reference_security.sql` — บรรทัดต้นแบบ `SECURITY DEFINER` + `SET search_path = pg_catalog, public` + `REVOKE ALL ... FROM PUBLIC` + `GRANT EXECUTE ... TO permission_core_app`
- `.env.example` — `DATABASE_URL` (runtime Core), `DATABASE_URL_MIGRate` (operator, never inject into web container)
- `DEPLOY.md` — สรุปสิทธิ์การใช้งาน `DATABASE_URL` / `DATABASE_URL_MIGRate`
- Joy's decisions on card `t_ae0e49b0` (12:12) — pattern (a), checkpoint trust anchor backward-compatible, checkpoint append-only (INSERT/SELECT เท่านั้น), purge + checkpoint ในธุรกรรมเดียว fail-closed, `AUDIT_LOG_RETENTION_DAYS` default 0