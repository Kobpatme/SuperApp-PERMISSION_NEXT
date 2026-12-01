# การประมวลผล KPI รายเดือน

เจ้าของยืนยัน 20/11/2569 ให้ใช้เดือนปฏิทินตาม `Asia/Bangkok` ช่วงเวลาเป็นต้นเดือน 00:00 ถึงต้นเดือนถัดไป 00:00 แบบไม่รวมปลายช่วง ยึด `occurred_at` ของเหตุการณ์ ใช้เฉพาะกฎและน้ำหนักที่ตั้งไว้ ไม่มีอัตรา/น้ำหนักตัวอย่างหรือการหารเป้าหมายรายปีเป็นรายเดือน

## ขอบเขตและการเปิดใช้

- ต้องมี migration `0073_kpi_worker.sql` บนฐานเป้าหมายก่อนเปิด worker การเพิ่ม migration ใน Git ไม่ใช่การอนุมัติลงฐานจริง
- ให้ผู้ดูแลฐานข้อมูลเตรียม login แยกซึ่งเป็นสมาชิก `permission_kpi_worker` เท่านั้น ไม่ใช้ table owner, superuser, BYPASSRLS หรือ login ของแอป ห้ามเปลี่ยนสิทธิ์ผู้ใช้ปกติเพื่อให้ worker ทำงาน
- ตั้ง `KPI_WORKER_DATABASE_URL` ผ่านการจัดการ secret ของระบบ และตั้ง `KPI_WORKER_ENABLED=true` โดยชัดแจ้ง ไม่มี fallback ไป `DATABASE_URL`; ค่าเริ่มต้นปิดและไม่เชื่อมฐานข้อมูล
- `npm run worker:kpi` ทำหนึ่ง batch; `npm run worker:kpi -- --watch` ทำต่อเนื่องทุก 5 วินาที ภายใต้ process supervisor ที่ผู้ดูแลกำหนด ไม่มีการติดตั้ง service หรือ schedule อัตโนมัติจากโค้ดนี้
- runtime ต้องรองรับ `node --experimental-strip-types` ตามคำสั่งใน package scripts; ใช้ evaluator เดียวกับ `src/lib/kpi-engine.ts` ไม่ทำสูตรซ้ำใน worker

## ข้อมูลและความทนทาน

`runMaterialChange` ผูก `activityEventId` กับ outbox ของเหตุการณ์ใหม่ใน transaction เดียวกัน Worker รับเฉพาะ `work.task.completed.v1` ที่มี link และผ่าน `kpi_eligible` ไม่ย้ายหรือย้อนประมวลผล outbox เดิมที่ไม่มี link โดยอัตโนมัติ

`kpi_event_jobs` เป็น receipt ของ consumer นี้โดยเฉพาะ การคำนวณไม่แก้ `outbox_messages.published_at` หรือ attempt ของระบบส่งเหตุการณ์กลาง จึงไม่ทำให้งานของ consumer อื่นหายไป แต่ละ batch สร้าง job ได้ไม่เกิน 100 และประมวลผลปกติ 20 รายการ มี unique event/outbox keys, row lock/skip-locked และ advisory lock ต่อเจ้าของ/metric/เวอร์ชัน/เดือน

การสร้าง facts, monthly snapshot, calculation run, audit และการจบ job อยู่ใน transaction เดียวกัน การรันซ้ำไม่เพิ่มคะแนนซ้ำ ใช้ exact decimal evaluator และ PostgreSQL numeric; snapshot รวมเฉพาะ facts ที่ applied ของ calculation version เดียวกัน กฎที่ไม่เข้าเงื่อนไขไม่สร้างคะแนน เป้าหมายบนหน้า KPI ต้องตรงช่วง snapshot และให้เป้าหมายรายบุคคลมาก่อนทีม ไม่อนุมานการแปลงเป้าหมายต่างช่วง

## ข้อผิดพลาดและการกู้คืน

คำสั่งธุรกิจไม่ต้องรอ worker ถ้าคำนวณล้มเหลวจะ rollback เฉพาะการคำนวณ เก็บ error code ที่ไม่ประกอบด้วย SQL/parameters/ข้อมูลดิบ แล้ว retry แบบ backoff สูงสุด 8 ครั้ง จากนั้นรอผู้ดูแลตรวจสอบ หน้า Admin ส่วนสถานะการเชื่อมต่อข้อมูลแสดงคิวรอ/ต้องตรวจสอบ/ประวัติเดิมที่ต้องทบทวน เฉพาะผู้มี `core.audit.read`

หลังแก้สาเหตุแล้ว `npm run worker:kpi -- --retry-failed` นำ job ที่ครบ 8 ครั้งกลับเข้าคิวได้สูงสุด 100 รายการ แล้วประมวลผลตาม batch ปกติ ไม่แก้กฎย้อนหลังหรือเขียนทับ facts เดิม การเปลี่ยนนโยบาย/adjustment/ย้อนคำนวณข้อมูลเก่ายังต้องมีการตัดสินใจและหลักฐานแยกตาม OQ-004

หยุด worker หรือคืน `KPI_WORKER_ENABLED=false` เพื่อ rollback การเปิดใช้งาน คง queue, facts, audit และ schema ไว้ ไม่ลบหลักฐานหรือเรียก destructive migration rollback

## ตรวจซ้ำ

- `npm run test:kpi-worker` ตรวจขอบเดือน/ปี อธิกสุรทิน และการปฏิเสธ role ที่อันตราย
- `KPI_TEST_OPERATOR_URL` ต้องเป็นฐาน `/postgres` บน loopback สำหรับ fixture โดยเฉพาะ แล้วรัน `npm run test:kpi-worker:db` ชุดนี้สร้างฐาน/บัญชีสังเคราะห์เฉพาะของตัวเอง ลง migrations และล้างเฉพาะเป้าหมายที่ตรวจชื่อแล้ว ไม่ fallback ไปฐานใช้งาน
- DB tests ครอบคลุม concurrent processing, exact decimals, dedupe/replay, transaction rollback, bounded retry, consumer independence และการห้ามอ่าน credentials/แก้กฎ/ลบ facts/ack outbox ของผู้อื่น
- GitHub quality job มี PostgreSQL fixture และรันทั้งสองคำสั่ง; การแก้ workflow ไม่ใช่หลักฐานว่า CI ภายนอกรันผ่านแล้ว
