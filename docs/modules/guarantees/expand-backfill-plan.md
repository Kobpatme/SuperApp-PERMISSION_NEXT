# แผนย้าย `guarantee_work_items.data`: Expand → Backfill → Dual-read/Write → Contract

**สถานะ:** planning-only — เอกสารนี้ไม่แก้ runtime, ไม่เขียนหรือ apply migration, ไม่แตะฐานข้อมูล และไม่ deploy  
**ขอบเขตข้อมูล:** `public.guarantee_work_items.data` จาก JSONB ก้อนเดียวไปสู่คอลัมน์จริง  
**Repository ที่อ่าน:** `D:\WebApp\SuperAppPN` (junction ไปยัง `D:\WebApp\SuperApp PERMISSION_NEXT`)  
**หลักสำคัญ:** ในช่วง rollout JSONB ยังเป็น compatibility mirror จนกว่าจะผ่าน contract gate; ห้าม drop `data` ใน rollout เดียวกับการเพิ่มคอลัมน์

## 1. หลักฐาน baseline ที่ต้องยึด

### 1.1 Schema ปัจจุบัน

จาก `supabase/migrations/0009_guarantee_v2_workflow.sql:2-14` ตารางมี `id` เป็น UUID primary key (`:3`), FK `owner_id`/`team_id`/`tl_assignee_id` (`:4-6`), workflow `status` (`:7`), `place`/`area` (`:8-9`), JSONB `data` ที่ห้ามเป็นชนิดอื่นนอกจาก object (`:10`), optimistic-lock `version` (`:11`) และ timestamps (`:12-13`).

`data` ยังเป็นแหล่งเก็บค่าที่ถูก query โดย expression indexes ใน `supabase/migrations/0079_guarantee_list_indexes.sql:4-13` ได้แก่ `owner`, effective `area`, `dateReq` year และ `no`. ดังนั้นการเปลี่ยนแหล่งอ่านต้องรักษาความหมายและ index coverage เหล่านี้ก่อนลบ expression indexes

> หมายเหตุ: migration `0009` ที่อ่านมีคอลัมน์ตามข้างต้นเท่านั้น การเสนอคอลัมน์ใหม่ในเอกสารนี้เป็น target contract ไม่ใช่การยืนยันว่า schema ปัจจุบันมีคอลัมน์เหล่านั้นแล้ว

### 1.2 จุดอ่าน/ใช้ JSONB จริง

หลักฐานอย่างน้อยสามจุดที่ต้อง migrate พร้อมกัน:

1. `src/lib/deposit-list-query.ts:33-34` สร้าง `jsonText(key)` จาก `guaranteeWorkItems.data->>key`; ถูกใช้เป็น filter ที่ `:80-87` และ workflow SQL ที่ `:56-75` รวมถึง money expression ที่ `:48-54` (`deposit`, `demolish`, `fee`, `other`).
2. `src/lib/deposit-v2-server.ts:38-41` ทำ `depositRowToRecord` ด้วย `{ ...row.data }` และ fallback `area` จาก `row.data.area`; ที่ `:44-46` ค้นหา `cid`, `no`, `customer`, `owner`, `pr`, `area` ผ่าน `data->>`.
3. `src/lib/deposit-v2-server.ts:61-65` ใช้ `data->>'complete_tl'` และ `data->>'off_service_status'` คัดทีมติดตั้ง.
4. `src/app/(platform)/guarantees/actions.ts:50-53` เขียน `data: parsed.data` ตอน create; `:71-84` merge JSONB ตอน update และ `:115-127` merge/mutate JSONB ตอน transition.
5. `src/lib/deposit-v2-domain.ts:39-58`, `:60-75`, `:82-91` แปลงค่าการเงินและอ่าน workflow fields จาก object ที่มาจาก JSONB/API ด้วยกติกา domain ปัจจุบัน

จุดเหล่านี้คือ **migration inventory**; งานนี้ยังไม่แก้ไฟล์ใดใน runtime

## 2. Ownership และ target model

### 2.1 กติกา ownership

| กลุ่ม | เจ้าของหลัง contract | คอลัมน์เป้าหมาย | JSONB ระหว่าง rollout |
|---|---|---|---|
| Identity/concurrency (`id`, FK, `version`, timestamps) | relational | คอลัมน์เดิม | ห้ามนำค่าจาก `data` มา override |
| Workflow และ scope (`status`, `place`, `area`) | relational | คอลัมน์เดิม | mirror ได้ แต่ไม่ใช่ source of truth |
| เงิน (`deposit`, `demolish`, `fee`, `other`) | relational | `deposit_amount`, `demolish_amount`, `fee_amount`, `other_amount` เป็น `numeric(18,2)` | mirror เป็น string/number เพื่อ legacy readers |
| ค้นหา/ตัวตนของรายการ (`cid`, `no`, `pr`, `customer`, `owner`) | relational | `cid`, `sequence_no`, `pr_number`, `customer_name`, `owner_name` | mirror จน dual-read ผ่าน |
| workflow mirrors (`status_final`, `complete_tl`, `depReturn`, `demoReturn`, `off_service_status`, `off_service_requested`, dates) | relational | ชื่อ snake_case ที่กำหนดใน data dictionary | mirror และ normalize เฉพาะรูปแบบที่ประกาศ |
| dates (`dateReq`, `dateDue`, `tl_due_date`, `off_service_due_date`, `date_return`, `dateAcc`, `dateCheck`, `install_date`) | relational | `date` หากเป็นวันธุรกิจ; `timestamptz` เฉพาะเวลาที่ source มีเวลา | เก็บ raw ไว้จน verify |
| evidence (`pdf_*`) | relational หรือ evidence relation (ต้องตัดสินก่อน implement) | ห้ามใช้ JSONB เป็น canonical path | mirror ระหว่าง compatibility window |
| activity `log` | `guarantee_work_events` | normalized event rows; ไม่ย้าย array แบบเงียบ ๆ | เก็บ raw เฉพาะเพื่อ replay/audit |
| display-only/rare fields (`other_desc`, `tl_team`, contact, phone, project, deal, payTo, payType, detail, note, unknown keys) | `meta` JSONB จนกว่าจะมี query/constraint ที่ชัด | `meta jsonb not null default '{}'` | คง key เดิมไว้ใน meta |
| duplicate `place`, `area` ใน JSONB | top-level relational columns | ใช้ `place`/`area` เดิม | ห้ามให้สองแหล่งเขียนคนละค่า |

ก่อน expand ต้อง freeze data dictionary: ชื่อคอลัมน์, type, allowed values, timezone/date format, null policy และผู้รับผิดชอบตรวจ reconciliation ของแต่ละ field ห้ามสร้างคอลัมน์จาก key ที่สะกดต่างกันโดยไม่มี mapping ที่อนุมัติ

### 2.2 Canonical conflict rule

หลัง backfill ให้ relational column เป็น canonical; `data` เป็น compatibility mirror เท่านั้น. ถ้า source และ target ต่างกัน:

- ระหว่าง backfill ให้บันทึก conflict พร้อม `item_id`, key, raw value, normalized value และ reason โดยไม่กลบ raw JSONB
- invalid ที่แก้แบบ deterministic ได้ให้ normalize ตามกติกา §3
- invalid ที่ตีความไม่ได้ให้ target เป็น `NULL` (หรือ quarantine) และ **ห้ามเดา**
- dual-write ต้องคำนวณ normalized payload ครั้งเดียว แล้วเขียน target และ mirror จากผลเดียวกันใน transaction เดียว

## 3. Null, invalid และ normalization contract

| Field family | Valid input | `NULL`/ว่าง | Invalid | Target policy |
|---|---|---|---|---|
| money 4 fields | decimal text/number, comma-separated Thai/full-width digits หลัง normalize | `0` เมื่อ “ไม่มีจำนวนเงิน” ตาม domain ปัจจุบัน | non-numeric, scientific notation, negative, overflow | `numeric(18,2)`; เก็บ quarantine/error counter; ห้ามแปลงเป็นค่าบวกโดยเงียบ |
| booleans (`depReturn`, `demoReturn`, `off_service_requested`) | ประกาศ mapping exact: `yes/true/1` และ false set ที่ approved | `false` เฉพาะเมื่อ policy ระบุว่า absent = false | ค่าอื่น | quarantine หรือ `NULL` ใน staging; ห้ามตีความทุกค่าที่ไม่ใช่ true เป็น false โดยไม่บันทึก |
| enumerations/status | exact allowed values จาก workflow/domain | `NULL` หาก optional | case/label ที่ไม่อยู่ใน mapping | `NULL` + invalid counter; ไม่ทำ case-folding จน status เดิมเปลี่ยนความหมาย |
| dates | ISO date หรือรูปแบบที่ `parseDateValue` รองรับ รวม พ.ศ. ตามกติกาเดิม | `NULL` | parse ไม่ได้/วันไม่จริง | `NULL` + raw/conflict record |
| identifiers/text | trim; preserve literal case ตาม business rule | `NULL` (ไม่ใช่ empty string ใน relational) | เกิน length/control chars/path ที่ไม่ปลอดภัย | reject/quarantine; ห้าม truncate identifiers เงียบ ๆ |
| evidence paths | path ที่ผ่าน storage/path validation | `NULL` | traversal หรือ path นอก namespace | `NULL` + security error; ไม่สร้าง link |
| unknown keys | object และ bounded size | `{}` สำหรับ `meta` | non-object `data` (schema ปัจจุบันห้ามอยู่แล้ว) | ไม่สูญหาย: เก็บใน `meta` พร้อม collision report |

การ normalize ต้อง pure และ deterministic; ไม่เรียก network, ไม่แก้ไฟล์ evidence และไม่แก้ค่าใน `data` ต้นฉบับระหว่าง backfill. แยก counters อย่างน้อย `processed`, `updated`, `unchanged`, `invalid`, `conflict`, `failed` และทำให้ row ที่ invalid ไม่ทำให้ batch อื่นหาย

## 4. Financial decimal semantics

- ใช้ PostgreSQL `numeric(18,2)` ให้สอดคล้องกับจำนวนเงิน guarantee ที่มีอยู่ใน `supabase/migrations/0005_guarantee.sql:9-12`, `:15-22`, `:24-30` ซึ่งใช้ `numeric(18,2)`.
- ใช้ `Decimal`/PostgreSQL numeric เท่านั้น; ห้ามใช้ JavaScript `Number` คำนวณยอดรวม. ปัจจุบัน domain ใช้ `decimal.js` ที่ `src/lib/deposit-v2-domain.ts:3`, `:39-55`, `:101-147`.
- ห้าม implicit rounding: input ที่มี scale มากกว่า 2 ให้เป็น invalid/quarantine หรือใช้ rounding mode ที่ business owner อนุมัติเป็นลายลักษณ์อักษรก่อน rollout; แผนนี้เลือก reject เพื่อไม่เปลี่ยนยอดเงียบ ๆ.
- เงินต้องไม่ติดลบ. แยก “missing/invalid” ออกจากศูนย์ในรายงาน reconciliation แม้ target operational value จะใช้ `0` เมื่อ policy ระบุ absent = zero.
- Normalize comma และ Thai/full-width digits ตาม behavior ที่เห็นใน `deposit-v2-domain.ts:35-47` และ SQL ที่ `deposit-list-query.ts:48-54`; reject scientific notation ตาม regex เดิม.
- Compare sums ด้วย numeric exact equality หลัง normalize และรายงาน `source_sum`, `target_sum`, `delta`, จำนวน invalid และจำนวน NULL; ห้ามเทียบด้วย float tolerance.

## 5. Idempotent backfill contract

### 5.1 Stable key และ cursor

- Primary idempotency key ของ row คือ `guarantee_work_items.id` UUID (`0009...sql:3`); ห้ามใช้ array position, updated timestamp หรือ random batch id เป็น row identity.
- อ่านแบบ keyset `(id > :last_id)` โดยกำหนด deterministic ordering `ORDER BY id`; เก็บ `last_id` ต่อ job และใช้ advisory/job lock กัน concurrent workers.
- Control record key ต้องเป็น `(job_name, source_schema_version, target_schema_version, item_id)` unique หรือเทียบเท่า เพื่อ replay ได้โดยไม่สร้างผลซ้ำ. Batch id เป็น telemetry ไม่ใช่ idempotency key.
- ทุก row update ต้องมี predicate `WHERE id = :id` และ optimistic guard เมื่อจำเป็น; เขียนเฉพาะเมื่อ target `IS DISTINCT FROM` normalized value.
- ถ้าขัดจังหวะหลังบาง row ใน batch ให้รันซ้ำได้: row ที่เขียนครบจะเป็น `unchanged`, row ที่เหลือจะถูกทำต่อ. ห้าม mark batch complete ก่อน post-write verification.

### 5.2 Backfill algorithm (เสนอ ไม่ใช่คำสั่งให้รัน)

1. Snapshot source schema/target version และเลือกช่วง keyset; ไม่ใช้ `OFFSET`.
2. อ่าน `id`, `version`, `data` และ canonical top-level fields ใน read-only transaction.
3. Normalize ทุก field ด้วย pure function เดียวกับที่ dual-write จะใช้.
4. เขียน target columns ใน transaction ต่อ batch พร้อม `updated_at`/`version` policy ที่เจ้าของอนุมัติ (ไม่ increment `version` หากเป็น maintenance-only backfill หรือ increment อย่างสม่ำเสมอ — ห้ามปะปน).
5. เขียน control row/status และ counters ใน transaction เดียวกับ row updates.
6. Verify row count, field-level equality และ financial sums; เฉพาะเมื่อผ่านจึง advance cursor.
7. Retry เฉพาะ transient error ด้วย backoff; invalid data ไป quarantine แล้วเดินหน้าต่อได้ตาม threshold.

**หยุด batch/หยุด rolloutเมื่อ:** target/source ต่างกันใน canonical field ที่ normalize แล้ว, sum มี delta, FK/check violation, invalid rate เกิน threshold ที่อนุมัติ, หรือพบ concurrent writer ที่ไม่ใช้ dual-write. ทุก threshold ต้องเป็นค่าที่กำหนดก่อนเริ่ม ไม่ใช่ปรับหลังเห็นผล

## 6. ลำดับ rollout และ per-step verification

### Step 0 — Inventory/freeze (ยังไม่เปลี่ยน schema)

- Freeze data dictionary, mappings และ null/decimal policy.
- Inventory ทุก reader/writer ตาม §1.2; เพิ่ม contract tests ที่เปรียบเทียบ JSONB projection กับ column projection.
- **ผ่านเมื่อ:** inventory ครบ, owner sign-off ครบ, no unresolved key collision, `npm run check:imports` ผ่านบน source tree.
- **rollback:** ยกเลิกแผนก่อนมี mutation; ไม่มี data impact.

### Step 1 — EXPAND (additive only)

- เพิ่ม nullable target columns และ `meta`; อย่าเพิ่ม `NOT NULL DEFAULT 0` ก่อนยืนยัน null semantics เพราะ default อาจซ่อน missing/invalid.
- เพิ่ม check constraints แบบ `NOT VALID` เฉพาะที่ไม่ทำให้ legacy rows เขียนไม่ได้; เพิ่ม indexes ใหม่โดยไม่ลบ indexes เดิม.
- **ตรวจ:** row count และทุก `data` hash ไม่เปลี่ยน; `information_schema` มี columns/types/constraints ตรง dictionary; write-path compatibility smoke test; lock/latency อยู่ใน budget.
- **rollback:** ก่อน backfill ให้ drop เฉพาะ additive columns/constraints/indexes ที่ migration นี้สร้าง (ต้องมี migration rollback ที่ระบุชื่อจริง); ห้าม reset ตารางหรือแก้ JSONB.

### Step 2 — BACKFILL (ยัง JSONB เป็น source)

- Run idempotent keyset job ตาม §5; บันทึก quarantine/conflicts และ source/target checksum per row.
- **ตรวจต่อ batch:** processed = updated + unchanged + invalid (ตามนิยาม), ไม่มี failed ที่ถูกซ่อน, ทุก canonical field ผ่าน equality rule, sums exact, cursor monotonic, rerun batch เดิมให้ `updated=0` และผลรวมเดิม.
- **gate:** all rows processed, invalid/conflict อยู่ใน signed-off threshold หรือได้รับ remediation plan; ไม่มี data loss.
- **rollback:** หยุด worker; ยังคง columns ไว้เพื่อ retry; readers ยังใช้ JSONB; ห้ามล้าง control evidence หรือเขียนทับ raw source.

### Step 3 — VALIDATE/index

- Validate constraints หลัง invalid/quarantine ถูกจัดการ; สร้าง index ใหม่และทดสอบ query plan เทียบกับ `0079...sql:4-13`.
- **ตรวจ:** no unvalidated constraints, no index build failure, column-vs-JSONB result sets deep-equal สำหรับ filter/sort/pagination, financial aggregates equal.
- **rollback:** drop only new constraints/indexes; keep populated columns and JSONB mirror.

### Step 4 — DUAL-WRITE (columns + JSONB)

ลำดับใน transaction เดียว:

1. ตรวจ session/RBAC, optimistic `version` และ validate input.
2. Merge logical command กับ current canonical row แล้ว normalize ครั้งเดียว.
3. เขียน relational columns ก่อน แล้วเขียน JSONB compatibility mirror จาก normalized result (หรือใช้ statement เดียวที่ atomic); เขียน audit/event ตาม transaction contract.
4. Increment `version` **ครั้งเดียวต่อ logical operation**, ไม่ใช่ครั้งละคอลัมน์.
5. อ่านกลับ row และ compare canonical projection ทันที; mismatch ให้ rollback.

ครอบคลุม create/update/transition/document upload/bulk ทุกจุดใน §1.2. Storage upload ต้องมี compensating behavior ตาม existing storage contract; ห้ามอ้างว่า DB transaction rollback ไฟล์ภายนอกได้เอง.

**ตรวจ:** canary แล้ว 100% ของ writes มีทั้งสอง representation; shadow comparison เป็น exact หลัง normalize; ไม่มี stale writer เขียน JSONB อย่างเดียว; event/audit count และ version semantics ไม่เปลี่ยน.

**rollback:** ปิด dual-write flag/rollback application ไปเวอร์ชันก่อนหน้าได้ตราบใดที่ JSONB ยังคงถูกเขียนและ canonical; ห้าม drop columns/data. ถ้า column write fail ให้ fail closed และ rollback transaction ไม่ใช่เขียน JSONB ต่อเพียงด้านเดียว.

### Step 5 — DUAL-READ (columns first, JSONB fallback ชั่วคราว)

- เปลี่ยน readers ทีละ domain: projection/record mapping, search/filter, workflow, facets/KPI, export และ detail.
- กติกาอ่าน: ถ้า column มีค่าให้ใช้ column; ถ้า `NULL` เพราะยังไม่ backfill ให้ fallback JSONB; ถ้าทั้งคู่มีค่าแต่ต่างกันให้ emit metric/error และเลือก relational canonical หลัง conflict policy.
- **ตรวจ:** replay fixture และ production-like read-only sample ให้ result set/order/page cursor/financial totals เท่ากัน; monitor fallback count ลดลงเป็นศูนย์; no unauthorized rows; performance budget ผ่าน.
- **rollback:** กลับ JSONB readers ได้โดยไม่เสียข้อมูล เพราะ dual-write ยังรักษา mirror.

### Step 6 — CONTRACT (หยุด dependency แต่ยังเก็บ rollback window)

- เมื่อ fallback = 0 ต่อ observation window และ writers/readers ทั้งหมดผ่าน contract test ให้หยุดการพึ่งพา JSONB; เปลี่ยน `data` เป็น empty compatibility payload หรือคง raw archive ตาม retention decision.
- **ตรวจ:** static search ไม่เหลือ production `data->>`/`row.data` สำหรับ canonical keys; runtime metric JSONB read/write = 0 ตาม window; columns complete; exact reconciliation; rollback drill ผ่าน.
- **rollback:** ยกเลิก contract constraint/flag และเปิด dual-read fallback; ห้าม drop `data` ใน step นี้.

### Step 7 — CLEANUP (แยก approval และ irreversible)

- หลัง retention/rollback window และ owner approval เท่านั้น จึงค่อยวางแผน drop JSONB, normalization/control artifacts และ obsolete expression indexes.
- **ตรวจ:** backup/restore drill, schema diff, no code/import references, migration rehearsal, explicit irreversible-change approval.
- **rollback:** หลัง drop `data` ไม่มี rollback แบบไม่กู้ backup; จึงไม่รวมการ drop ใน rollout เดียวกับ Step 6 และไม่ดำเนินการในงาน planning นี้.

## 7. Rollback matrix และ operational guardrails

| จุดที่พบปัญหา | การกระทำทันที | สิ่งที่ห้ามทำ |
|---|---|---|
| Expand | หยุด rollout; drop additive objects เฉพาะชื่อ migration | ห้ามแก้/ล้าง `data` |
| Backfill mismatch | pause worker, preserve quarantine/control evidence, ใช้ JSONB reads | ห้าม force-fill หรือ mark complete |
| Constraint/index | drop new constraint/index, keep columns | ห้าม drop legacy expression index ก่อน dual-read pass |
| Dual-write error | fail transaction; disable canary/rollback app | ห้ามปล่อย one-sided write |
| Dual-read mismatch | switch readers to JSONB, alert, compare projections | ห้าม contract/drop |
| Contract incident | remove contract gate, restore fallback, investigate | ห้ามแก้ raw JSONB แบบ mass update |
| Cleanup incident | restore from verified backup/run approved recovery | ถือว่า irreversible; ห้ามอ้าง rollback ปกติ |

ทุก phase ต้องมี owner, change window, alert threshold, readback evidence และ stop condition ที่บันทึกไว้ก่อนเริ่ม. งานนี้ไม่ apply migration ไม่ run backfill และไม่แตะ DB.

## 8. Acceptance/evidence สำหรับผู้รับช่วงต่อ

- [x] มี schema path:line (`0009...sql:2-14`) และ JSONB read/write paths มากกว่า 3 จุด
- [x] ระบุ field ownership, null/invalid, decimal exactness, idempotent key/cursor, dual-write order, rollback และ verification ต่อ step
- [x] แยก expand/backfill/dual-write/dual-read/contract/cleanup และระบุว่า contract/drop เป็นคนละขั้น
- [x] ระบุ known limitation: target column names/types และ evidence relation ต้องได้รับ owner sign-off ก่อน implementation; ไม่มีการเดา business policy ที่ source ไม่ยืนยัน
- [ ] Implementation, migration apply, database verification, deploy และ QA approval — **อยู่นอก scope ของเอกสารนี้**
