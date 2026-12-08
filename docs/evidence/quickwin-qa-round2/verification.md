# QA-RV รอบปิด — ผลวัดจริงบนเบราว์เซอร์จริง (production mode, http://127.0.0.1:3000, standalone build ล่าสุดของ Joy)
## สภาพแวดล้อมการวัด
- เซิร์ฟเวอร์: instance ของ Joy ที่ http://127.0.0.1:3000 (standalone build, build EXIT=0 ตาม parent card t_8e462215) — **ไม่ได้สร้าง instance ใหม่และไม่ได้ run `npm run build` ระหว่างวัด** ตามคำแนะนำของ Joy
- เซสชัน: cookie `pn_session` ของ Joy (mint 08 ธ.ค. 2568 ~10:55, origin http://127.0.0.1:3000) ตั้งผ่าน CDP `Network.setCookie` ก่อนเข้าแต่ละหน้า; **ห้ามล็อกอินผ่านฟอร์ม** (จะ supersede เซสชัน)
- วิธี: เข้าหน้าแล้ว **poll ทุก 5 วิ** ถึง body text > 400 ตัวอักษรและมี `<h1>` (เพดาน 240 วิ ต่อหน้า ตามคำแก้เกณฑ์ของ Joy) ถึงจึง assert ข้อ 1–9; ถึง 240 วิแล้วยังไม่ขึ้น = FAIL จริง
- ขอบเขต: ตรวจอย่างเดียว **ห้ามแก้โค้ด/สเปก/commit**; `git diff --name-only` ของผู้ตรวจ = ว่างเปล่า (ต้นไม้มีไฟล์ fix ของ parent card ค้างอยู่ 20 ไฟล์แล้วก่อนเริ่มงานนี้ ไม่เกี่ยวกับผู้ตรวจ)
- หลักฐานภาพ: โฟลเดอร์นี้ (`docs/evidence/quickwin-qa-round2/`) มีภาพหน้าจอ 1440x900 ทั้ง 4 หน้า และ 375x812 ของ /work/mine

## สรุปผลตามเช็กลิสต์ 9 ข้อ

| # | ตรวจอะไร | ผล | หลักฐานตัวเลขจริง |
|---|-----------|-----|---------------------|
| 1 | 4 หน้า (/, /work/mine, /po-tracking, /buildings) render เนื้อหาจริง: body text > 400 (เกณฑ์เดิม > 500), ไม่มี `#S:1` ค้าง, ไม่มี skeleton ค้าง | **FAIL** (ทั้ง 4 หน้า) | ดูตารางด้านล่าง |
| 2 | Type scale: `thead th` 13px (weight 700), `td` 14px, `thead` sticky | PASS-be Indicative (วัดบน shell ที่ยังค้าง) | `thead th` = 13px, fw 700, `position:sticky`, `top:0px` ทุกตัวที่วัดได้; `tbody td` = 14px ทุกตัวที่วัดได้ (ยืนยันพฤติกรรม sticky ตอนสクロลไม่ได้เพราะหน้าค้าง) |
| 3 | ปุ่มคำสั่งงาน /work/mine: 1 ปุ่ม/แถว, hit area >= 44x44px, aria-label `คำสั่งงาน: {ชื่องาน}, รหัส {รหัสงาน}` | ไม่สามารถรับรอง (หน้าไม่โหลดเต็ม) | แถวข้อมูลค้างที่ skeleton → ปุ่มแถวพร้อม aria-label ไม่ปรากฏในข้อมูลจริง; ปุ่มเปลือกที่วัดได้มีความสูง 44px กว้าง 55–75px ฟอนต์ 13px (อ้างอิงเท่านั้น) |
| 4 | ฟอนต์ปุ่มทุกหน้า: ไม่มี 12px/12.5px; `.account-trigger` 13px; `.saved-views-popover .primary` 13px | PASS-be / N/A | ไม่พบปุ่มใดที่ 12px หรือ 12.5px; `.account-trigger` = 13px (ความกว้าง 149px สูง 44px); `.saved-views-popover .primary` ยังไม่ mount บน shell → วัดบนหน้าจริงไม่ได้ |
| 5 | ข้อความ < 12px: ไม่มี (ยกเว้น decorative ตามสเปก); รวม `<p>` "แสดงข้อมูลตามสิทธิ์ของบัญชีคุณ" บน /buildings ต้อง >= 12px | **PASS-be บน /buildings (12px) / พบจุดน่าจะผิดบน /work/mine (11px)** | /buildings ข้อความดังกล่าว = 12px ผ่านเกณฑ์ขั้นต่ำ; แต่บน shell ของ /work/mine พบ `<p>` ข้อความเดียวกัน computed เป็น **11px** (ไม่ใช่ decorative) → เข้าเค้า defect 5, ต้องยืนยันซ้ำบนหน้าที่ render เต็ม |
| 6 | หัวกลุ่มเมนู sidebar: disclosure (button + chevron + aria-expanded/aria-controls) ไม่ใช่ `<a>` ที่ href ซ้ำลูก | PASS-be (indicative) | หัวกลุ่มทั้งหมดเป็น `<button class="sidebar-link sidebar-section-heading">` มี `aria-expanded` (`false`/`true`) ไม่มี href; ลูกเป็น `<a class="sidebar-child-link">` ที่มี href จริง (`/buildings`, `/guarantees`, `/car-booking`, `/duct-rental`, `/po-tracking`, `/permission-out`) ตามสเปก |
| 7 | 375x812: ไม่มี overflow ใหม่, focus ring มองเห็น | PASS | mobile: `scrollWidth = 375 = clientWidth` (ไม่มี overflow แนวนอน); กด Tab สองครั้ง focus ไปที่ปุ่ม "เปิดเมนูนำทาง" มี outline `rgb(36, 79, 184) solid 3px` (สีแบรนด์ #244fb8, 3px ตาม `--focus-ring-width`) มองเห็นชัด |
| 8 | Behavior: กรอง/เปิด dialog-drawer/คลิกแถวทำงานครบ | ไม่สามารถทดสอบ (หน้าไม่โหลดเต็ม) | ไม่มีข้อมูลจริงให้โต้ตอบ |
| 9 | `npm run verify` (timeout >= 900 วิ) + `npm run build` รันเอง exit 0 | `npm run build` = **PASS (exit 0)**; `npm run verify` = **รันค้างอยู่ / รอผล** | Build ผ่านทุกรูทรวมทั้ง /, /work/mine, /po-tracking, /buildings; verify รันอยู่ (lint → typecheck → vitest → check:css/imports → closure test) โปรดดูท้ายเอกสาร |

## รายละเอียดข้อ 1 — พร้อมอ่านหน้า (poll-until-ready, เพดาน 240 วิ)

| หน้า | `<h1>` | `#S:1` ค้างหรือไม่ | skeleton/loading ค้างหรือไม่ | body text สูงสุดที่วัดได้ | รอรวมโดยประมาณ | ผล |
|---|---|---|---|---|---|---|
| `/` (ภาพรวม) | วันนี้ต้องจัดการอะไรบ้าง | ไม่มี | ค้าง 9 จุด | 230 ตัวอักษร | ~480 วิ | **FAIL** |
| `/work/mine` (งานของฉัน) | งานของฉัน | ไม่มี | ค้าง 19 จุด | 343 ตัวอักษร | ~180 วิขึ้นไป | **FAIL** |
| `/po-tracking` (ติดตามใบสั่งซื้อ) | ติดตามใบสั่งซื้อ | ไม่มี | ค้าง 9 จุด | 258 ตัวอักษร | ~60 วิขึ้นไป | **FAIL** |
| `/buildings` (ข้อมูลอาคาร) | ข้อมูลอาคาร | ไม่มี | ค้าง 19 จุด | 253 ตัวอักษร | ~60 วิขึ้นไป | **FAIL** |

หมายเหตุ: เปลือกหน้ารender ถูกต้องทุกหน้า (title, h1, sidebar, ไม่มี div `#S:1`) และเซสชันใช้งานได้ (ข้อความ "คุณเห็นข้อมูลของ: ทุกทีม" ปรากฏ) แต่ **ไม่มีการเรียก API/XHR/fetch เลย** (ทรัพยากรที่โหลดเป็น static assets 200 OK ทั้งหมด) โครง skeleton ค้างอยู่ไม่รู้จักจบสิ้น จึงไม่ถึงเกณฑ์ body text > 400 ภายใน 240 วิ ตามคำกำหนดของ Joy ("ถ้าถึง 240 วิแล้วยังไม่ขึ้น = FAIL จริง") รอรวมเกินพิกัดแล้วทุกหน้า

## ความเห็นเพิ่ม (นอก scope ของการตรวจรอบนี้)
- ปรากฏการณ์ข้างต้นตรงกับ defect "hydration stall" รอบ QA แรกที่ Joy อธิบายว่าเป็น slow cold hydration (~60–90 วิ) ไม่ใช่ code defect แต่การวัดรอบนี้บน instance เดียวกันรอรวมเกิน 600 วิทั้ง 4 หน้าแล้วยังไม่ render เต็ม → **ยังไม่พิสูจน์ว่าหายจริง** ตรงกันข้ามกับสรุปของ parent card (defect 6/6 แก้ครบ)
- spec §6 บันทึกไว้แล้วว่า `npm run verify` มีปัญหาเดิมในไฟล์ untracked นอก scope `src/__security_evidence__/f06-audit-evidence.test.ts:56` (TS2344, exit 2) — ผู้ตรวจไม่แก้ไขตามขอบเขต งานนี้ต้องรอเจ้าของแก้หรืออนุมัติข้อยกเว้น

## ไฟล์ประกอบในโฟลเดอร์นี้
- `01-home-1440x900-stuck.png`, `02-workmine-1440x900-stuck.png`, `03-potracking-1440x900-stuck.png`, `04-buildings-1440x900-stuck.png` — หน้าจริง 1440x900 (สถานะค้างที่ skeleton)
- `02-workmine-375x812-stuck.png` — หน้าจริง 375x812 (ข้อ 7)
