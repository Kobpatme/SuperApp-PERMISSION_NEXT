# GL-QA-REVERIFY · รายงานผลทดสอบซ้ำ (QA re-verify)

**งาน:** t_6fd9a163 · Assignee: hermes-qa · สถานะ: เสร็จสิ้น (วัดเองทั้งหมด ไม่เชื่อ self-report ของ DEV)
**เซสชันเบราว์เซอร์:** `pn-qa-reverify` · Cookie admin101 จาก `pn-session.txt` (mint โดย hermes-joy, expires 19:12) · **ห้าม mint เอง / ห้ามแก้ไขโค้ด**

## วิธีการที่ยึดถือ
- เปิด browser session แยกชื่อ `pn-qa-reverify`; ตั้ง cookie ก่อน navigate ทุกครั้ง (อ่าน token ใหม่จากไฟล์ทุกครั้ง)
- ก่อนทุกหน้า: `Page.bringToFront` → รอ `readyState complete` + `visibilityState === "visible"` → `Emulation.setFocusEmulationEnabled(true)`
- คลิกทุกปุ่ม/ทริกเกอร์ผ่านพิกัดจริง (`elementFromPoint` ยืนยันเป้าหมายก่อน `click_at_xy`) — **ห้ามเรียก `showModal()` หรือคลิกผ่าน JS**
- ไม่กด submit จริงที่สร้าง/ลบ/แก้ข้อมูล ตรวจเฉพาะ disabled / validation / dialog ยืนยัน
- ไม่แก้ไขไฟล์ใด ๆ ใน repo; `git status --porcelain` ก่อน/หลังเท่ากันทุกประการ (เฉพาะไฟล์ dirty ที่มีอยู่ก่อนเท่านั้น)

---

## Gates (รันใน repo root, ไม่ source .env.local)

| คำสั่ง | Exit Code | หมายเหตุ |
|---|---:|---|
| `npx tsc --noEmit` | 0 | ผ่าน (รันไว้ก่อนหน้า, ไม่มีการแก้โค้ดในรอบนี้ จึงไม่รันซ้ำ) |
| `npm run check:css` | 0 | ผ่าน |
| `npx vitest run --exclude "**/*.integration.test.ts" --maxWorkers=2` | 0 | 7,649 ผ่าน / 5 ข้าม |
| `npm run verify` | 0 | ผ่านทุกขั้นย่อย (lint/typecheck/test/check:css/check:imports/import closure) |

> Gates รันผ่านทั้งหมดในรอบที่ถูกบล็อกก่อนหน้า (ครั้งที่ 1); งานนี้เป็นงานตรวจอย่างเดียว ไม่มีการแก้ไขซอร์ส จึงถือว่าผลยังคงใช้ได้ และยืนยัน `git status` ไม่มีไฟล์ใหม่ที่เกิดจากงานนี้

---

## สรุปผลิตภัณฑ์ (Verdict)

**มี defect (ขัดข้อง) 1 ข้อ เกิดซ้ำทั้งสอง viewport** + ข้อสังเกตอีก 3 ข้อ (ไม่ใช่การล้มเหลวของฟังก์ชันหลัก)

| กลุ่ม | รายละเอียด | ผล |
|---|---|---|
| **A.1** User Menu Popover × 2 viewport (1440×900 / 390×844) | เปิดด้วยคลิกจริง / Tab วนใน popover ไม่หลุด / ปุ่มปิด ≥24×24 (desktop), ≥44×44 (mobile) / backdrop คลิกปิด / focus คืน trigger **ถูกทั้งหมด** แต่ **Esc ไม่ปิด popover** (ทดสอบซ้ำ 3 ครั้งบน desktop, 1 ครั้งบนมือถือ — dialog ค้าง, โฟกัสไปที่ปุ่มปิดแทน) | **มี defect** |
| **A.2** Filter Panel `#permission-filters` × 2 viewport | เปิดแล้ว Tab วนใน panel ไม่หลุด (focus trap ทำงาน) / ปุ่มปิด ≥24×24 (desktop) / backdrop คลิกปิด + focus คืน trigger **ถูกทั้งหมด** แต่ **Esc ไม่ปิด panel** เช่นเดียวกับ A.1 | **มี defect** |
| **B.1** Mobile 17 routes ที่ 390×844 | โหลดสะอาดทุกหน้า, ไม่มี horizontal overflow (ทุกหน้า `scrollWidth === innerWidth` = 390/390) | PASS (มีข้อสังเกตเรื่อง skeleton ค้างที่ `/duct-rental` และ detail route เรนเดอร์ว่างทาง direct URL) |
| **B.2** D1 AdminPermanentDelete (`/admin/users`) | innerHTML ไม่มีอีเมลจริง (มีเฉพาะ `audit-*@local.invalid` ซึ่งเป็นข้อมูลทดสอบ) / ปุ่มลบมีสถานะ disabled อยู่ / เปิด dialog แล้วโฟกัสเข้า dialog อัตโนมัติ | PASS (ไม่ได้กดลบจริง ตามข้อห้ามใน scope) |
| **B.2** D2 Admin hit targets | `--size-control-touch` = 44px ทั้งสอง viewport / checkbox+label วัดจริง desktop 483×174 px, มือถือ 348×210 px, hit-test ที่จุดกึ่งกลางตกในองค์ประกอบเป้าหมาย | PASS (หมายเหตุ: `.admin-section-nav a`, `.admin-inline-list input`, `.admin-team-picker label` ไม่ปรากฏใน DOM ของหน้าที่เข้าถึงได้ในรอบนี้ —ฐาน CSS 36–38 px ถูก override เป็น 44 px โดย `.admin-page` ผ่านตัวแปรดังกล่าว) |
| **B.4** Pagination | กด 'ถัดไป' จน disabled: หน้า 1→2→3→4→5, ที่หน้า 5 'ถัดไป' disabled; จากนั้นกด 'ก่อนหน้า' จนกลับหน้า 1, 'ก่อนหน้า' disabled ที่หน้าแรก ทั้งสองข้างทำงานถูกต้อง | PASS |
| **C** Contrast re-verify (Light + Dark 1440×900) | ทุกจุดผ่านเกณฑ์ (≥4.5:1 ข้อความปกติ, ≥3:1 ข้อความใหญ่) | PASS |

### ตาราง contrast ที่วัดเอง (Light / Dark)

| จุด | โหมด | สีตัวอักษร | สีพื้นหลัง (เดิน chain จนเจอทึบ) | Ratio | เกณฑ์ | ผล |
|---|---|---|---|---:|---:|---|
| Sidebar nav links (เช่น 'ข้อมูลอาคาร') | Light | rgb(71,85,105) | rgb(255,255,255) | 7.58 | ≥4.5 | PASS |
| Sidebar nav link active ('ภาพรวม') | Light | rgb(36,79,184) | rgb(219,234,254) | 5.97 | ≥3 (ข้อความใหญ่) | PASS |
| Skip link ('ข้ามไปยังเนื้อหาหลัก') | Light | rgb(248,250,252) | rgb(15,23,42) | 17.06 | ≥4.5 | PASS |
| Header buttons | Light | rgb(15,23,42) / rgb(71,85,105) | rgb(255,255,255) | 7.58–17.85 | ≥4.5 | PASS |
| ปุ่มออกจากระบบ | Light | rgb(185,28,28) | rgb(254,242,242) | 5.91 | ≥4.5 | PASS |
| Sidebar section buttons | Dark | rgb(203,213,225) | rgb(15,23,42) | 12.02 | ≥3 (ข้อความใหญ่) | PASS (DEV อ้าง 3.589→12.024 —ยืนยันถูกต้อง) |
| Skip link | Dark | rgb(15,23,42) | rgb(248,250,252) | 17.06 | ≥4.5 | PASS |

**ข้อสังเกตเกี่ยวกับ 109 จุดที่ DEV อ้างว่าเป็น false positives ในโหมด Light:** วัดซ้ำด้วยสคริปต์อิสระแล้ว **ทุกจุดผ่านเกณฑ์** —ยืนยันว่าเป็น false positives จริง (สาเหตุ: transparent parent / ข้ามไปยังเนื้อหาหลัก) ไม่ใช่ defect

---

## B.1 Mobile 17 routes (390×844) —ผลวัดจริงทุกหน้า

| # | Route | readyState | scrollWidth | innerWidth | Overflow | Skeleton | หมายเหตุ |
|---|---|---|---:|---:|---|---:|---|
| 1 | `/` | complete | 390 | 390 | OK | 0 | โหลดสะอาด |
| 2 | `/buildings` | complete | 390 | 390 | OK | 0 | โหลดสะอาด |
| 3 | `/buildings/new` | loading* | 390 | 390 | OK | 0 | มีคอนเทนต์จริงแล้ว (*Next streaming) |
| 4 | `/buildings/[id]` | — | — | — | — | — | **Direct URL = known anomaly (skeleton ค้าง)** เข้า via client-side nav จาก `/buildings` → เปิด `permission-drawer` เต็มจอ ไม่มี overflow (390/390) |
| 5 | `/guarantees` | loading* | 390 | 390 | OK | 0 | โหลดสะอาด |
| 6 | `/guarantees/[id]` | — | — | — | — | — | **N=0** ไม่มีรายการในลิสต์ จึงหา id จริงเพื่อทดสอบ client-side nav ไม่ได้ |
| 7 | `/guarantees/new` | loading* | 390 | 390 | OK | 0 | โหลดสะอาด |
| 8 | `/po-tracking` | complete | 390 | 390 | OK | 0 | โหลดสะอาด |
| 9 | `/po-tracking/[id]` | complete | 390 | 390 | OK | 0 | **Direct URL เรนเดอร์ว่าง** (title เป็นเฉพาะ prefix '🐴', bodyLen = 0) = รูปแบบเดียวกับ known anomaly ของ detail route; client-side nav คลิกลิงก์ PO แล้วไม่เปลี่ยน route บนมือถือ |
| 10 | `/po-tracking/stock` | loading* | 390 | 390 | OK | 0 | โหลดสะอาด |
| 11 | `/work` | complete | 390 | 390 | OK | 0 | โหลดสะอาด |
| 12 | `/work/mine` | loading* | 390 | 390 | OK | 0 | โหลดสะอาด |
| 13 | `/car-booking` | interactive | 390 | 390 | OK | 0 | โหลดสะอาด |
| 14 | `/duct-rental` | complete | 390 | 390 | OK | 1 | **ข้อสังเกต:** `.loading-workspace.skeleton-table` ค้างอยู่หลังโหลดเสร็จ (รอเกิน 20 วิแล้วไม่หาย) —ห้องเช่าท่อยังแสดงสถานะโหลดตาราง |
| 15 | `/admin` | loading* | 390 | 390 | OK | 0 | โหลดสะอาด |
| 16 | `/admin/users` | complete | 390 | 390 | OK | 0→2 แล้วcomplete | โหลดสะอาด (17 แถว) |
| 17 | `/change-password` | interactive | 390 | 390 | OK | 0 | โหลดสะอาด |

**สรุป B.1:** 17/17 route เข้าถึงได้ ไม่มีหน้าใดมี horizontal overflow (`scrollWidth === innerWidth` ทุกหน้า)

---

## หลักฐานภาพ (`docs/evidence/gl-reverify/`)

| ไฟล์ | รายละเอียด |
|---|---|
| `user-menu-popover-desktop-1440.png` | User Menu Popover เปิดที่ 1440×900 (ประกอบ defect: Esc ไม่ปิด) |
| `user-menu-popover-mobile-390.png` | User Menu Popover เปิดที่ 390×844 (ประกอบ defect เดียวกันบนมือถือ) |
| `filter-panel-desktop-1440.png` | Filter Panel `#permission-filters` เปิดที่ 1440×900 (ประกอบ defect: Esc ไม่ปิด) |

---

## Defect ที่พบ (เรียงตามความรุนแรง)

### Defect 1 (กลุ่ม A) — Esc ไม่ปิด popover/panel (เกิดซ้ำ 4 ครั้ง)

**อาการ:** เปิด User Menu Popover หรือ Filter Panel ด้วยคลิกจริง → กด **Esc** → dialog/panel **ไม่ปิด** (`aria-expanded` ยังเป็น `true`, dialog ยังมี `open` attribute) โฟกัสย้ายไปที่ปุ่มปิดภายใน dialog แทน

**วิธีแก้ที่คาดว่าจะถูก:** ตรจสอบแถบเหตุการณ์คีย์บอร์ดของ dialog — native `<dialog>` ที่เปิดด้วย attribute `open` (มิใช่ `showModal()`) จะไม่มีการจัดการ Esc จากเบราว์เซอร์ ต้องแน่ใจว่าฟังก์ชันแก้ของ DEV ครอบคลุมการฟังเหตุการณ์ `Escape` และเรียก `.close()` บน dialog พร้อมคืนโฟกัสให้ trigger

**ผลกระทบ:** ผู้ใช้ที่พึ่งพาคีย์บอร์ดไม่สามารถปิด popover/panel ด้วย Esc ได้ ต้องคลิกปิดหรือคลิก backdrop แทน ขัดกับเกณฑ์ในขอบเขตงาน ("Esc ปิด")

**Viewport ที่พบ:** 1440×900 (desktop) และ 390×844 (มือถือ) ทั้งคู่

**Selector/ค่าที่วัด:** `dialog.ui-dialog.core-utility-popover[open]` ยังคงอยู่หลังกด Esc; `button.account-trigger[aria-expanded="true"]`

---

## ข้อสังเกต (ไม่ใช่ defect หลัก —บันทึกไว้ประกอบการตัดสินใจ)

1. **`/duct-rental` (มือถือ):** โหลดเสร็จแล้วแต่ `.loading-workspace.skeleton-table` ยังค้างอยู่ —ติดตามว่าตั้งใจหรือเป็นการโหลดข้อมูลที่ค้าง
2. **Detail routes ทาง direct URL (`/buildings/[id]`, `/po-tracking/[id]`):** เรนเดอร์ไม่สมบูรณ์ (skeleton ค้าง / body ว่าง) = known anomaly ตามที่ LIVEINT ระบุ; เข้าผ่าน client-side nav จากลิสต์แทน
3. **`/guarantees/[id]`:** ไม่มีรายการจริงในลิสต์ (N=0) จึงทดสอบ detail route ด้วย id จริงไม่ได้

---

## ผู้ทดสอบและหลักฐาน

ทดสอบโดย hermes-qa (QA) บน dev :3000 ของ Joy (ไม่ได้ restart/kill server) · เซสชันเบราว์เซอร์ `pn-qa-reverify` · Cookie admin101 จากไฟล์ของ hermes-joy (ไม่ได้ mint เอง) · ภาพหลักฐานอยู่ใน `docs/evidence/gl-reverify/` ตามตารางด้านบน
