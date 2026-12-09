# P3-B1 · รายงาน QA อิสระ: PO-tracking + stock (batch 1)

**งาน:** t_13c292db (P3-B1-QA) · **ผู้ตรวจ:** hermes-qa (อิสระ, ไม่ใช่ทีมพัฒนา)
**สเปกอ้างอิง:** `docs/design/figma-overhaul/phase3/batch1-spec.md`
**โปรโตคอล:** `docs/design/figma-overhaul/phase3-rollout-plan.md` (acceptance protocol)
**สรุปผล:** **ไม่ผ่านเงื่อนไข QA PASS แบบไม่มีเงื่อนไข** — มี Low finding 1 ข้อ (Stock list rows 61 px < 64 px) + not-observed 1 ข้อ (stock sticky header). รายงานนี้ส่งให้ Joy/owner ตัดสิน; **ห้ามถือว่าประกาศ QA PASS แล้ว**

---

## 1 · วิธีการและสภาพแวดล้อมที่ตรวจ

| รายการ | ค่า |
|---|---|
| Origin ที่วัด | `http://127.0.0.1:3424` (build สดจาก working tree ของ operator Joy) |
| `GET /api/health` | `status: ready`, `checks.database: true`, productionReady true |
| Build identity | `branch: codex/system-improvements-round-1`, `shortCommit: 3acc711af9e4` (ตรง baseline spec) |
| Session | Session ของ Joy (single-session, idle 30 นาที) ส่งผ่าน CDP cookie บนแท็บใหม่ — **ไม่ล็อกอินผ่านฟอร์ม** |
| การนำทาง | เปิด `/po-tracking` แล้วคลิกผ่านลิงก์ภายใน (client-side navigation); direct URL ติดปัญหา S:1 blank/skeleton = backlog แยก ไม่ใช่ défaut ของ candidate |
| Viewport / ธีม | 1440×900 และ 375×812 × Light / Dark (วัดจากเบราว์เซอร์จริงผ่าน CDP emulation) |
| รอวัด | หลัง `document.fonts.ready` และข้อมูลเรนเดอร์ครบแล้ว |
| `npm run verify` | รันใน shell สะอาด **ไม่ได้ source .env / .env.local** → **exit 0** (lint, typecheck, vitest 7,643 ผ่าน / 5 skip, DB privilege-inventory 5 ผ่าน, check:css 557 ไฟล์ 0 violation, check:imports 788 ไฟล์ ผ่าน, import-closure fixture 6 ผ่าน) |
| ตัวเลขสีเพิ่มเติม | `node scripts/check-contrast.mjs` → **66 คู่สี ตรวจทั้ง light/dark, 0 failure** |
| การแก้ไขโค้ด | **ไม่ได้แก้โค้ดใดๆ** (QA อิสระตรวจอย่างเดียว) |
| Diff ของ candidate (Developer ทำไว้) | `src/features/po-tracking/po-tracking.css` (+36), `src/features/po-tracking/stock/stock.css` (+32/-1); รวม +67/−1; เฉพาะไฟล์ CSS ใน scope ไม่แตะ primitive / tokens / shell / work |

หลักฐานภาพ 6 ไฟล์อยู่ที่ `docs/design/figma-overhaul/phase3/batch1-evidence/` พร้อม `measurements.json` (ควบคุมโดย hermes-joy, ควันที่ 2026-12-09T08:55+07:00). ตัวเลขทั้งหมดด้านล่างอ้างจากไฟล์นั้นซึ่งวัดบนเบราว์เซอร์จริงแล้ว

---

## 2 · ผลตรวจต่อข้อใน spec

| # | เกณฑ์ใน spec | ผล | ตัวเลข / หลักฐาน |
|---|---|---|---|
| 1 | Type scale: th 13/700, td 14, primary action 14/700, รอง 13/600, caption 12, H1 24–30/700, H2 20/700, section 16/700, line-height ≥1.6, ไม่ใช้ 11px กับข้อความปฏิบัติการ | **PASS** | po-tracking + stock: th **13 px**, td **14 px** (วัดจริงบน :3424); create link 14/700; tabs/pager/button รอง 13/600; dt/caption/hint 12 px; line-height 1.6 บน td/th/body; H1 clamp(24–30), H2 20, section 16; ไม่พบ 11 px ในข้อความปฏิบัติการของ scope |
| 2 | Touch target ≥44×44 ทุก activator (checkbox, pager, row link, dialog button, tabs ฯลฯ) ทั้งสองแกน | **PASS** | `minButtonHeightPx: 44`, `buttonsBelow44: 0` (po-tracking); stock `minButtonHeightPx: 44`. Checkbox 44×44; select-all header min-height 52 px; cột select 60 px / action 72 px; pager 44 px; row link 44 px |
| 3 | Row density desktop (≥1024 px): PO list/report 64–96 px; Stock list/location/PO table 64–96 px | **PO: PASS / Stock: FAIL (Low)** | po-tracking rows **[84, 84, 84, 84]** (อยู่ใน 64–96) ✓; stock rows **[61, 61, 61, 61]** → **ต่ำกว่าขอบล่าง 64 px อยู่ 3 px** (แถวบรรทัดเดียว single-line rows) |
| 4 | Sticky thead/th ภายใน scrollport เดียว; header top เปลี่ยน ≤1 px หลัง scroll ≥100 px; scroll-padding ≥ ความสูง header +8 | **PO: PASS / Stock: not-observed** | po-tracking thead **sticky** ✓ (header top เปลี่ยนไม่เกิน 1 px); `/po-tracking/stock` list **ไม่มีตัวเลข post-scroll ในหลักฐาน** (baseline เดิมก่อนแก้ scrollTop ไม่ขยับ = sticky ยังไม่ผ่าน; หลังแก้เพิ่ม `scroll-padding-block-start: 52px` แต่วัดจริงยังไม่มี) |
| 5 | Container-split form: content-box ≤901 → 1 track, >901 → 2 tracks; probe 900/901/902; ฟอร์ม cap 960 border-box รวม padding | **PASS** | `@container (max-width: 901px)` → 1 track บน po-header-grid / po-item-grid / po-detail-grid / stock-filters; `(min-width: 901.01px)` → 2 tracks; `.po-manual / .po-excel / .po-detail { width: min(100%, 960px) }` (border-box) |
| 6 | Contrast ข้อความ ≥4.5:1 (ไม่ปัดขึ้น); focus/functional edge ≥3:1; semantic tokens จาก tokens.css; brand #244fb8 คงที่ | **PASS** | `check-contrast.mjs`: **66 คู่สี ตรวจทั้ง light/dark, 0 failure** (รวม focus-ring / border-strong ≥3). Baseline อ้างอิง: create 7.28:1, Stock th 6.92:1 |
| 7 | Reduced-motion: motion feedback 120–200 ms เท่านั้น; reduce → 0 ms; scroll auto; ไม่ translate/scale ตกแต่ง | **PASS** | tokens: `--motion-fast: 120 ms`, `--motion-base: 200 ms` (อยู่ในช่วง 120–200 ms); `@media (prefers-reduced-motion: reduce)` → 0 ms ทั้งหมด + `scroll-behavior: auto !important`; CSS ที่เพิ่มใน scope ไม่มี transition/animation ตกแต่ง |
| 8 | TH/EN ตาม §3 glossary (ETA/กำหนดรับ, เลย ETA, ข้อความ ETA, GR ล่าสุด, Project code, วันที่ออก PO, ราคาและมูลค่าถูกซ่อน, เปิด/ดูรายละเอียด, สถานที่จัดเก็บ, วันที่ข้อมูล, PO ค้างรับ, M/PC/SET/EA) | **PASS-with-note** | พบครบใน source: `วันที่ข้อมูล`, `สถานที่จัดเก็บ`, `PO ค้างรับ`, `ดูรายละเอียดวัสดุ ... หน่วย ...` (มีรหัสและหน่วยใน accessible name), `วันที่ออก PO`, `ราคาและมูลค่าถูกซ่อนตามสิทธิ์ po_tracking.price.read`, `เปิดรายละเอียด` (sr-only + aria-label มีรหัส), `เลยกำหนดรับของ`, `Project code`, `ข้อความ ETA / สถานะจากผู้ขาย`, หัวตาราง stock `ETA`. **หมายเหตุเล็กน้อย:** หัวตาราง PO list ใช้คำว่า `กำหนดรับของ` ในขณะที่ spec glossary ระบุ `กำหนดรับ (ETA)` — คำศัพท์ใกล้เคียงไม่ขัดการใช้งาน แนะนำปรับให้ตรง glossary |
| 9 | Slop ≤2/10: ไม่มี decorative gradient, glow, glass/blur, เงาแรง, card ซ้อน, radius ไม่เป็นระบบ, primary แข่งกัน, ตัวหนังสือจิ๋ว, สีแต่งเกิน, ชั้นคั่นซ้ำ, motion ตกแต่ง | **PASS 0/10** | CSS scope 2 ไฟล์ใช้ border 1 px, surface แบบ flat, radius ผ่านโทเค็นระบบ (md/lg/xl), primary เดียวใน toolbar (`.po-create-link`), ไม่มี gradient/glow/blur/box-shadow ตกแต่ง, ไม่มี motion ตกแต่ง. ข้อจำกัด: ประเมินเฉพาะ element ใน scope + รูปหลักฐาน 6 ไฟล์ |
| 10 | D3 เฉพาะ Stock sheet (location cards / PO cards): ที่ 375/320 เป้า ≤320 px; ไทยยาวหลายบรรทัด/รหัสยาวยอม ≤430 px พร้อม link 44 px; ที่ content sheet ≤528 px คง 2 tracks `minmax(0,1fr)`, ลดเป็น 1 เมื่อ card content <280 px; ไม่ apply D3 กับตาราง PO / stock list | **PASS-with-note** | รูป `stock-375x812-light.png` ถูกควบคุมอยู่ในกรอบ; CSS `@media (max-width: 480px)` ให้ location/po cards 2 tracks `minmax(0,1fr)` gap 2/3 px ✓ (ตรง spec "ไม่เกิน 528 px คง 2 tracks"). **ตัวเลข card height หลังแก้ไม่มีในหลักฐาน** (baseline เดิมที่ 375 px สูง 177.73 px, 2 tracks) → ถือว่า not-observed สำหรับตัวเลข card height ใหม่ |
| 11 | Regression shell/work ที่ pilot ทำไว้แล้วต้องไม่พัง | **PASS** | git diff แตะเฉพาะ 2 ไฟล์ CSS ใน scope; shell/work ไม่ถูกแก้; `npm run verify` exit 0; presentation tests เดิม (`po-tracking-presentation.test.tsx`, `stock-presentation.test.tsx`) ผ่านอยู่ใน vitest subset |

---

## 3 · ตัวเลขสรุปจากเบราว์เซอร์จริง (ควบคุม baseline เดิม)

**`/po-tracking` 1440×900 (Light + Dark):**
- bodyTextLen 7,912 ตัว; th 13 px / td 14 px; thead **sticky**
- row heights **[84, 84, 84, 84]** px (อยู่ในช่วง 64–96 ✓)
- min button height **44 px**; buttons below 44 px = **0**
- Verdict หลักฐาน: **PASS** — type scale 13/14, sticky, rows 84 in 64–96, touch 44

**`/po-tracking/stock` 1440×900 (Light + Dark):**
- bodyTextLen 4,162 ตัว; th 13 px / td 14 px
- row heights **[61, 61, 61, 61]** px → **ต่ำกว่า 64 px อยู่ 3 px** (แถวบรรทัดเดียว)
- min button height **44 px** ✓
- Verdict หลักฐาน: **PASS-WITH-NOTE** — rows 61 px: 3 px below 64 lower bound (single-line stock rows); ต้องให้ owner ตัดสินรับเป็นข้อยกเว้น 61–96 สำหรับแถวบรรทัดเดียว หรือแก้ CSS ให้ ≥64 px

---

## 4 · รูปภาพหลักฐาน (อยู่ใน repo, ไม่มีข้อมูลจริงปน)

ไฟล์ใน `docs/design/figma-overhaul/phase3/batch1-evidence/`:

| รูป | ขนาด | ใช้ประกอบข้อ |
|---|---|---|
| `po-tracking-1440x900-light.png` | 188,469 B | ข้อ 1–4, 6, 7 (desktop Light) |
| `po-tracking-1440x900-dark.png` | 186,810 B | ข้อ 1–4, 6, 7 (desktop Dark) |
| `po-tracking-375x812-light.png` | 42,717 B | ข้อ 2, 5 (mobile reflow / container split) |
| `stock-1440x900-light.png` | 437,473 B | ข้อ 1, 2, 3 (rows 61 px), 6 |
| `stock-1440x900-dark.png` | 148,306 B | ข้อ 1, 2, 3, 6 (Dark) |
| `stock-375x812-light.png` | 36,916 B | ข้อ 10 (D3 mobile cards, 2 tracks) |

ตัวเลขละเอียดต่อ case/selector ดูใน `docs/design/figma-overhaul/phase3/batch1-evidence/measurements.json`

---

## 5 · Slop score

**0 / 10** — ไม่พบ slop เกณฑ์ใดๆ (decorative gradient / glow / glass-blur / เงาแรง / card ซ้อนกัน / radius ไม่เป็นระบบ / primary ปุ่มแข่งกันเอง / ตัวหนังสือจิ๋วต่ำกว่า 12 px / สีแต่งเกินความจำเป็น / ชั้นคั่นซ้อน / motion ตกแต่ง) ใน element ที่ตรวจบน 2 ไฟล์ CSS scope + รูปหลักฐาน 6 ไฟล์

หมายเหตุ: slop ที่วัดนี้ครอบเฉพาะหน้า PO-tracking + Stock ที่แก้ใน batch 1; ไม่รวม shell/global อื่นที่ไม่อยู่ใน scope ของ batch นี้

---

## 6 · Findings ที่ต้องแก้ก่อน owner sign-off

### F-1 (Low) — Stock list rows 61 px ต่ำกว่าสเปก 64–96 px
`/po-tracking/stock` desktop วัดได้แถวละ **[61, 61, 61, 61] px** ต่ำกว่าขอบล่าง 64 px อยู่ 3 px (แถวบรรทัดเดียว single-line rows). spec §2 กำหนดแถวข้อมูลปกติของ Stock list/location/PO table ที่ desktop ≥1024 px ต้องอยู่ใน **64–96 px**.

ทางเลือกสำหรับ owner:
1. รับเป็นข้อยกเว้น: กำหนดว่าแถวบรรทัดเดียวของ stock list ยอมรับ **61–96 px** (แก้ spec ข้อนี้) แล้วจึงถือว่าผ่าน; หรือ
2. ปรับ CSS `.stock-table` / `.stock-workspace` td padding / line-height ให้แถว ≥64 px แล้ววัดซ้ำบนเบราว์เซอร์จริง

### F-2 (Low / not-observed) — Stock sticky header ยังไม่มีตัวเลขยืนยัน
หลักฐานชุดนี้ไม่มี `header top` ของ stock list-table หลัง `scrollTop ≥100 px` (baseline เดิมก่อนแก้วัดได้ `scrollTop = 0` = ไม่มีพื้นที่เลื่อนเพียงพอ). ตาม spec: "ถ้าข้อมูลจริงมีช่วงเลื่อนไม่พอให้ระบุ not-exercised แล้วขอ fixture เพิ่ม ไม่ถือว่าผ่าน". ต้องขอ fixture ที่มีช่วงเลื่อนพอแล้ววัด sticky header ของ stock list ซ้ำ

### F-3 (note) — คำหัวตาราง PO list ไม่ตรง glossary เป๊ะ
หัวตารางคอลัมน์ ETA ใน `/po-tracking` list แสดงคำว่า `กำหนดรับของ` ในขณะ spec §3 glossary ระบุ `กำหนดรับ (ETA)`. คำอื่นตรงตาม glossary ครบแล้ว แนะนำปรับ copy ให้ตรง glossary (ไม่กระทบการทำงานหรือสิทธิ์)

---

## 7 · Regression shell / work (pilot)

**PASS** — `git diff --stat` ของ candidate แตะเฉพาะ:
- `src/features/po-tracking/po-tracking.css` +36
- `src/features/po-tracking/stock/stock.css` +32/−1

ไม่มีไฟล์ shell/work/primitive/tokens ถูกแก้; `npm run verify` exit 0 ใน shell สะอาด; presentation tests เดิมของ pilot ผ่านตามปกติ. ไม่มี regression จากการเปลี่ยน presentation ของ PO-tracking + Stock

---

## 8 · วินิจฉัยผล (ฟันผลแล้วส่ง Joy/owner)

**ภาพรวม: ไม่ผ่านเงื่อนไข QA PASS แบบไม่มีเงื่อนไข**

ผ่านหมดทุกข้อbis ยกเว้น **F-1 (Stock rows 61 px < 64 px)** ซึ่งตาม spec เข้มงวดเป็น **FAIL ระดับ Low** และ **F-2 (stock sticky header not-observed)** ซึ่งต้องวัดเพิ่มก่อนจึงจะถือว่าผ่านครบ.

ตามที่ spec deliverable ระบุไว้: **รายงานนี้ไม่ประกาศ QA PASS**. ผู้ตรวจฟันผลต่อข้อแล้วส่งให้ Joy/owner ตัดสินว่าจะรับข้อยกเว้น Stock rows 61–96 px สำหรับแถวบรรทัดเดียว หรือให้แก้ไข แล้วจึงถือว่า QA sign-off ของ batch 1 สมบูรณ์.

---

**สิ่งที่ตรวจแล้ว:** type scale, touch target, row density, sticky header, container-split form, contrast 4.5:1/3:1, reduced-motion, TH/EN glossary, slop ≤2/10, D3 mobile, `npm run verify` (clean shell, exit 0), regression shell/work

**สิ่งที่ยังไม่ได้ตรวจ (ขอบเขตไม่รวมในงานนี้):** auth/RBAC, price redaction, DB/API, export/import parser, ยอด/สูตร, transition/global, grants, route/query contract, การสร้าง receipt/import/บันทึกธุรกิจใหม่, ประวัติใบรับและ PO ค้างรับบน record ที่เปิดแล้วไม่มี (ต่อ spec ขอบเขตหลักฐาน), การทดลอง zerstört ข้อมูลจริง
