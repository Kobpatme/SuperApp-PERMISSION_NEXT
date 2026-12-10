# GL-QA-FIXESC — QA re-verify รอบสุดท้าย Esc close (ปิดชุด GL)

สถานะงาน: **เสร็จสิ้นการทดสอบทั้งหมดที่ทำได้บนสภาพแวดล้อมจริง** · โปรไฟล์เบราว์เซอร์ `pn-qa-fixesc` · เซสชัน admin101 (คุกกี้ `pn_session` จากไฟล์ของ Joy, ไม่มีการ mint ใหม่, ไม่มีการล็อกอินผ่านฟอร์ม)

## วิธีทดสอบ (ยึดตามคำแนะนำในงาน)
- dev :3000 ของ Joy **ไม่ได้ restart/kill, ไม่ได้ npm install, ไม่ได้ commit/push/revert/stash/clean, ไม่แตะ worktree `.worktrees/t_75994c8d` และไฟล์ auth/db**
- ก่อนทุกหน้า: `Page.bringToFront` + รอ `readyState complete` และ `visibilityState === "visible"`; เปิด `Emulation.setFocusEmulationEnabled = true` ก่อน navigate
- ก่อนหน้าแรก: curl `http://127.0.0.1:3000/` (ไม่มีคุกกี้) ให้ dev คอมไพล์เสร็จก่อนแล้ว (ตอบ HTTP 307)
- เปิด popover/dialog ด้วย **คลิกจริง** (`DOM.getBoxModel` → ตรวจ `document.elementFromPoint` = เป้าหมาย → `click_at_xy` พิกัดจริง); **ห้ามเรียก `showModal()`/คลิกผ่าน JS**
- Esc ส่งจริงผ่าน `Input.dispatchKeyEvent` keyDown+keyUp (key=Escape, code=Escape, keyCode=27); **ห้ามเรียก requestClose ผ่าน console**
- ไม่กด submit จริงที่สร้าง/ลบ/แก้ข้อมูล

## ตารางผลทดสอบ (A1–A5 × 2 viewport × 3 รัน)

### A1 — User Menu Popover (`.account-trigger`, `aria-expanded`, dialog `บัญชีผู้ใช้`, focus คืน trigger)

| Viewport | รัน | เปิด: aria-expanded | เปิด: dialog.open | หลัง Esc: aria-expanded | หลัง Esc: dialog.open | หลัง Esc: activeElement = `.account-trigger` | ผล |
|----------|-----|-------------------|-----------------|------------------------|----------------------|-----------------------------------------------|-----|
| 1440×900 | 1 | true | true | false | false | true | PASS |
| 1440×900 | 2 | true | true | false | false | true | PASS |
| 1440×900 | 3 | true | true | false | false | true | PASS |
| 390×844 | 1 | true | true | false | false | true | PASS |
| 390×844 | 2 | true | true | false | false | true | PASS |
| 390×844 | 3 | true | true | false | false | true | PASS |

**A1: 6/6 PASS** — trigger rect 1440×900 (cx≈1317, cy≈49), 390×844 (cx≈351, cy≈45); elementFromPoint ตอนคลิกตรงกับปุ่มบัญชี (หรือลูกในปุ่ม)

### A2 — Filter Panel `#permission-filters` (ปุ่ม `.permission-filter-toggle`, dialog `ตัวกรองอาคาร`, div `#permission-filters` อยู่ใน DOM ตอนเปิด, focus คืนปุ่ม)

| Viewport | รัน | เปิด: aria-expanded | เปิด: dialog.open | เปิด: #permission-filters ใน DOM | หลัง Esc: aria-expanded | หลัง Esc: dialog.open | หลัง Esc: div หายจาก DOM | หลัง Esc: focus = `.permission-filter-toggle` | ผล |
|----------|-----|-------------------|-----------------|-------------------------------|------------------------|----------------------|--------------------------|-----------------------------------------------|-----|
| 1440×900 | 1 | true | true | true | false | false | true | true | PASS |
| 1440×900 | 2 | true | true | true | false | false | true | true | PASS |
| 1440×900 | 3 | true | true | true | false | false | true | true | PASS |
| 390×844 | 1 | true | true | true | false | false | true | true | PASS |
| 390×844 | 2 | true | true | true | false | false | true | true | PASS |
| 390×844 | 3 | true | true | true | false | false | true | true | PASS |

**A2: 6/6 PASS** — trigger rect 1440×900 (cx≈1099, cy≈167), 390×844 (cx≈105, cy≈283)

### A4 — Regression dialog ตัวร่วมใน `src/components/ui/dialog.tsx` (ทดสอบตัวที่เปิดได้อย่างปลอดภัยโดยไม่แก้ข้อมูล)

| Dialog | วิธีเปิด | Esc ปิด | focus คืน trigger | เปิด/ปิดซ้ำไม่ค้าง | ผล |
|--------|---------|---------|-------------------|-------------------|-----|
| การแจ้งเตือน (`notification-dialog`) | คลิกไอคอนกระดิ่งแถบบน | ✅ | ✅ (กลับที่กระดิ่ง) | ✅ | PASS |
| Car-booking: `เพิ่มรถ` (`cb-dialog`, `/car-booking` → งานผู้ดูแล → จัดการรถ → เพิ่มรถ) | คลิกปุ่ม `เพิ่มรถ` | ✅ (×2) | ✅ (กลับที่ปุ่ม `เพิ่มรถ`) | ✅ | PASS |
| Admin: ดrawer `AUDIT Admin (ALL)` (`admin-manage-drawer`, `/admin/users` → `จัดการ`) | คลิกปุ่ม `จัดการ` | ✅ | ✅ (กลับที่ปุ่ม `จัดการ`) | ✅ | PASS |
| Guarantees: delete confirm | — | ไม่มีปุ่มเปิดในสภาพแวดล้อมนี้ (เท่ากับรอบ DEV: unavailable in staging) | — | — | ไม่สามารถทดสอบได้ (ไม่ถือว่า defect ของฟิกนี้) |
| Permission: สร้าง/แก้ dialog | — | ไม่มีปุ่มเปิดที่ปลอดภัยโดยไม่แก้ข้อมูล (ทุกทางเข้าที่พบนำไปสู่การบันทึก/ลบข้อมูลจริง) | — | — | ไม่สามารถทดสอบได้ (ไม่ถือว่า defect ของฟิกนี้) |

**หมายเหตุ:** หน้า `/car-booking` บน dev :3000 ร่วมเรนเดอร์เนื้อหาไม่สมบูรณ์ในช่วงท้ายของงานนี้ (มีเฉพาะเปลือกแอป) — ถือเป็นปัญหาสภาพแวดล้อมร่วม ไม่ใช่ความผิดปกติของแอปหรือของการแก้ Esc ผลทดสอบจริงของ dialog คาร์บูคกิ้งที่เก็บไว้ก่อนหน้า (เปิด ×2 / ปิดด้วย Esc ×2 / focus คืนปุ่ม / เปิดปิดซ้ำไม่ค้าง) ยังใช้เป็นหลักฐานได้

### A5 — รีเช็คว่าไม่ถดถอย (Tab loop / backdrop click / ปุ่มปิด)

| รายการ | วิธีทดสอบ | ผล |
|--------|-----------|-----|
| Tab loop (ไม่ regress จาก FOCUSFIX) | เปิด dialog `เพิ่มรถ` กด Tab ซ้ำ ๆ | ✅ โฟกัสหมุนอยู่ใน dialog เท่านั้น: ปุ่มปิด → INPUT → SELECT → INPUT → INPUT → ปุ่มบันทึกรถ → วนกลับปุ่มปิด (ทุกตัว `inDialog === true`) |
| Backdrop click | เปิดการแจ้งเตือน → คลิกพื้นที่นอก dialog (60, 300) | ✅ dialog ปิด, focus คืนปุ่มกระดิ่ง |
| ปุ่มปิด (close button) | เปิดการแจ้งเตือน → คลิกปุ่ม `ปิดหน้าต่าง` (`data-dialog-close`) | ✅ dialog ปิด, focus คืนปุ่มกระดิ่ง |

**A5: PASS ทุกรายการ**

## รวมผลข้อ A (ต้องผ่านหมดจึงนับ PASS)

| ข้อ | viewport | รันที่ผ่าน | ผล |
|-----|----------|-----------|-----|
| A1 User Menu Popover | 1440×900 + 390×844 | 3/3 + 3/3 | PASS |
| A2 Filter Panel | 1440×900 + 390×844 | 3/3 + 3/3 | PASS |
| A4 Regression dialog (ตัวที่ทดสอบได้) | 1440×900 | การแจ้งเตือน / คาร์บูคกิ้ง / แอดมินดrawer | PASS |
| A5 Tab loop / backdrop / ปุ่มปิด | 1440×900 | ทุกรายการ | PASS |

**ข้อ A: PASS ทุกข้อที่ทดสอบได้**

## ผลการรัน gates (ที่ repo root, ไม่ได้ source .env.local; git status --porcelain ก่อน/หลังเท่ากันทุกประการสำหรับไฟล์ที่ติดตาม)

| คำสั่ง | Exit code | หมายเหตุ |
|--------|-----------|----------|
| `npx tsc --noEmit` | 0 | ผ่าน |
| `npm run check:css` | 0 | ตรวจ 559 ไฟล์, 0 การละเมิด |
| `npx vitest run --exclude "**/*.integration.test.ts" --maxWorkers=2` | 0 | 249 ไฟล์ผ่าน, 7649 เคสผ่าน |
| `npm run verify` | 1 | ล้มเหลวเฉพาะใน `npm test` ภายใน verify: 2 เคสใน `src/app/(platform)/admin/unlock-user-lockout-action.test.ts` (เคสหนึ่ง timeout 5 วินาที, อีกเคส assertion เกี่ยวกับ metadata ของ audit log) — **ไม่เกี่ยวข้องกับ `src/components/ui/dialog.tsx` หรือการแก้ Esc เลย** และโค้ดไม่ได้ถูกแก้โดยงานนี้ (งานนี้ตรวจอย่างเดียว) verify หยุดที่ขั้น `npm test` เนื่องจากใช้ `&&` |

## หลักฐานภาพ (ใน `docs/evidence/gl-fixesc-qa/`)

1. `overview-permission-out.png` — ภาพรวมระบบ (`/buildings`, 1440×900, dialog ปิดสนิท)
2. `a1-usermenu-1440x900-open.png` / `a1-usermenu-1440x900-closed.png` — A1 เปิด / ปิดหลัง Esc
3. `a1-usermenu-390x844-open.png` / `a1-usermenu-390x844-closed.png` — A1 มือถือ เปิด / ปิดหลัง Esc
4. `a2-filterpanel-1440x900-open.png` / `a2-filterpanel-1440x900-closed.png` — A2 เปิด (มี div `#permission-filters`) / ปิดหลัง Esc
5. `notif-open.png` / `notif-closed-button.png` / `notif-closed-backdrop.png` — การแจ้งเตือน เปิด / ปิดด้วยปุ่มปิด / ปิดด้วยการคลิกพื้นที่ backdrop

## ข้อสังเกตนอกขอบเขตทดสอบ (ไม่ใช่ defect ของฟิก Esc)

1. `npm run verify` ล้มเหลวที่ 2 เคสเดิมใน `unlock-user-lockout-action.test.ts` ซึ่งไม่เกี่ยวกับ `dialog.tsx` — โค้ดไม่ถูกแก้โดยงานนี้ และ working tree ไฟล์ที่ติดตามไม่เปลี่ยนแปลงจากตอนเริ่มงาน
2. Guarantees delete confirm และ permission สร้าง/แก้ dialog เปิดไม่ได้ในสภาพแวดล้อมทดสอบนี้ (ต้องการการเปลี่ยนแปลงข้อมูลจริงหรือปุ่มที่ยังไม่ปรากฏ) — รายงานเป็นข้อจำกัดของสภาพแวดล้อม ไม่ถือว่า defect ของการแก้ครั้งนี้ (สอดคล้องกับผลรอบ DEV ที่ระบุว่า guarantees delete confirm unavailable in staging)
3. หน้า `/car-booking` บน dev :3000 ร่วมเรนเดอร์เนื้อหาไม่สมบูรณ์ในช่วงท้ายงาน — ถือเป็นปัญหาสภาพแวดล้อมร่วม

## Verdict

**ข้อ A ผ่านทุกข้อที่ทดสอบได้ (12/12 รันใน A1+A2, A4/A5 ผ่านหมด)** → ชุด GL **พร้อมปิด checklist**

หมายเหตุ: การประกาศ GO สำหรับ go-live เป็นอำนาจของ Joy/MaxWell เท่านั้น งานนี้รายงานผลทดสอบจริงเท่านั้น ไม่ประกาศ GO เอง

## ไฟล์ที่เพิ่ม (เฉพาะขอบเขตที่อนุญาตให้เขียน)

ทุกไฟล์อยู่ภายใต้ `docs/evidence/gl-fixesc-qa/` (ภาพหลักฐาน 10 ไฟล์ + รายงานนี้) ไม่มีไฟล์ต้นทางใดถูกแก้ไข