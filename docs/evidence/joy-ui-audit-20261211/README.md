# Joy UI audit — 7 โมดูล (measurement pass)

**เมื่อ:** 2026-12-11 01:05–01:20 (Asia/Bangkok)
**เครื่องมือ:** Playwright (repo) + mint session `.data/mint-qa-session.mjs` → `.data/joy-token-audit.txt` (75 นาที)
**สคริปต์:** `.data/joy-ui-kit.mjs` (คัดลอก: `joy-ui-kit.mjs` ในโฟลเดอร์นี้)
**ข้อมูลดิบ:** `joy-ui-audit.json` (7 route × 2 viewport), ภาพ screencopy 14 ไฟล์

## เกณฑ์ที่วัด
- ความสูง control ≥ 40px (desktop) / ≥ 44px (mobile)
- ระยะห่างปุ่มข้างกัน ≥ 8px
- ไม่ล้นแนวนอน (scrollWidth − clientWidth ≤ 1)
- console/page error 0

## ผลรวม

| route | 1440x900 | 390x844 | หมายเหตุ |
|---|---|---|---|
| /work | ctl 13, minH 44, gap 8, over 0, err 0 | ctl 5, minH 44, gap 8, over 0, err 0 | ผ่าน |
| /car-booking | ctl 26, minH 44, **gap 4**, over 0, err 0 | ctl 18, minH 44, **gap 4**, over 0, err 0 | `.cb-tablist` แท็บ 5 ปุ่มห่าง 4px → เปิดการ์ด t_0bdba3e1 |
| /duct-rental | ctl 23, minH 44, **gap 0**, over 0, err 0 | ctl 15, minH 44, gap 8, over 0, err 0 | gap 0 อยู่ใน `.metricGrid` (แถบ KPI แบบ segmented มีเส้นขอบคั่นทุกช่อง = ดีไซน์ ไม่ใช่ปุ่มชิดกันหลุดกรอบ) → รายงานให้ MaxWell ตัดสิน ไม่เปิดการ์ด |
| /site-facility | ctl 31, **minH 22**, gap 8, over 0, err 0 | ctl 23, **minH 22**, gap 8, over 0, err 0 | `<summary>` ของ disclosure 2 ตัวสูง 22px ("ความคิดเห็นใหม่ 0", "รายงาน OPEX ตามกลุ่ม") → ต่ำกว่าเกณฑ์ 44px แต่เป็นหัวข้อพับ ไม่ใช่ปุ่มคำสั่ง; รายงานให้ตัดสิน |
| /admin | ctl 14, minH 44, gap 8, over 0, err 0 | ctl 6, minH 44, gap 8, over 0, err 0 | ผ่าน |
| /notifications | ctl 13, minH 44, gap 8, over 0, err 0 | ctl 5, minH 44, gap 8, over 0, err 0 | ผ่าน |
| /permission-out (PEA/UFM) | ctl 31, minH 44, gap 8, over 0, err 0 | ctl 23, minH 44, gap 8, over 0, err 0 | ผ่าน |

## หมายเหตุ
- รอบนี้ **ไม่ได้ทดสอบ flow ที่เขียนข้อมูล** (สร้าง/แก้/ลบ/อนุมัติ) — ต้องได้อนุมัติจาก MaxWell ก่อน
- หน้าที่มี popup/dialog ต้องเปิดทีละตัว (รอบนี้วัดเฉพาะสถานะตั้งต้นของแต่ละหน้า)
- ปุ่มแผนที่ MapLibre บน /buildings (zoom/geolocate/compass) วัดได้ 29×29px ที่มือถือ — third-party widget, ยังไม่แก้
- QA cards ของโมดูลเดียวกันที่ยังรันอยู่จะวัดซ้ำ; ตัวเลขของจอยรันซ้ำได้ด้วยคำสั่งในหัวไฟล์

*จอย, 2026-12-11*
