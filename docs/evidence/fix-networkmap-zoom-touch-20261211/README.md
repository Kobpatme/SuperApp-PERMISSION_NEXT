# Leaflet zoom touch target — 44×44 (NetworkMap)

**งาน:** t_8fb5ba05 (สเปก: `docs/design/network-map-leaflet-zoom-touch-target.md`)
**ทำโดย:** จอย (worker spawn ไม่ได้ — gateway STANDALONE) 2026-12-11 ~13:05–13:20
**ไฟล์ที่แก้:** `src/styles/ui.css` (+3 บรรทัด) — scope `.ui-map-view .leaflet-bar.leaflet-control-zoom a`

## ผลก่อน/หลัง (วัดจริงด้วย Playwright, ค่าจาก getBoundingClientRect)

| route | viewport | ก่อน | หลัง | ปุ่มสูง/กว้างเท่ากัน | หน้าไม่ล้นแนวนอน |
|---|---|---|---|---|---|
| /site-facility | 1440x900 | 30×30, 30×30 | **44×44, 44×44** | เท่ากัน | 0px |
| /site-facility | 390x844 | 30×30, 30×30 | **44×44, 44×44** | เท่ากัน | 0px |
| /permission-out | 1440x900 | 30×30, 30×30 | **44×44, 44×44** | เท่ากัน | 0px |
| /permission-out | 390x844 | 30×30, 30×30 | **44×44, 44×44** | เท่ากัน | 0px |

- focus ring: `outline-width: 3px`, style solid, สีจาก `--color-focus-ring` (วัดได้ทั้งก่อน/หลัง — ไม่ถูก override)
- console error 0 ทุกกรณี, page error 0
- ปุ่มทั้งสองอยู่ใน `.ui-map-view` (`insideMapView: true`) → scope ถูกต้อง ไม่รั่วไปแผนที่อื่น
- ไม่มี `!important`, ไม่แตะ `leaflet/dist/leaflet.css`, ไม่แตะ `network-map.tsx`
- เทสต์คลิกซูม: ที่ 1440 ปุ่มซูมเข้าคลิกได้และไม่ถูกบัง (`elementFromPoint` คืน anchor/ลูกของมัน) → พฤติกรรม Leaflet เดิมทำงาน

## Defect ที่เจอเพิ่ม (สำคัญ — ยังไม่แก้)

**D-ZOOM-1: ที่ 390×844 การ์ดตัวกรองทับปุ่มซูมทั้งสองปุ่ม**
- `.ui-map-filter-card` (`<details>` z-index 1, rect 324×510 ที่ (33,425)) ถูกวาดทับ `.leaflet-top.leaflet-left` (rect 58×102 ที่ (22,414)) — `elementFromPoint` ที่กลางปุ่มซูมคืน `H2` ภายในการ์ดตัวกรอง ไม่ใช่ปุ่ม
- ผล: บนมือถือผู้ใช้ **กดซูมไม่ได้เลย** (ทั้งก่อนและหลังขยาย touch target — ไม่ใช่ผลจากการแก้ 44px)
- สาเหตุเชิงโครงสร้าง: `.ui-map-view` มี `isolation:isolate; z-index:0` → สร้าง stacking context ของตัวเอง ทำให้ `z-index:1000` ของ `.leaflet-top` อยู่ใต้ sibling ที่มี `z-index:1`
- ต้องตัดสินเชิงดีไซน์ว่าจะย้ายปุ่มซูมไปมุมอื่นบนมือถือ หรือให้การ์ดตัวกรองไม่ทับมุมบนซ้าย → เปิดการ์ดแยกให้ hermes-ux-ui

## ไฟล์ในโฟลเดอร์นี้
- `before-measure.json` / `after-measure.json` — วัดก่อน/หลัง (sizes + overflow + console)
- `final-verify.json` — วัดหลังแก้แบบละเอียด (hit-test, focus, insideMapView, zoom click)
- `diag-mobile-sitefacility.png`, `diag-mobile-permissionout.png` — ภาพยืนยันการทับกันบนมือถือ
- `after-final-*.png` — ภาพหลังแก้ 4 กรณี
- `verify-leaflet-css.log` — ผล `npm run check:css` + `npm run typecheck`

## หมายเหตุสภาพแวดล้อม
ก่อนเริ่มวัด ระบบล่มทั้ง stack (PostgreSQL ไม่ทำงาน + dev server ตาย): จอยสตาร์ท PostgreSQL (`.data/pg17-portable`) และ `npm run dev` กลับมาเอง แล้ว mint session ใหม่ — ไม่มีการแก้ข้อมูลหรือไฟล์ tracked ของงานอื่น

*จอย*
