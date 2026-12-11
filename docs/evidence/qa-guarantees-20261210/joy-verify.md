# Joy — independent verification: เงินประกัน (guarantees)

**การ์ดอ้างอิง:** t_fae12db3 (hermes-qa) — QA รายงานว่าเบราว์เซอร์อัตโนมัติใช้งานไม่ได้ จึงไม่มีตัวเลขวัดจริง
**ผู้ตรวจรอบนี้:** จอย (Joy) — รัน Playwright เองแบบ headless, อ่านค่าจริงด้วย getBoundingClientRect + getComputedStyle
**เมื่อ:** 2026-12-10 ~23:24–23:40 (Asia/Bangkok)
**เซิร์ฟเวอร์:** http://127.0.0.1:3000 (dev server ตัวเดิม ไม่ได้สตาร์ทใหม่)
**เซสชัน:** mint ด้วย `.data/mint-qa-session.mjs` → `.data/joy-token-guarantees.txt` (อายุ 45 นาที, ไม่บันทึกค่าในรายงานนี้)

---

## 1. บทสรุป

| กลุ่มเกณฑ์ | ผล | หลักฐาน |
|---|---|---|
| หน้าโหลดได้ ไม่มี console error | **ผ่านเกณฑ์ที่วัดได้** (0 error ทุกหน้า ทุกขนาด) | `joy-measure.json`, `joy-dialogs.json` |
| ความสูง control ≥ 40px (desktop) / ≥ 44px (mobile) | **ผ่านเกณฑ์ที่วัดได้** (ต่ำสุด 44px ทุกหน้า) | `joy-measure.json` |
| ไม่ล้นแนวนอน (scrollWidth − clientWidth ≤ 1) | **ผ่านเกณฑ์ที่วัดได้** (0px ทุกหน้า/ทุกขนาด/dialog) | `joy-measure.json`, `joy-dialogs.json` |
| Dialog เปิด/ปิดด้วย Esc, ปุ่ม ≥44px, ไม่ล้น viewport | **ผ่านเกณฑ์ที่วัดได้** | `joy-dialogs.json` + `joy-dialog-*.png` |
| ระยะห่างปุ่มข้างกัน ≥ 8px | **ไม่ผ่านเกณฑ์เป็นจุด ๆ — 2 ตำแหน่งวัดได้ 4px** (ดู §3) | `joy-measure.json`, วัดซ้ำด้วย `joy-gap-pinpoint.mjs` |
| Flow ที่เขียนข้อมูล (ส่งตรวจ/ปิดงาน/ยกเลิก/CSV) | **ยังไม่ตรวจ** — ต้องเขียน DB จริง ต้องรอ MaxWell อนุมัติ | — |

> รายงานนี้ไม่ประกาศ "ผ่าน QA" — ให้ MaxWell ตัดสินจากตัวเลขข้างล่าง

---

## 2. ตัวเลขที่วัดได้จริง

### 2.1 หน้า `/guarantees` (list) — 1440x900
- control ที่มองเห็น 23 ชิ้น, ความสูงต่ำสุด **44px**, overflowX **0px**, console error **0**
- ระยะห่างปุ่มข้างกันต่ำสุด **4px** ใน `.legacy-module-nav` (5 แท็บ: ภาพรวมของฉัน / งานที่ต้องติดตาม / รายการเงินประกัน / มีประกันรื้อถอน (On Service) / งานสำเร็จ)

### 2.2 หน้า `/guarantees` (list) — 390x844
- control 15 ชิ้น, ความสูงต่ำสุด **44px**, overflowX **0px**, console error **0**
- ระยะห่างต่ำสุด **4px**: `.legacy-module-nav` และ `.app-shell .actions` (ปุ่มแจ้งเตือน → โหมดมืด → บัญชีผู้ใช้)

### 2.3 หน้า `/guarantees/new` — 1440x900 และ 390x844
- 1440: control 48 ชิ้น, ความสูงต่ำสุด **44px**, ระยะห่างต่ำสุด **8px**, overflowX **0**
- 390: control 40 ชิ้น, ความสูงต่ำสุด **44px**, overflowX **0**, ระยะห่างต่ำสุด **4px** (เฉพาะ `.actions` ของ header)

### 2.4 หน้า `/guarantees/[id]` — `/guarantees/733a0306-9c6d-4a59-a848-24f1b7013bb5`
- control 64 ชิ้น, ความสูงต่ำสุด **44px**, overflowX **0**, console error **0**

### 2.5 Dialog "ยืนยันขั้นตอนเงินประกัน" (เปิดจากปุ่ม "ยกเลิกรายการ" บนหน้ารายละเอียด)
| ขนาดจอ | กล่อง dialog | ปุ่ม | ระยะห่างปุ่มต่ำสุด | ล้น viewport | ปิดด้วย Esc |
|---|---|---|---|---|---|
| 1440x900 | 560x220 @ (440,340) | ปิดหน้าต่าง / ยกเลิก / ยืนยันขั้นตอน — สูง 44px ทั้งหมด | **8px** | ไม่ล้น | **ปิดได้** |
| 390x844 | 358x296 @ (16,274) | สูง 44px ทั้งหมด | **8px** | ไม่ล้น (390 > 358) | **ปิดได้** |

ไม่ได้กด "ยืนยันขั้นตอน" (จะเขียนข้อมูลจริง) — เปิดดูแล้วกด Esc ทุกครั้ง

### 2.6 สถานะข้อมูลบนหน้าจริง (สำคัญ)
- แท็บเริ่มต้น "รายการเงินประกัน" แสดง **0 รายการ** (`/guarantees`)
- `/guarantees?view=queue` มีรายการจริง (ลิงก์ detail 5+ รายการ), `/guarantees?view=done` มี **20 แถว**
- เหตุที่ QA เดิมหา detail ไม่เจอ: ไปหยิบลิงก์ detail จากแท็บเริ่มต้นที่มี 0 แถว

---

## 3. Defect ที่ยืนยันด้วยการวัด (ไม่ใช่การเดาจากโค้ด)

### D-J1 — `.legacy-module-nav` ระยะห่างแท็บ 4px (เกณฑ์ ≥ 8px)
- วัด: 1440x900 ปุ่มที่ 1 right=390 / ปุ่มที่ 2 left=394 → **4px**; 390x844 ปุ่มที่ 1 right=118 / ปุ่มที่ 2 left=122 → **4px**
- ต้นทาง: `src/app/(platform)/guarantees/deposit.css` บรรทัด 140 → `.legacy-module-nav { gap: var(--space-1); ... }` (`--space-1` = 4px ใน `src/styles/tokens.css` บรรทัด 75)
- ระดับความรุนแรง: ต่ำ–กลาง (แท็บยังสูง 44–45px แตะง่าย แต่ช่องว่างแคบกว่ามาตรฐานที่การ์ดกำหนด)

### D-J2 — header actions ระยะห่าง 4px ที่จอมือถือ
- วัด: 390x844 `.actions` computed gap = **4px**, ปุ่มแจ้งเตือน right=277 / ปุ่มโหมดมืด left=281 → **4px**
- 1440x900 วัดได้ **8px** (ผ่าน) → ปัญหาเฉพาะ breakpoint ≤650px
- ต้นทาง: `src/styles/app-shell.module.css` บรรทัด 37 `@media(max-width:650px)` → `.actions { min-width:0; gap:var(--space-1); }` และ `.topbar { ... gap:var(--space-1) }`
- ระดับความรุนแรง: ต่ำ (ปุ่มยัง 44px แต่ช่องว่างแคบกว่ามาตรฐาน)

> ทั้งสองข้อเป็น CSS เท่านั้น ไม่ต้องแก้ JSX — แยกเป็นการ์ด FIX ให้ hermes-ux-ui แล้ว (ดูหมายเหตุท้ายไฟล์)

---

## 4. ข้อจำกัดที่ยังเหลือ

1. **Flow ที่เขียนข้อมูลจริง** (On/Off Service, ส่งตรวจ→ปิดงาน, ยกเลิก, ส่งออก CSV, กดแบ่งหน้าจนสุดขอบเขต) ยังไม่ได้ทดสอบ เพราะเป็นการเขียน DB จริง — ต้องให้ MaxWell อนุมัติก่อน หรือทำบน DB สำรอง
2. **popup "มุมมองที่บันทึกไว้" (`details.saved-views`)** ไม่ปรากฏบนหน้าเมื่อเข้าในนาม admin ที่ใช้ตรวจ (script รายงาน `not present for this role/view`) — ยังไม่ยืนยันว่ามีจริงสำหรับ role ไหน
3. **QA เดิมใช้ browser daemon ร่วม (chrome profile เดียว) ขณะมี worker รันพร้อมกัน 6–7 ตัว** → Page.navigate timeout / `ProcessSingleton` lock. รอบนี้ใช้ Playwright ของ repo (`node_modules/playwright`) ที่แยก context ต่อการรัน → ทำงานได้ปกติ ไม่ต้องแก้แอป

---

## 5. ไฟล์หลักฐานในโฟลเดอร์นี้

| ไฟล์ | คืออะไร |
|---|---|
| `joy-measure.json` | ผลวัด 2 viewport × 3 หน้า (list/new) พร้อม gap issues |
| `joy-views-scan.json` | สแกนทุกแท็บ view + ยืนยันว่ามีข้อมูลจริงใน queue/done + ผลวัดหน้ารายละเอียด |
| `joy-dialogs.json` | ผลวัด ConfirmDialog 1440 + 390 และยืนยัน Esc ปิดได้ |
| `joy-list-1440x900.png`, `joy-list-390x844.png` | ภาพหน้า list |
| `joy-new-1440x900.png`, `joy-new-390x844.png` | ภาพหน้า new |
| `joy-detail-1440x900.png` | ภาพหน้ารายละเอียด (id 733a0306…) |
| `joy-dialog-1440x900-ยกเลิกรายการ.png`, `joy-dialog-390x844-ยกเลิกรายการ.png` | ภาพ dialog |
| `joy-guarantees-measure.mjs`, `joy-guarantees-dialogs.mjs`, `joy-gap-pinpoint.mjs` | สคริปต์วัดที่รันจริง (คัดลอกจาก `.data/`) |

**วิธีรันซ้ำ:** `TOKEN_FILE=.data/<ไฟล์โทเคน> node docs/evidence/qa-guarantees-20261210/joy-guarantees-measure.mjs` (ต้องมี dev server ที่ 127.0.0.1:3000 และ mint โทเคนใหม่ก่อน เพราะอายุ 45–60 นาที)

*จอย, 2026-12-10*
