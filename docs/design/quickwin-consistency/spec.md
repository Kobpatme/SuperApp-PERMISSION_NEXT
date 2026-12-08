# QW‑1 — สเปกความสม่ำเสมอของ SuperApp

**สำหรับ:** พนักงานที่สแกนรายการจำนวนมาก เปิดงานด้วยคีย์บอร์ด และต้องทำงานบนมือถือได้โดยไม่เสียบริบท. **ขอบเขต:** ชั้นแสดงผลของ `/`, `/work/mine`, `/po-tracking`, `/buildings` (แผนที่และ `?view=list`) และป้ายกำกับ/เมนูที่ระบุด้านล่าง. คง Clean Light Corporate, `--color-brand-primary` = `#244fb8`, ธีมมืดและฟอนต์เดิมตาม `docs/DESIGN.md` และ `src/styles/tokens.css`. ไม่แก้สิทธิ์ สถานะ ลิงก์ปลายทาง การคลิกแถว การเลือกหลายแถว การกรอง การเรียง การแบ่งหน้า คำสั่งบนเซิร์ฟเวอร์ หรือเปลี่ยน shell. ค่าด้านล่างเป็น **เป้าหมาย** ไม่ใช่ผลวัดหลังแก้.

## 1. ตารางและปุ่ม

| ส่วน | ค่าเป้าหมายจาก `tokens.css` | วิธีรับงานที่ zoom 100% |
|---|---|---|
| `thead th` | `--text-body` **13px**, weight 700, line-height 1.6, ข้อความ `--color-text-muted` บนพื้นทึบ `--color-surface-subtle` | ทุก `th` ที่แสดงได้ 13px; ปุ่ม sort ภายในได้ 13px เช่นกัน. คง `scope`, caption และ `aria-sort` ที่เกี่ยวข้อง |
| `tbody td` | `--text-body-strong` **14px**, line-height 1.6, `--color-text` บน `--color-surface` | ทุก data cell ได้ 14px; ค่าตัวเลขคง alignment และรูปแบบเดิม. ชื่อรายการในแถว 14px แม้ใช้ปุ่มเปิดรายละเอียด |
| Metadata / ชิปสถานะ / ป้ายหัวช่องของ Work แบบการ์ด | `--text-caption` **12px**, line-height 1.6; สีข้อความรอง `--color-text-muted` หรือ semantic tone เดิม | ป้ายหัวช่องบนมือถือใช้ 12px; badge คงข้อความ+สัญลักษณ์+สี. ไม่ใช้ 12px กับ action |
| ปุ่มหลักของหน้า / ยืนยัน / บันทึก / ปุ่มทำลายใน dialog | `--text-body-strong` **14px** | ขนาดเดิมทั้ง default, hover, focus, pending, disabled |
| ปุ่มรอง / ตัวกรอง / ล้างค่า / sort / pagination / toggle / เมนูคำสั่งแถวและรายการในเมนู | `--text-body` **13px** | ตรวจ native `button`, `[role=button]`, ลิงก์ที่แสดงเป็นปุ่ม และ text slot ด้านใน; ห้าม 12/12.5px หรือค่าอื่นสำหรับ **ข้อความของปุ่ม**. ปุ่มชื่อ record เป็นข้อกำหนด 14px ด้านบน |
| ข้อความใช้งานเล็กสุด รวม `/buildings` | `--text-caption` **12px** ขั้นต่ำ; ข้อความปุ่มตามกฎ 13/14px | ตรวจข้อความจริง, placeholder, `::before/::after` ที่มีความหมาย, dropdown เปิด/ปิด, แผนที่จริงเมื่อ SDK พร้อม. ไอคอนขนาดเล็กไม่ใช่ข้อความปุ่ม |

**ข้อยกเว้น decorative เท่านั้น:** ลูกศร `span.ldmap-arrow` (8px ใน capture desktop) ยอมให้เล็กได้ต่อเมื่อซ่อนจาก AT และปุ่มแม่สื่อ expanded/collapsed เอง; รวมถึงไอคอน/สัญลักษณ์ซ้ำที่ `aria-hidden` และไม่ได้สื่อข้อมูลเดี่ยว ๆ. **มาตราส่วนแผนที่, ตัวเลือกชั้นแผนที่, attribution/ลิขสิทธิ์, ป้ายหมุดและตัวเลขสรุปไม่ใช่ decoration.** ให้ปรับป้าย `.ldmap-group`, `.ldmap-option` และ `.maplibregl-ctrl-scale` ในกรอบ `/buildings` เป็น 12px ขึ้นไป; ข้อความบนตัวสั่งงานของ SDK เป็น 13px. ใช้ CSS เฉพาะส่วน DOM ที่แอปควบคุมได้; ห้ามลบ attribution หรือดัดแปลง tile/canvas ของผู้ให้บริการ. ทดสอบการเปลี่ยนชั้น ซูม มาตราส่วน และข้อความที่ยังเล็กใน canvas/SDK แยกเป็นข้อยกเว้นที่ต้องอนุมัติ ไม่ถือว่าผ่านโดยอัตโนมัติ.

## 2. ความสูงแถวและ sticky header

ช่วงนี้วัด **border box ของแถวข้อมูลจริง** ไม่รวม header, skeleton, แถว empty/error และรายละเอียดที่เปิดเพิ่ม; ไม่ใช้ `max-height` มาตัดเนื้อหาแถวจริง. กรณีข้อความยาวผิดปกติ ตัวอักษรใหญ่ขึ้น หรือ UI แจ้งผลจนเกินช่วง ให้ขยายได้และระบุแถว/เหตุผลในหลักฐาน; ห้ามตัดคำสั่งหรือใช้ฟอนต์เล็กลงเพื่อให้เข้าเกณฑ์.

| รูปแบบ | ช่วงเป้าหมาย | ค่าเริ่มต้น/กฎจัดแถว |
|---|---|---|
| List ปกติแบบตาราง — desktop | **56–80px** | min `--size-control-touch + --space-3`; ขอบบนช่วง `2 × --space-10`; ใช้ padding block `--space-2`, inline `--space-3`; ลดความสูงบังคับของเซลล์เดิมก่อน ไม่เปลี่ยนคอลัมน์ |
| List ปกติแบบตาราง — viewport 375px | **56–116px** | กฎเดียวกัน; ขอบบนช่วง `2 × --size-control-touch + --space-7` รองรับหัวข้อ/metadata ที่ wrap. เลื่อนแนวนอนเฉพาะในกรอบตาราง |
| งานของฉัน — ตาราง desktop (เหนือ breakpoint เดิม 650px) | **64–96px** | min `2 × --space-8`, ขอบบนช่วง `3 × --space-8`; padding block `--space-2`, inline `--space-3`. ชื่อ / รหัส+วันอัปเดต / บันทึกย่อ แยกหนึ่งบรรทัดต่อกลุ่มในชุดข้อมูลปกติ; ป้ายยาวเปิดรายละเอียดเต็มผ่านลิงก์เดิม ไม่พึ่ง `title`/hover อย่างเดียว. ปุ่มแถวไม่ wrap เป็นแถบหลายปุ่ม |
| งานของฉัน — การ์ดที่ breakpoint เดิม `max-width:650px` | **224–320px** | min `7 × --space-8`, ขอบบนช่วง `10 × --space-8`; ใช้สองคอลัมน์เดิม: แถวเลือก+ชื่องาน, ผู้รับผิดชอบ/KPI, กำหนด/สถานะ, คำสั่งท้ายแถว. padding block `--space-2`; gap block `--space-2`; ใช้ 12px สำหรับป้ายช่อง; แถวข้อความยาวขยายได้โดยไม่ clip. ไม่แปลงกลับเป็นตารางกว้างบนมือถือ |

**Sticky เป็น default ของ list ที่แสดงเป็นตาราง**: ใช้ `thead th { position: sticky; inset-block-start: 0; z-index: 1; }` ใน stacking context `isolation:isolate` ของ scrollport เดียวกัน; `1` คือชั้นท้องถิ่นไม่ใช่ token ธีม. `<thead>` อาจยัง computed เป็น `static` ได้ถ้า `th` ทุกตัว sticky จริง — ห้ามให้ dashboard/PO ผ่านเพียงเพราะมีค่า CSS. Header พื้นทึบและสูงอย่างน้อย `--size-control-touch` (44px); ใช้ `border-collapse:separate; border-spacing:0` ถ้าเส้นขอบหลุดตอน sticky, คงเส้นบน/ล่างด้วย `--border-width` + `--color-border`. ใช้กรอบตารางที่มีอยู่เป็น scroll owner ทั้งสองแกน (`overflow:auto; max-inline-size:100%`), ความสูง `max-block-size:min(60dvh, calc(12 * var(--size-control-touch)))` เฉพาะ list ในรอบนี้; ห้ามเพิ่ม scroll owner ซ้อนข้างใน. ตั้ง `scroll-padding-block-start:calc(var(--size-control-touch) + var(--space-2))`; ถ้าหัวหลายบรรทัดใช้ความสูงจริง + `--space-2`. กรอบประกาศชื่อด้วย `role=region`, `aria-label` เฉพาะตาราง และ `tabIndex=0` เมื่อมี scroll. สำหรับ work แบบการ์ด ไม่มีหัวตารางให้ stick: ต้องเห็นป้ายกำกับจริงหรือชื่อที่ AT อ่านได้ต่อข้อมูลแต่ละช่อง; CSS generated text อย่างเดียวไม่ใช่ accessible equivalent. แผนที่อาคารไม่ใช่ตาราง; หากมุมมอง list เป็น cards ไม่เพิ่ม sticky ให้การ์ด.

**รับงาน:** ที่ 1440×900/375×812 วัด `th` และ `tr` ตาม [probe](evidence/probe.js). ตารางที่ยาวพอ: scrollport ต้องเลื่อนลงได้จริง, วัดตำแหน่ง top ของ header เทียบกับขอบด้านในของ scrollport ก่อนและหลังเลื่อน (`scrollTop` เพิ่ม ≥ 100px หากมีช่วงพอ, header คงที่ภายใน 1 CSS px หลัง settle); เลื่อนแนวนอนแล้วหัวตรงเซลล์ไม่เกิน 1 CSS px. Work มี 4 แถวใน baseline; ใช้ชุดข้อมูลทดสอบที่มีแถวมากพอโดยไม่แก้ข้อมูลจริง หรือให้ QA ย่อ scrollport ชั่วคราวเพื่อพิสูจน์กลไกและระบุว่าเป็น forced-overflow. ทดสอบ Tab ไปแถวแรกและท้าย ๆ: focus ไม่ถูก header/top shell บัง; `scrollWidth` ของเอกสารไม่เกิน `clientWidth + 1px`, ตารางยังเลื่อนในกรอบได้. สำหรับ card ไม่มีการบังคับ `scrollTop` ของกรอบตาราง.

## 3. เมนูคำสั่งต่อแถว `/work/mine`

- ในคอลัมน์ `คำสั่ง` แสดงปุ่มไอคอน `…` **หนึ่งปุ่มต่อแถวที่มีสิทธิ์อย่างน้อยหนึ่งคำสั่ง** และไม่มีปุ่มในแถวที่ไม่มีสิทธิ์ (`—` แสดงและชื่อให้ AT ว่า `ไม่มีคำสั่งสำหรับงานนี้`). trigger และทุก menu item มี hit area อย่างน้อย **44×44 CSS px** จาก `--size-control-touch`; ข้อความในรายการ 13px ตาม §1. ข้อความ tooltip `คำสั่งงาน` ไม่แทน accessible name. ชื่อปุ่ม `aria-label="คำสั่งงาน: {ชื่องาน}, รหัส {รหัสงาน}"`; ถ้ารหัสไม่มีหรือชื่อ/รหัสซ้ำ ให้ต่อท้าย `แถว {ลำดับที่ผู้ใช้เห็นในผลลัพธ์นี้}` เพื่อแยกชื่อ; ไม่ประกาศ internal UUID. ป้าย icon และ title ใช้ข้อความภาษาไทย.
- ปุ่มจริง `type=button`, `aria-haspopup=menu`, `aria-expanded`; `aria-controls` ชี้ไปที่เมนูของแถวที่ mount อยู่. ใช้ anchor/portal ออกจาก scrollport เพื่อไม่ให้ crop; เปิดใต้ปุ่มชิดขอบท้าย, flip ขึ้นเมื่อพื้นที่ไม่พอ, shift ให้อยู่ใน viewport, รายการยาวเลื่อนภายในได้. ใช้ `--z-popover`, `--color-surface`, `--color-text`, `--radius-md`, `--shadow-sm`. เปิดได้หนึ่งเมนูในเวลาเดียวกัน; ไม่ใช้ hover เป็นวิธีเปิด.
- ลำดับเดิมจาก `TaskActionControls`: **กลุ่มเปลี่ยนสถานะเดิม** (`รับงาน` / `พักงาน` / `ดำเนินการต่อ` / `เสร็จสิ้น` / `ยกเลิกงาน` ตาม state และสิทธิ์เดิม) → `แก้ไขงาน` → คั่นเส้นก่อน `ลบงาน` ถ้ามีรายการก่อนหน้า. ห้ามเพิ่มคำสั่งที่ไม่มีสิทธิ์ / ไม่แสดงเป็น disabled แทนสิทธิ์. เลือกแล้วเปิด dialog เดิม ไม่ submit ทันที; คง confirmation, validation, busy state, payload, success/error live region, และการคืนค่าที่กรอกเมื่อ error. ไม่วาง bulk action หรือ link ชื่องานในเมนู.
- **คีย์บอร์ด:** Enter/Space/↓ เปิดเข้ารายการแรก; ↑ เปิดเข้ารายการท้าย; ↑/↓ วน, Home/End ไปต้น/ท้าย, Enter/Space เลือก; Esc ปิดคืน focus ที่ trigger; Tab/Shift+Tab ปิดและไป control ถัดไป/ก่อนหน้าในลำดับของ trigger (ไม่ trap). คลิกนอกปิดโดยไม่แย่ง focus จากปลายทาง. เมื่อเลือก ให้ย้าย focus เข้า dialog; ตอนปิดคืนไป trigger เดิม ไม่ใช่ menu item ที่ unmount. ถ้าแถวถูกลบ/ไม่อยู่ในตัวกรองแล้ว ให้คืนไป trigger แถวถัดไป → แถวก่อนหน้า → หัวเรื่องรายการ (`tabIndex=-1`) ตามลำดับ. เปิดเมนู/คลิก item ต้องไม่ทำให้แถวเปิดรายละเอียดหรือสลับ checkbox โดยบังเอิญ.
- **หลักฐานรับงาน:** นับ `.work-action-row` เดิมเทียบ trigger ใหม่รายแถว; วัด bounding box trigger/รายการเมื่อเปิด; ตรวจ role/name/expanded ใน AX tree; ทดสอบขอบขวา/แถวสุดท้ายที่ 375px; เทียบชุดคำสั่ง admin/ผู้ใช้แก้ไขได้/อ่านอย่างเดียวและสถานะ queued/in-progress/blocked/completed. ไม่กด mutation กับข้อมูลจริงเพื่อทำหลักฐาน.

## 4. Copy ไทยและ sidebar

| จุด | ค่าเดิม → ใช้คำนี้ | สิ่งที่ต้องคงเดิม |
|---|---|---|
| เมนูไป `/po-tracking/stock` | `Stock` → **สต็อกวัสดุ** | ตรง H1/metadata ที่ใช้ไทยอยู่แล้ว |
| กลุ่ม/รายการลูก/หัวหน้าและชื่อเอกสารของ PO | `ติดตาม PO` → **ติดตามใบสั่งซื้อ**; rail สั้น **ใบสั่งซื้อ**; คำอธิบายหน้า **ติดตามใบสั่งซื้อ การรับของ ยอดคงค้าง และกำหนดรับของจากข้อมูลใบสั่งซื้อค้างส่ง** | href / query เดิม; breadcrumb ในหน้ารายละเอียด/สร้าง/สต็อกใช้ชื่อกลุ่มเดียวกัน. ใน list: `PO` / `ETA` / `เลย ETA` → **เลขที่ใบสั่งซื้อ** / **กำหนดรับของ** / **เลยกำหนดรับของ**; คง `PO Pending` เมื่อเป็นชื่อไฟล์ต้นทาง และคงรหัส/ค่าข้อมูลจริง |
| `/site-facility` หัวหน้า/metadata และชื่อเต็มของกลุ่ม | `ข้อมูลสถานที่และงานออกแบบ (Site Facility & Design)` → **ข้อมูลสถานที่และงานออกแบบ**; ป้ายสั้น **ข้อมูลสถานที่** | `แผนที่ไซต์`, `รายงานไซต์`, `ชุดข้อมูลไซต์` ไม่เปลี่ยนปลายทาง; ไม่แทนที่ชื่อเทคนิคในข้อมูล |
| `/work/mine` ตาราง/การ์ดและช่องค้นหา | `งาน / Job` → **งาน**; `ค้นหา Job / ชื่องาน` และ `ค้นหางานหรือรหัส Job...` → **ค้นหาชื่องานหรือรหัสงาน** ทั้ง label/placeholder | คงค่ารหัสและเงื่อนไขค้นหา; `KPI` คงไว้เป็นศัพท์โดเมน ไม่เปลี่ยนชื่อค่าจาก record |
| `/buildings` ช่องค้นหา | `ค้นหาอาคาร... ภาษาไทย หรือ English` → **ค้นหาอาคารด้วยชื่อภาษาไทยหรืออังกฤษ** | คงการค้นหาสองภาษา |
| กรณีอื่นที่ยืนยันใน nav | **งานและ KPI**, **วิเคราะห์เส้นทาง PEA / UFM** คงตัวย่อที่เป็นศัพท์งาน/ชื่อเฉพาะ; ห้ามเติมชื่ออังกฤษเดี่ยวหรือคำแปลอังกฤษในวงเล็บซ้ำกับไทย | อย่าแปล record, ชื่อบุคคล/สินค้า, รหัส, หรือชื่อใน dataset |

**กฎหัวกลุ่ม:** เมื่อ `href` ของหัวกับลูกซ้ำกัน ให้หัวเป็น disclosure `<button>` เดียวรวมข้อความและ chevron, ไม่ใช่ `<a>` และไม่มี chevron ที่โฟกัสแยก; `aria-expanded`/`aria-controls` สื่อสถานะ, ไม่ใช้ `aria-current` กับหัว. เทียบ pathname + query semantic เดียวกัน (ไม่นับ hash และ `preview=1` ที่เป็น context switch; query ที่เปลี่ยน view เช่น `?view=installation-team` ยังเป็นคนละปลายทาง). ใน DOM ที่มองเห็นได้ ให้ลูกเป็น link เดียวของปลายทางนั้น และลูกปัจจุบันเป็น link เดียวที่มี `aria-current=page`. หัวกลุ่มติด highlight เมื่อมีลูก active แต่ความหมายไม่พึ่งสี. ใน rail ย่อ กด icon แล้วเปิดกลุ่มย่อยข้าง rail เดิมด้วย label เต็มและพา focus ไปลูกปัจจุบัน/ลูกแรก; Esc คืน focus, คลิกลูกให้ระบบ navigate เดิม. Mobile drawer คลิกหัวเพื่อเปิด/ยุบเท่านั้น และปิด drawer เมื่อกดลูกเหมือนเดิม. ถ้ากรองสิทธิ์แล้วไม่มีลูกที่ใช้ได้ ให้คงลิงก์เดิมเฉพาะกรณีมี destination ที่ได้รับสิทธิ์อยู่แล้ว. ไม่เปลี่ยนชุดลิงก์ที่แต่ละบัญชีเห็น.

| หัวกลุ่มที่พบซ้ำ | ลิงก์ลูกที่ต้องคงไว้ |
|---|---|
| ข้อมูลอาคาร | ข้อมูลอาคาร → `/buildings` |
| ระบบจองรถ | ระบบจองรถ → `/car-booking` |
| ติดตามใบสั่งซื้อ | ติดตามใบสั่งซื้อ → `/po-tracking` |
| เช่าท่อและพาดสาย | เช่าท่อร้อยสาย → `/duct-rental` |
| เงินประกัน | ภาพรวมเงินประกัน → `/guarantees` |
| วิเคราะห์เส้นทาง PEA / UFM | วิเคราะห์เส้นทาง → `/permission-out` |
| ข้อมูลสถานที่และงานออกแบบ | แผนที่ไซต์ → `/site-facility` |
| งานและ KPI | ภาพรวมองค์กร → `/work` |

**รับงาน:** ตรวจชื่อที่มองเห็นและ AX name ของหัว/ลูกทั้ง expanded, rail และ drawer. เปิดกลุ่มแต่ละกลุ่มด้วย Enter/Space; ตรวจ `href` และ query เดิม, จำนวนลิงก์ซ้ำในกลุ่ม = 0, ไม่มีหัวที่รับ focus สองครั้ง และ current route ไม่เปลี่ยนจนกว่าจะเลือกลูก.

## 5. การเข้าถึง / คอนทราสต์

| คู่ semantic token | Light | Dark | ใช้งาน |
|---|---:|---:|---|
| `--color-text` / `--color-surface` | 17.85:1 | 13.98:1 | เนื้อหาและเมนู |
| `--color-text-muted` / `--color-surface-subtle` | 6.92:1 | 6.97:1 | หัวตาราง/ข้อความรอง |
| `--color-on-brand` / `--color-brand` | 7.28:1 | 7.02:1 | ปุ่มหลัก |
| `--color-on-brand` / `--color-brand-hover` | 5.17:1 | 7.02:1 | ปุ่มหลัก hover |
| `--color-focus-ring` / `--color-surface` | 7.28:1 | 8.11:1 | focus |
| `--color-focus-ring` / `--color-surface-subtle` | 6.64:1 | 5.74:1 | focus บนหัวตาราง/พื้นรอง |
| `--color-danger` / `--color-danger-soft` | 5.92:1 | 8.51:1 | รายการทำลายเมื่อ hover; ยังต้องมีข้อความ `ลบงาน` |
| `--color-text` / `--color-brand-soft` | 14.63:1 | 11.13:1 | แถวที่เลือก; checkbox ยังคงสถานะเดิม |
| `--color-border` / `--color-surface` | 1.49:1 | 1.41:1 | ใช้เส้นคั่นไม่สำคัญเท่านั้น; ไม่ใช้เป็นตัวชี้ขอบ control/focus เพียงอย่างเดียว |
| `--color-border-strong` / `--color-surface` | 4.83:1 | 5.71:1 | ขอบ control ที่จำเป็นต่อการแยกแยะ |

ตัวเลขคำนวณจากสีทึบใน token ตาม sRGB/WCAG ไม่ใช่ผล axe หรือ computed color หลัง implement. ตัวอักษรทุกขนาดในสเปกต้อง ≥4.5:1 เมื่อใช้งานได้; ไอคอน/ขอบ/focus ที่จำเป็น ≥3:1 เทียบพื้นด้านข้างจริง. ใช้ `--focus-ring-width` (3px) และ `--focus-ring-offset` (2px); ไม่ใช้สีอย่างเดียว. ตรวจทั้ง light/dark, default/hover/active/selected/focus/disabled/loading/error; ไม่ใช้ opacity ลด contrast ของข้อความสถานะที่ยังต้องอ่าน. ตรวจไทยยาว/ตัวย่อ/เลขยาว, วรรณยุกต์, 200% text zoom, 320/375px reflow, keyboard, SR และ sticky ที่ไม่บัง focus. ค่า 12px เป็นมาตรฐานโครงการ ไม่ใช่เกณฑ์ขั้นต่ำที่ WCAG กำหนดเอง.

## 6. หลักฐาน / คำถามรอเจ้าของ

- [ผลวัดและวิธีทำซ้ำ](evidence/measurements.json) แยก Joy baseline ออกจาก CDP รอบนี้. ภาพเป็นหน้าจริงที่ปิดข้อมูลระบุตัวบุคคล/รายละเอียดแถวและแผนที่เฉพาะเพื่อเผยแพร่; ค่าวัดเก็บก่อนปิด. ระบุสิ่งที่วัดไม่ได้หรือไม่ได้เปิด state; ไม่ใช้ screenshot เป็นหลักฐานว่า sticky ทำงานจริงหรือว่าผ่าน accessibility.
- **Joy / เจ้าของบอร์ด — scope:** อนุมัติ scope เพิ่มเฉพาะไฟล์เจ้าของ JSX/CSS ด้านล่างหรือแยก follow-up ให้ทีมเจ้าของ? ระหว่างรอให้ทำ CSS และ copy ที่อยู่ใน scope ก่อน; ห้าม CSS แกล้งทำเป็นปุ่ม disclosure/menu, hide โดยไม่รักษา keyboard/AT หรือซ้ำ business handlers ใน route เพื่อเลี่ยง scope.
- **เจ้าของ Buildings — แผนที่:** หาก SDK/tile ไม่รับการปรับขนาดป้ายจาก CSS หรือเงื่อนไขผู้ให้บริการจำกัด attribution ให้เลือกวิธีรองรับการเข้าถึงหรือยอมรับข้อยกเว้นเป็นรายป้าย; ไม่ถือว่า decorative. DOM ที่แอปเปลี่ยนได้ต้องแก้ตามสเปกก่อน ไม่ต้องรอคำตอบ.
- **เจ้าของ Work / QA — fixture:** ขอ fixture แบบอ่านอย่างเดียวที่มีงานทุกสถานะและผู้ใช้ต่างสิทธิ์เพื่อวัด sticky และ menu coverage. รอบนี้ยืนยันเฉพาะบัญชี baseline; ไม่มีการส่งคำสั่งเปลี่ยนสถานะ.
- **เจ้าของ repo / Joy — defect นอก scope:** `npm run verify` หยุดที่ TS2344 ในไฟล์ untracked เดิม `src/__security_evidence__/f06-audit-evidence.test.ts:56` (exit 2). ไม่มีสิทธิ์แก้/ซ่อน/ย้ายไฟล์นั้น; ต้องให้เจ้าของแก้แล้วรัน gate ที่ root ใหม่ หรืออนุมัติข้อยกเว้นอย่างชัดเจน. `git status --short` ย่อ untracked folder; ใช้ `--untracked-files=all` เพื่อเทียบระดับไฟล์. [บันทึกการตรวจ](evidence/verification.md)

**Dependency นอกขอบเขต QW‑2 (ต้องอนุมัติก่อนแก้):** Task menu/ป้ายงานอยู่ที่ `src/features/work/components/task-actions.tsx`, `task-table.tsx`, `work-filters.tsx` และ CSS module `src/features/work/screens/work-list.module.css`; H1 Site Facility อยู่ที่ `src/modules/site-facility/workspace.tsx`/`src/lib/copy.ts`; nav อยู่ที่ `src/components/module-nav.tsx` และ `src/lib/module-registry.ts` (child labels บางกลุ่มอ้าง manifest; แปลงเฉพาะ display label ใน nav owner ไม่เปลี่ยนสิทธิ์/manifest); ข้อความรายการ PO อยู่ใน `src/features/po-tracking/po-tracking-list.tsx`. ห้ามเพิ่ม global override หรือ render DOM ซ้ำเพื่อหลบ owner. ส่งมอบ CSS/route copy ใน scope ได้ก่อน แต่ไม่รายงาน menu, nav, ป้าย PO list/Work search หรือ H1 ว่าเสร็จจนผ่านข้อจำกัดนี้.

## Files in scope

**งาน DEV (QW‑2) ที่ทำได้โดยยังอยู่ในขอบเขตที่ให้:**

| ไฟล์ | งานนำเสนอเท่านั้น |
|---|---|
| `src/styles/ui.css` | แก้ existing table/queue/button rules ที่กระทบ `/.workspace-queue-table` และ list ที่ enrol; ใช้ `.ui-table-scroll` เฉพาะ screen ที่สโคปไว้ ไม่เปลี่ยนตาราง detail/print หรือ queue geometry ทั้งระบบ |
| `src/styles/work.css` | เจ้าของ Work shared selectors; เพิ่ม rules แบบจำกัด `[data-work-appearance]` สาขา `/work/mine` เมื่อติด marker ที่ route; คุม type, scroll, row density ทั้งสอง layout. ใช้ `table`/semantic classes ภายใต้ route marker ไม่อ้าง hash ใน CSS |
| `src/app/(platform)/work/mine/page.tsx` | เพิ่ม wrapper `.qw-work-mine` เฉพาะหน้านี้เพื่อ scope styles. ไม่ย้าย loader/capability checks และไม่เขียน command ใหม่ |
| `src/app/(platform)/po-tracking/page.tsx`, `src/app/(platform)/po-tracking/[id]/page.tsx`, `src/app/(platform)/po-tracking/new/page.tsx`, `src/app/(platform)/po-tracking/stock/page.tsx` | เปลี่ยน metadata, H1 และ breadcrumb ตาม §4 เฉพาะส่วนที่ไฟล์เป็นเจ้าของ; ใช้ `[data-ui-screen="po-tracking"]` เดิมสำหรับ CSS |
| `src/app/(platform)/buildings/permission-buildings.css` | Scoped map controls/caption/overflow และ list styles เมื่อมีตาราง; จำกัดภายใต้ `[data-ui-screen="buildings"]`. fallback ที่ไม่บิด theme/ฟอนต์หรือแก้ SDK |
| `src/app/(platform)/buildings/buildings-workspace.tsx` | เปลี่ยน placeholder ช่องค้นหาเท่านั้น; คง aria-label และกลไกค้นหาเดิม |
| `src/app/(platform)/site-facility/[[...view]]/page.tsx` | metadata ของ route ใช้ชื่อไทยเต็ม; การเปลี่ยน H1 ต้องแก้ที่ workspace owner ไม่ใช่เพิ่ม H1 ที่สอง |

`src/styles/tokens.css` **อ่านอย่างเดียว**: ไม่เพิ่ม/แก้ token สำหรับ quick win นี้.
