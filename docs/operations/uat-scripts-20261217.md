# UAT scripts — 17 ธ.ค. 2026

**สถานะ:** สคริปต์เตรียมพร้อม ไม่ได้รันจริง. ใช้ข้อมูลสังเคราะห์ UAT เท่านั้นและห้าม production. ทุกกรณีให้บันทึกผลจริง, เวลา, build, environment และไฟล์หลักฐานตามรูปแบบ `UAT-<ID>-<PASS|FAIL|BLOCKED>-01.png|txt`; redact PII/secret.

## Login / password / session / RBAC

### AUTH-01 — Login สำเร็จ
- โมดูล: Auth | บทบาท: พนักงานที่มีบัญชีทดสอบ active
- ขั้นตอน: เปิดหน้า login, ใส่ credential ของ fixture ผ่านช่องทางปลอดภัย, ส่งแบบฟอร์ม, เปิดหน้าเริ่มต้นที่ได้รับอนุญาต.
- คาดหวัง: เข้าได้และแสดงสถานะผู้ใช้/เมนูตามสิทธิ์; ห้ามบันทึก credential.
- หลักฐาน: `UAT-AUTH-01-PASS-01.png` หน้าหลัง login โดยปิดข้อมูลระบุตัวตน.
- อ้างอิง: `CODEX-MASTER-PLAN-V2.md` §3.1; `docs/open-questions.md` OQ-006.

### AUTH-02 — ข้อมูลรับรองผิด/บัญชีไม่พร้อม
- โมดูล: Auth | บทบาท: ผู้ทดสอบบัญชี fixture
- ขั้นตอน: ส่งรหัสผิดหนึ่งครั้ง; ทำซ้ำด้วยบัญชี fixture ที่ถูกระงับ (ถ้ามี).
- คาดหวัง: ข้อความปฏิเสธไม่เปิดเผยว่าบัญชีมีอยู่/ถูกล็อก; ไม่มี session.
- หลักฐาน: `UAT-AUTH-02-PASS-01.png` ข้อความ/สถานะตอบกลับ ไม่มี username.
- อ้างอิง: `CODEX-MASTER-PLAN-V2.md` §3.1; `docs/operations/e2e-release-subset.md` (security known issue).

### AUTH-03 — Lockout หลังลองผิดซ้ำ
- โมดูล: Auth | บทบาท: ผู้ทดสอบบัญชีล็อกได้เฉพาะ fixture
- ขั้นตอน: ใช้ fixture ที่ผู้ดูแลเตรียมให้; ส่งรหัสผิดจนถึง policy lockout; ทดลอง login ด้วยข้อมูลถูกระหว่างช่วง lock.
- คาดหวัง: บัญชีถูกปฏิเสธชั่วคราวตาม policy ที่ติดตั้ง, ข้อความไม่เปิดเผยสถานะบัญชี; ไม่ใช้บัญชีบุคคลจริง.
- หลักฐาน: `UAT-AUTH-03-PASS-01.txt` ผลตอบกลับ/เวลาแต่ละรอบ (ไม่มี credential).
- อ้างอิง: `CODEX-MASTER-PLAN-V2.md` §3.1; `docs/operations/handover-status-20261217.md` §4.

### AUTH-04 — เปลี่ยนรหัสและยกเลิก session เดิม
- โมดูล: Auth | บทบาท: ผู้ใช้ที่ต้องเปลี่ยนรหัส
- ขั้นตอน: เข้าด้วย fixture ที่กำหนดให้เปลี่ยนรหัส; เปลี่ยนตาม policy; ลองเปิด session เก่าหรือเรียกหน้าที่ต้อง login; login ใหม่.
- คาดหวัง: session เก่าถูกเพิกถอนตามข้อกำหนด; รหัสใหม่ใช้ได้และไม่แสดงค่าในหลักฐาน.
- หลักฐาน: `UAT-AUTH-04-PASS-01.png` สถานะ session เก่า/ใหม่.
- อ้างอิง: `CODEX-MASTER-PLAN-V2.md` §3.1; `docs/open-questions.md` OQ-006.

### AUTH-05 — Session หมดอายุ
- โมดูล: Auth | บทบาท: ผู้ใช้ทั่วไป
- ขั้นตอน: login บน fixture; รอ/จำลอง idle expiry ตามค่าที่ผู้ดูแลกำหนด; เรียกหน้าที่ต้องยืนยันตัวตน.
- คาดหวัง: ถูกพาไป login หรือได้ 401 API; ไม่มีข้อมูลส่วนตัว/การเปลี่ยนแปลงหลังหมดอายุ.
- หลักฐาน: `UAT-AUTH-05-PASS-01.txt` status/redirect โดยไม่แนบ cookie.
- อ้างอิง: `CODEX-MASTER-PLAN-V2.md` §3.1, §3.3.

### AUTH-06 — Deny-by-default / API ไม่มี session
- โมดูล: Auth/RBAC | บทบาท: anonymous หรือผู้ใช้ไม่มี capability
- ขั้นตอน: เปิด URL โมดูลที่ไม่มีสิทธิ์; เรียก API อ่าน/เขียนโดยไม่มี session; ทดลอง URL ตรง.
- คาดหวัง: หน้า/API ปฏิเสธ (API 401/403 ตามสถานะ); ไม่มีข้อมูลหรือ mutation.
- หลักฐาน: `UAT-AUTH-06-PASS-01.txt` status code และหน้าปฏิเสธ.
- อ้างอิง: `CODEX-MASTER-PLAN-V2.md` §2, §3.3; `docs/modules/admin.md`.

## Admin: users / roles / modules / audit

### ADM-01 — สร้างผู้ใช้ fixture
- โมดูล: Admin | บทบาท: Admin ที่ได้รับมอบสิทธิ์
- ขั้นตอน: สร้างผู้ใช้ด้วยรหัส UAT ที่ไม่ใช่บุคคลจริง; ใส่ข้อมูลขั้นต่ำ; บันทึก.
- คาดหวัง: validation ชัดเจน, ผู้ใช้ปรากฏในรายการ, มี audit; ไม่สร้างบัญชีจริง.
- หลักฐาน: `UAT-ADM-01-PASS-01.png` รายการที่ปิดข้อมูล.
- อ้างอิง: `docs/modules/admin.md`; `CODEX-MASTER-PLAN-V2.md` §4.

### ADM-02 — ผู้ไม่มีสิทธิ์จัดการ role ถูกปฏิเสธ
- โมดูล: Admin | บทบาท: ผู้ใช้ทั่วไปไม่มี `core.role.manage`
- ขั้นตอน: เปิดหน้า role หรือส่ง mutation โดยเรียก endpoint โดยตรง.
- คาดหวัง: 403/ปฏิเสธ; role และ permission matrix ไม่เปลี่ยน.
- หลักฐาน: `UAT-ADM-02-PASS-01.txt` ผลปฏิเสธและค่าก่อน/หลัง.
- อ้างอิง: `docs/modules/admin.md`; `CODEX-MASTER-PLAN-V2.md` §2, §4.

### ADM-03 — เปลี่ยน capability และตรวจสิทธิ์มีผล
- โมดูล: Admin | บทบาท: Admin + ผู้ใช้ทดสอบ
- ขั้นตอน: มอบ capability/scope ให้บัญชี fixture; เข้าบัญชีทดสอบ; ตรวจการกระทำในขอบเขตและนอกขอบเขต.
- คาดหวัง: สิทธิ์เฉพาะที่กำหนดมีผล; ข้อมูลนอก scope ปฏิเสธ; ไม่มี auto-grant.
- หลักฐาน: `UAT-ADM-03-PASS-01.png` effective access และผล denial.
- อ้างอิง: `docs/modules/admin.md`; `docs/open-questions.md` OQ-006.

### ADM-04 — เปิด/ปิดโมดูลและ default disabled
- โมดูล: Admin | บทบาท: Admin มี `core.module.manage`
- ขั้นตอน: บน fixture ดูสถานะโมดูล, ปิดและลองเข้าด้วยผู้ใช้ปกติ, เปิดคืนตามที่อนุมัติ.
- คาดหวัง: สถานะสอดคล้องการตั้งค่า; ผู้ใช้ทั่วไปถูกปฏิเสธเมื่อปิด; บันทึก audit.
- หลักฐาน: `UAT-ADM-04-PASS-01.png` state ก่อน/หลัง.
- อ้างอิง: `docs/modules/permission-out.md`; `docs/modules/duct-rental.md`.

### ADM-05 — ค้น audit
- โมดูล: Admin | บทบาท: ผู้ตรวจที่มี `core.audit.read`
- ขั้นตอน: ค้นเหตุการณ์ UAT ที่สร้างใน ADM-01/03; ตรวจ actor/action/time; ลองค้นหาด้วยผู้ใช้ไม่มีสิทธิ์.
- คาดหวัง: เหตุการณ์ที่มีสิทธิ์อ่านพบได้, ไม่มีข้อมูลลับ/รหัสผ่าน; ผู้ไม่มี capability ถูกปฏิเสธ.
- หลักฐาน: `UAT-ADM-05-PASS-01.png` ผลค้นหา redact.
- อ้างอิง: `docs/modules/admin.md`; `CODEX-MASTER-PLAN-V2.md` §4.

## Work + KPI

### WORK-01 — ดูรายการงานใน scope
- โมดูล: Work | บทบาท: พนักงานเจ้าของงาน
- ขั้นตอน: เปิด My Work; กรองสถานะ/วันครบกำหนด; เปิดรายการที่เป็น fixture.
- คาดหวัง: แสดงเฉพาะรายการตาม scope; ผลลัพธ์/ตัวกรองสอดคล้อง.
- หลักฐาน: `UAT-WORK-01-PASS-01.png` รายการจำลอง.
- อ้างอิง: `docs/modules/work.md`.

### WORK-02 — สร้างงานและตรวจ activity
- โมดูล: Work | บทบาท: ผู้ใช้มีสิทธิ์สร้าง
- ขั้นตอน: สร้างงานชื่อ UAT; บันทึก; เปิด activity หากมีสิทธิ์.
- คาดหวัง: งานถูกบันทึกหนึ่งครั้ง; activity แสดงเหตุการณ์ ไม่ซ้ำการป้อน KPI.
- หลักฐาน: `UAT-WORK-02-PASS-01.png` รายการและ activity.
- อ้างอิง: `docs/modules/work.md`.

### WORK-03 — ปฏิเสธการอ่าน/แก้ไขนอก scope
- โมดูล: Work | บทบาท: ผู้ใช้มี OWN/TEAM scope
- ขั้นตอน: ใช้ fixture ที่อยู่นอก scope; เปิด URL/API; ลองแก้ไข.
- คาดหวัง: ปฏิเสธและไม่เปิดเผยรายละเอียด/ไม่เกิด mutation.
- หลักฐาน: `UAT-WORK-03-PASS-01.txt` status และค่าก่อน/หลัง.
- อ้างอิง: `docs/modules/work.md`; `CODEX-MASTER-PLAN-V2.md` §2.

### WORK-04 — KPI snapshot และข้อมูลที่มาของคะแนน
- โมดูล: KPI | บทบาท: ผู้ดู `kpi.score.read`
- ขั้นตอน: เปิด KPI fixture ที่มี snapshot; ตรวจ source fact, activity ID, rule version, calculation version.
- คาดหวัง: แสดงข้อมูล snapshot และแหล่งที่มา; ไม่ให้กรอก activity ซ้ำ; ยังไม่ตัดสินความถูกต้องของน้ำหนัก.
- หลักฐาน: `UAT-WORK-04-PASS-01.png` snapshot ปกปิดตัวตน.
- อ้างอิง: `docs/modules/work.md`; `docs/open-questions.md` OQ-004.

## Buildings

### BLD-01 — ค้นหา/กรองและเปลี่ยนหน้า
- โมดูล: Buildings | บทบาท: ผู้ใช้มีสิทธิ์อ่านในทีม
- ขั้นตอน: ค้น fixture ด้วยคำค้น/ตัวกรอง; ไปหน้าถัดไป/ก่อนหน้า.
- คาดหวัง: ผลจำกัดอยู่ใน scope; filter คงอยู่ระหว่างหน้า; ไม่เกินหน้าที่ระบบกำหนด.
- หลักฐาน: `UAT-BLD-01-PASS-01.png` ผลค้นหา UAT.
- อ้างอิง: `docs/modules/buildings.md`.

### BLD-02 — รายละเอียดอาคารและเอกสารตามสิทธิ์
- โมดูล: Buildings | บทบาท: ผู้ใช้ `building.read` และผู้ไม่มี document access
- ขั้นตอน: เปิด Building 360 fixture; เปิดแท็บเอกสาร; ทำซ้ำด้วยบัญชีไม่มีสิทธิ์.
- คาดหวัง: รายละเอียด/เอกสารเฉพาะตาม capability และ scope; ไม่มีการรั่ว link เอกสาร.
- หลักฐาน: `UAT-BLD-02-PASS-01.png` ผลเข้าถึง/ปฏิเสธ.
- อ้างอิง: `docs/modules/buildings.md`.

### BLD-03 — แก้ไขข้อมูลและ version conflict
- โมดูล: Buildings | บทบาท: ผู้มี `building.update`
- ขั้นตอน: แก้ field สังเคราะห์; บันทึก; เปิดอีก session fixture แล้วแก้ version เดิมถ้ามี.
- คาดหวัง: บันทึกและ audit; stale version ถูกปฏิเสธ/แจ้ง conflict ไม่เขียนทับเงียบ.
- หลักฐาน: `UAT-BLD-03-PASS-01.txt` ผลบันทึกและ conflict.
- อ้างอิง: `docs/modules/buildings.md`; `docs/operations/e2e-release-subset.md` §2 (known issue).

## Guarantees

### GUA-01 — เปิดเคสและดูรายละเอียด
- โมดูล: Guarantees | บทบาท: เจ้าหน้าที่รับเรื่อง
- ขั้นตอน: เปิดคิว; สร้าง/เปิด fixture เคส UAT; ตรวจสถานะและกิจกรรม.
- คาดหวัง: เคสแสดงในขอบเขต; สถานะ/ประวัติสัมพันธ์กัน.
- หลักฐาน: `UAT-GUA-01-PASS-01.png` เคสสังเคราะห์.
- อ้างอิง: `docs/modules/guarantees.md`; `docs/migration/guarantee-v2-integration.md`.

### GUA-02 — นำเข้า CSV ที่ถูกต้องและผิดรูปแบบ
- โมดูล: Guarantees | บทบาท: ผู้นำเข้าที่ได้รับสิทธิ์
- ขั้นตอน: นำเข้าไฟล์ fixture สังเคราะห์ที่ถูกต้อง; ต่อด้วยไฟล์คอลัมน์ขาด/ค่าผิด; ตรวจ preview/reconciliation.
- คาดหวัง: preview แสดงผลตรวจ; แถวผิดไม่ถูกนำเข้าเงียบ; ไม่มีข้อมูลจริง/PII.
- หลักฐาน: `UAT-GUA-02-PASS-01.txt` summary จำนวนเพิ่ม/ปฏิเสธ.
- อ้างอิง: `docs/modules/guarantees.md`; `docs/operations/handover-status-20261217.md` §3.

### GUA-03 — เงินประกันและคืนเงิน: ไม่เดากฎ
- โมดูล: Guarantees | บทบาท: ผู้ดูแลเคส/ผู้ตรวจการเงิน
- ขั้นตอน: เปิดเคส fixture มีรายการรับ/คืน; ตรวจแยกยอด/สถานะ; ลองขั้นตอนคืนที่กฎยังไม่อนุมัติ.
- คาดหวัง: ไม่คำนวณ/อนุมัติคืนโดยอนุมาน; ส่วนประกอบแยกและการตغييرบันทึกตาม workflow; หยุดหาก policy ยังไม่ระบุ.
- หลักฐาน: `UAT-GUA-03-BLOCKED-01.txt` หรือผลจริง+ภาพปกปิดยอดที่ไม่จำเป็น.
- อ้างอิง: `docs/modules/guarantees.md`; `docs/open-questions.md` OQ-005.

## Car booking

### CAR-01 — สร้างการจองรถ fixture
- โมดูล: Car booking | บทบาท: ผู้จอง
- ขั้นตอน: เลือกรถว่างใน fixture; กรอกช่วงเวลา/เหตุผล UAT; ส่งคำขอ.
- คาดหวัง: คำขอปรากฏพร้อมสถานะ; ไม่มีการจองซ้อนที่ระบบห้าม.
- หลักฐาน: `UAT-CAR-01-PASS-01.png` รายการสังเคราะห์.
- อ้างอิง: `docs/plans/car-booking-local-uat.md`.

### CAR-02 — ผู้ไม่มีสิทธิ์จัดการรถถูกปฏิเสธ
- โมดูล: Car booking | บทบาท: ผู้จองทั่วไป
- ขั้นตอน: พยายามเปิดหน้า admin/access หรือเรียก mutation สำหรับจัดการรถ.
- คาดหวัง: 403/ปฏิเสธ; ไม่มีการเปลี่ยนข้อมูลรถหรือสิทธิ์.
- หลักฐาน: `UAT-CAR-02-PASS-01.txt` status และค่าก่อน/หลัง.
- อ้างอิง: `docs/plans/car-booking-local-uat.md` §11–14.

### CAR-03 — ยกเลิกคำขอและตรวจสถานะรถ
- โมดูล: Car booking | บทบาท: ผู้จอง/ผู้ดูแลยานพาหนะตามสิทธิ์
- ขั้นตอน: ยกเลิกเฉพาะการจอง UAT ตาม workflow; ตรวจรายการรถ/คิว.
- คาดหวัง: สถานะอัปเดตสัมพันธ์กัน; ไม่ลบประวัติ; ผู้ไม่มีสิทธิ์ยกเลิกถูกปฏิเสธ.
- หลักฐาน: `UAT-CAR-03-PASS-01.png` state ก่อน/หลัง.
- อ้างอิง: `docs/plans/car-booking-local-uat.md`.

## Duct rental + Cable

### DUCT-01 — บันทึกร่างเช่าท่อ
- โมดูล: Duct rental | บทบาท: ผู้สร้างคำขอ
- ขั้นตอน: สร้าง draft UAT ด้วยข้อมูลสังเคราะห์; บันทึกและเปิดใหม่.
- คาดหวัง: draft คงอยู่; field ที่จำเป็นสำหรับ submit ถูก validate; ไม่มีข้อมูลจริง.
- หลักฐาน: `UAT-DUCT-01-PASS-01.png` draft.
- อ้างอิง: `docs/modules/duct-rental.md`.

### DUCT-02 — ส่งร่าง Cable PEA/MEA ตรวจเอกสาร
- โมดูล: Cable | บทบาท: ผู้สร้างและผู้ตรวจเอกสาร
- ขั้นตอน: สร้างคำขอ UAT เลือก PEA หรือ MEA; เติมเส้นทาง/ต้นทาง/ปลายทาง/ประเภทสาย; ส่งตรวจเอกสาร.
- คาดหวัง: ข้อมูลจำเป็นก่อนส่งตรวจถูกบังคับ; ไม่ส่งข้อมูลออกหน่วยงาน.
- หลักฐาน: `UAT-DUCT-02-PASS-01.png` flow state.
- อ้างอิง: `docs/operations/cable-trial-uat.md`.

### DUCT-03 — ส่งกลับแก้ไขและยื่นใหม่ตามลำดับ
- โมดูล: Cable | บทบาท: ผู้ตรวจเอกสาร/ผู้ยื่น
- ขั้นตอน: ส่งกลับพร้อมเหตุผล; แก้ fixture; ส่งตรวจใหม่; ใส่เลขรับเรื่องสังเคราะห์ก่อนยื่น.
- คาดหวัง: ต้องตรวจฉบับแก้ไขก่อนยื่นใหม่; ห้ามข้ามลำดับ.
- หลักฐาน: `UAT-DUCT-03-PASS-01.txt` สถานะและเหตุผล (ไม่มีข้อมูลจริง).
- อ้างอิง: `docs/operations/cable-trial-uat.md` §§2–4.

### DUCT-04 — ไม่มี capability และสถานะ terminal
- โมดูล: Duct/Cable | บทบาท: ผู้ไม่มี `install.submit` หรือผู้ใช้รายการปิดแล้ว
- ขั้นตอน: ทดลองปิดงานโดยไม่มีสิทธิ์; ทดลองแก้รายการ terminal.
- คาดหวัง: ถูกปฏิเสธ; งานปิดไม่แก้ไขได้; history คงอยู่.
- หลักฐาน: `UAT-DUCT-04-PASS-01.txt` ผลปฏิเสธ.
- อ้างอิง: `docs/modules/duct-rental.md`; `docs/operations/cable-trial-uat.md` §§5–7.

## Permission Out

### PO-01 — เปิดแผนที่และค้นหาโครงการ/เส้นทาง
- โมดูล: Permission Out | บทบาท: ผู้มี `permission_out.module.view`
- ขั้นตอน: เปิดแผนที่ UAT; เลือกชุดข้อมูล fixture; ค้นหา/เลือกผล.
- คาดหวัง: map และตารางแสดงเฉพาะข้อมูลอนุญาต; tile failure ไม่ทำให้การค้น/ข้อมูลล้ม.
- หลักฐาน: `UAT-PO-01-PASS-01.png` map/test fixture.
- อ้างอิง: `docs/modules/permission-out.md`.

### PO-02 — วิเคราะห์และ export ภายใต้สิทธิ์
- โมดูล: Permission Out | บทบาท: ผู้มี `analysis.run` และผู้ไม่มี `report.export`
- ขั้นตอน: วิเคราะห์ชุด KML/KMZ สังเคราะห์; export ในบัญชีมีสิทธิ์; ทำซ้ำโดยไม่มีสิทธิ์ export.
- คาดหวัง: ผลประเมินเป็น estimate ไม่ใช่การรับรองวิศวกรรม; ผู้ไม่มีสิทธิ์ถูกปฏิเสธ.
- หลักฐาน: `UAT-PO-02-PASS-01.txt` ผล export/denial.
- อ้างอิง: `docs/modules/permission-out.md` §§23–36.

### PO-03 — Default disabled / แยกสิทธิ์ข้ามโมดูล
- โมดูล: Permission Out | บทบาท: ผู้ใช้ Site-only และ admin fixture
- ขั้นตอน: ปิด module ใน fixture; ลองเข้าด้วยผู้ใช้ทั่วไป; ตรวจ site-only grant ไม่ได้สิทธิ์ route module.
- คาดหวัง: ปฏิเสธเมื่อปิด; site permission ไม่ให้สิทธิ์ route โดยปริยาย.
- หลักฐาน: `UAT-PO-03-PASS-01.png` access/denial.
- อ้างอิง: `docs/modules/permission-out.md` §§7–13.

## Site Facility

### SITE-01 — ค้นหาไซต์/ตัวกรอง/รายละเอียด
- โมดูล: Site Facility | บทบาท: ผู้ใช้ `site_facility.site.read`
- ขั้นตอน: ค้น fixture ด้วยคำค้น/ตัวกรอง; เปิดรายละเอียดจากแผนที่และตาราง.
- คาดหวัง: รายการ/รายละเอียดสอดคล้องตัวกรองและ scope; ไม่มี OPEX เกินสิทธิ์.
- หลักฐาน: `UAT-SITE-01-PASS-01.png` fixture.
- อ้างอิง: `docs/modules/site-facility.md`; `docs/modules/permission-out.md` §§37–47.

### SITE-02 — แก้ไขไซต์และข้อมูลเวอร์ชัน
- โมดูล: Site Facility | บทบาท: ผู้มี `site_facility.site.update`
- ขั้นตอน: แก้ alias/field UAT; บันทึก; ทดลองบันทึกด้วย version เก่าหากมี concurrent fixture.
- คาดหวัง: optimistic version ป้องกัน lost update; canonical source key/history ไม่เปลี่ยน; alias ซ้ำถูกปฏิเสธ.
- หลักฐาน: `UAT-SITE-02-PASS-01.txt` ผล save/conflict.
- อ้างอิง: `docs/modules/site-facility.md`; `docs/modules/permission-out.md` §§39–44.

### SITE-03 — Import stage/diff/publish และสิทธิ์
- โมดูล: Site Facility | บทบาท: ผู้ดูแล dataset
- ขั้นตอน: ใช้ workbook สังเคราะห์ตามรูปแบบ; stage; ตรวจ diff; publish เฉพาะหลังอนุมัติ; ผู้ไม่มี dataset permission ลอง publish.
- คาดหวัง: preview แยก added/updated/removed/unchanged; stale review ต้อง restage; ไม่มีสิทธิ์ถูกปฏิเสธ; ห้ามใช้ไฟล์จริง.
- หลักฐาน: `UAT-SITE-03-PASS-01.png` diff/ผล denial.
- อ้างอิง: `docs/modules/site-facility.md`; `docs/modules/permission-out.md` §§39–43.

## หมายเหตุการกรอกผล
สถานการณ์ที่คาดหวังขึ้นกับกฎที่ยังไม่อนุมัติ (เช่น GUA-03, KPI, ราคา/ภาษี) ให้ลง `BLOCKED` หรือบันทึกเฉพาะพฤติกรรม fail-safe; ห้ามระบุ PASS ตามค่าตัวอย่าง. การทดสอบ flow ไม่ส่งข้อมูลไป PEA/MEA หรือระบบภายนอก.
