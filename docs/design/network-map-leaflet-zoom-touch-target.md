# สเปก: ขยาย touch target ของปุ่มซูม Leaflet ใน NetworkMap

**การ์ด:** t_fa3e7eeb (ขอบเขตเดิมจาก auto-decomposer) · เขียนโดยจอย 2026-12-11
**สถานะ:** พร้อมอนุมัติ (MaxWell) — ยังไม่มีการแก้โค้ดใด ๆ ในเอกสารนี้

## 1. ปัญหาและตัวเลขตั้งต้น

NetworkMap (`src/components/map-workspace/network-map.tsx`) ใช้ Leaflet + `leaflet/dist/leaflet.css` และเพิ่ม `L.control.zoom({...})` เอง (บรรทัดที่เรียก `L.control.zoom` ในไฟล์เดียวกัน) ทำให้ได้ markup `.leaflet-control-zoom > a` สองปุ่ม (ซูมเข้า/ซูมออก)

วัดจริงด้วย Chromium (หลักฐานเดิม `docs/evidence/fix-map-control-touch-target-20261211/other-routes.json`):

| route | ขนาดปุ่มซูม | viewport |
|---|---|---|
| /site-facility | **30×30 px** | 1440×900 |
| /permission-out | **30×30 px** | 1440×900 |
| /site-facility | **30×44 px** | 390×844 |
| /permission-out | **30×44 px** | 390×844 |

ทั้งสอง route **ไม่มี** `.maplibregl-ctrl` เลย → ไม่ใช่ปัญหา MapLibre (คนละเรื่องกับการ์ด t_2954e351)

## 2. เป้าหมายขนาด (อนุมัติแล้วให้ใช้ค่านี้)

- ปุ่มซูมเข้าและซูมออก ต้องมีขนาดอย่างน้อย **44×44 CSS px ทั้งกว้างและสูง ทุก breakpoint**
- ปุ่มทั้งสองต้องขนาดเท่ากันเป๊ะ (ต่างกันไม่เกิน 1px)
- เหตุผล: WCAG 2.5.8 Target Size (Minimum) กำหนด 24×24 เป็นขั้นต่ำ และ WCAG 2.5.5 / Apple HIG แนะนำ 44×44 สำหรับเป้าสัมผัสบนจอสัมผัส; ระบบนี้ใช้ `--size-control-touch: 44px` เป็นมาตรฐานเดียวกับ control อื่นทั้งแอป (ปุ่ม/แท็บ/ช่องกรอก) การปล่อยให้ปุ่มแผนที่ 30px คือจุดเดียวที่หลุดมาตรฐาน

## 3. กลยุทธ์ CSS (scope เฉพาะ NetworkMap)

- **ไฟล์ที่แก้: `src/styles/ui.css` ไฟล์เดียว** (ไฟล์นี้เป็นเจ้าของ `.ui-map-view` อยู่แล้ว และมี precedent การ scope Leaflet ในไฟล์เดียวกันที่บรรทัด ~656 `.ui-map-surface .leaflet-control-attribution`)
- เพิ่มกฎใหม่ **scope ด้วย `.ui-map-view`** (container ที่ Leaflet สร้างแผนที่ข้างใน) เช่น
  - `.ui-map-view .leaflet-control-zoom a { display:flex; align-items:center; justify-content:center; width:44px; height:44px; min-width:44px; min-height:44px; line-height:44px; font-size:var(--text-h3); box-sizing:border-box; }`
  - คงสี/พื้นหลัง/ขอบเดิมของ Leaflet ไว้ (ห้าม override `background`, `color`, `border` เดิม เว้นแต่จำเป็นเพื่อคุมกล่อง)
  - คง focus ring: `.ui-map-view .leaflet-control-zoom a:focus-visible { outline:2px solid var(--color-focus-ring); outline-offset:2px; }`
  - คงสถานะปิดใช้งาน: Leaflet ใส่คลาส `.leaflet-disabled` — ห้าม override ให้หาย (ถ้าจำเป็นให้คง opacity เดิม)
- **ห้ามใช้ selector ระดับ global** เช่น `.leaflet-control-zoom a { ... }` เดี่ยว ๆ (จะรั่วไปหน้าอื่น/แผนที่อื่น)
- **ห้ามแก้** `node_modules/leaflet/dist/leaflet.css`, ห้ามใช้ `!important` ถ้าไม่จำเป็น, ห้ามแก้ CSS ของ MapLibre (`maplibregl-*`)
- **ห้ามแก้ JS/TSX ของ Leaflet** (`network-map.tsx`): ไม่แตะ `L.control.zoom(...)`, ไม่ปิด `zoomControl`, ไม่เปลี่ยน title/th; พฤติกรรมซูม, การลาก, `scrollWheelZoom:false` ต้องเหมือนเดิม

## 4. ข้อจำกัดด้าน layout (เกณฑ์ตรวจ)

- ตำแหน่งมุมแผนที่ต้องคงเดิม (Leaflet default = มุมบนซ้ายของ `.ui-map-view`); ห้ามย้ายไปมุมอื่น
- ปุ่มต้อง**ไม่ทับ/บัง** แผงตัวกรองและ toolbar: ตรวจด้วยการเทียบ bounding box ระหว่าง `.leaflet-control-zoom` กับ `.ui-map-filter-frame > *` (แผงตัวกรอง) และ `.ui-map-toolbar` — ต้องได้ **intersection = 0** ทั้ง 1440×900 และ 390×844
- เมื่อขยายเป็น 44px ต้องไม่ทำให้ปุ่มล้นขอบ `.ui-map-view` (ขวา/ล่างของ control ต้องอยู่ในกรอบ) และไม่ทำให้หน้าเกิด overflow แนวนอน (`scrollWidth - clientWidth <= 1`)
- ปุ่มทั้งสองต้องยังเรียงแนวตั้งชิดกันแบบเดิม (ปุ่มบน = ซูมเข้า, ปุ่มล่าง = ซูมออก)

## 5. ไฟล์ที่จะแก้ / ห้ามแตะ

**แก้ได้**
- `src/styles/ui.css`

**ห้ามแตะ**
- `src/components/map-workspace/network-map.tsx` (JS/behavior)
- `src/modules/permission-out/workspace.module.css`, `src/modules/site-facility/**` CSS
- `node_modules/**` (รวม leaflet.css), `src/styles/tokens.css` (`--size-control-touch` ต้องคง 44px)
- ไฟล์ MapLibre/`.maplibregl-ctrl` ทั้งหมด, `supabase/**`, `package.json`, `.env.local`
- `docs/**` ยกเว้น `docs/evidence/fix-networkmap-zoom-touch-20261211/**`

## 6. แผนเก็บหลักฐาน (ต้องครบก่อนปิดงาน)

วัดที่ **/site-facility และ /permission-out**, ขนาด **1440×900 และ 390×844**, โหมดสว่าง (+ มืดถ้าที่เดิมมีคู่ภาพ):

| ต้องเก็บ | ค่าที่ต้องรายงาน |
|---|---|
| ขนาดปุ่ม `.leaflet-control-zoom a` ทั้งสองปุ่ม | กว้าง×สูง (px) ก่อน/หลัง |
| intersection กับแผงตัวกรอง/toolbar | 0 หรือไม่ (พร้อมพิกัด) |
| overflow แนวนอนของหน้า | `scrollWidth - clientWidth` |
| พฤติกรรมซูม | คลิกซูมเข้าหนึ่งครั้งแล้ว `map.getZoom()` เพิ่มขึ้น 1 (รายงานค่าก่อน/หลัง) |
| focus ring | โฟกัสด้วย Tab แล้ว outline ปรากฏ (ระบุ color/width ที่วัดได้) |
| สถานะ disabled ที่ zoom สูงสุด/ต่ำสุด | ปุ่มมีคลาส `leaflet-disabled` และยังมีขนาด 44×44 |
| ภาพหน้าจอ | 2 route × 2 viewport (ก่อน/หลัง) ใน `docs/evidence/fix-networkmap-zoom-touch-20261211/` |

## 7. เกณฑ์ยอมรับ (AC)

- AC1 ปุ่มซูมทั้งสอง ≥44×44 px ที่ 1440×900 และ 390×844 ทั้งสอง route (รายงานตัวเลขจริงทุกช่อง)
- AC2 ปุ่มทั้งสองขนาดเท่ากัน (ต่าง ≤1px) และเรียงแนวตั้งเหมือนเดิม
- AC3 ไม่มี intersection กับแผงตัวกรอง/toolbar และหน้าไม่ล้นแนวนอน (≤1px)
- AC4 พฤติกรรม Leaflet เดิมไม่เปลี่ยน: ซูมเข้า/ออกได้, `scrollWheelZoom` ยังปิด, focus ring ยังเห็น, `leaflet-disabled` ยังทำงาน
- AC5 `git diff --name-only` แสดงเฉพาะ `src/styles/ui.css` + โฟลเดอร์หลักฐานของงานนี้
- AC6 `npm run check:css` และ `npm run typecheck` exit 0 (ไม่ต้องรัน `npm run verify` เต็มถ้าไม่แตะ TS)

## 8. หมายเหตุการทดสอบในเครื่องนี้

- mint session: `node .data/mint-qa-session.mjs --out .data/qa-token-zoom.txt --minutes 45`
- ใช้ Playwright ของ repo (ไม่ใช้ browser daemon ที่แชร์ chrome profile — timeout)
- สคริปต์วัดที่ใช้ได้: `docs/evidence/joy-ui-audit-20261211/joy-ui-kit.mjs` (ปรับ selector เป็น `.leaflet-control-zoom a`)
- ถ้า dev server ตอบ 500 จาก render worker ให้รีสตาร์ท dev server ก่อนวัด (ปัญหาสภาพแวดล้อม ไม่ใช่แอป)

*จอย*
