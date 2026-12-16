# Leaflet zoom บนมือถือ — ผลทดสอบโดยผู้แก้ (`t_8e0907a3`)

## สิ่งที่เปลี่ยน

ตัวเลือก A ใน `src/styles/ui.css` เท่านั้น: ที่ `max-width:600px` ของแผนที่ที่มีการ์ดตัวกรอง ย้ายกลุ่มซูมไปล่างซ้าย และให้แผนที่ครอบกริดทั้งแถวตัวกรองกับแถวสำรองของปุ่ม จึงคงตำแหน่งตัวกรองและ touch target เดิมไว้ได้แม้เนื้อหาในตัวกรองยาวขึ้น ไม่เพิ่ม `!important` และไม่เปลี่ยน JS หรือ MapLibre

## ผลวัดจริงบน Chromium + dev server เดิม

| Viewport | Route | Hit ก่อน: + / − | Hit หลัง: + / − | Zoom box หลัง (x, y, w, h) | Intersection กับการ์ด ก่อน → หลัง |
|---|---|---|---|---|---|
| 390×844 | `/site-facility` | `H2` / `LABEL.ui-field` | `SPAN` / `SPAN` | 32, 376, 48, 92 | 47×91 → 47×0 |
| 390×844 | `/permission-out` | `H2` / `SPAN.ui-field-label` | `SPAN` / `SPAN` | 32, 573, 48, 92 | 47×91 → 47×0 |
| 1440×900 | `/site-facility` | `SPAN` / `SPAN` | `SPAN` / `SPAN` | 304, 299, 48, 92 | 0×91 → 0×91 |
| 1440×900 | `/permission-out` | `SPAN` / `SPAN` | `SPAN` / `SPAN` | 304, 299, 48, 92 | 0×91 → 0×91 |

`SPAN` หลังแก้ไม่มี class และเป็นลูกของ `A.leaflet-control-zoom-in` / `A.leaflet-control-zoom-out` ตามลำดับ (semantic target ถูกตัวทั้งคู่) ปุ่มทั้งสอง 44×44 CSS px เท่ากันทุกกรณี ขอบปุ่มติดกันตาม Leaflet เดิม (gap 0px แต่ไม่ซ้อน) กรอบซูมอยู่ภายใน `.ui-map-view` ทุกกรณี และที่มือถือห่างจากขอบล่างแผนที่ 21px; focus outline 3px; console/page errors 0 ทั้งสี่กรณี

มือถือ: เมื่อเพิ่งเข้า route ตำแหน่งบนสุดของกลุ่มซูมคือ y=1019.78 จึงต้องเลื่อนหน้าไปถึงพื้นที่แผนที่ก่อนวัด hit-test ไม่ใช่ปุ่มที่ลอยค้างบน viewport หลังเลื่อน ปุ่มอยู่ใต้การ์ด 84.86px และ 133.02px ตามลำดับ กดซูมเข้าและออกได้ทั้งสองหน้า ไม่ทับเครดิตแผนที่หรือปุ่มขยาย/ออกจากแผนที่ขยายที่วัดได้ และปุ่มทั้งคู่ยังรับ hit เมื่อพับตัวกรองและเมื่อขยายแผนที่ บน `/permission-out` เมื่อเปิดทุกหัวข้อย่อย ตัวกรองสูง 1337.14px และเหลือช่องว่าง 23px ก่อนถึงกลุ่มซูมทั้งในโหมดปกติและขยายแผนที่

ขอบเขตหลักฐาน: ฐาน QA ที่ใช้ไม่แสดงไซต์หรือเส้นทางบนแผนที่ จึงยังไม่ยืนยันโหมดเปิดแผงรายละเอียดของจุด/เส้นทางที่เลือก ไม่พบการชนกับคอนโทรลอื่นในสถานะที่วัดจริง

## Scope และการทดสอบซ้ำ

- `git diff --name-only` ทั้ง workspace ยังมี 8 ไฟล์นอก scope ที่ปรากฏอยู่ก่อนเริ่ม ไม่ได้ล้าง/สเตจ/ย้อนงานอื่น; hash ของ diff นอก scope เปลี่ยนระหว่างรันใน workspace ร่วม จึงไม่อ้างว่า workspace ทั้งหมดคงเดิม ไฟล์ source ที่งานนี้แก้คือ `src/styles/ui.css` เท่านั้น โดยรักษา hunk 44px/focus จากงานเดิมไว้ `git diff --name-only` ไม่แสดงโฟลเดอร์หลักฐานใหม่เพราะหลักฐานยังเป็น untracked; ตรวจด้วย `git status --short --untracked-files=all -- src/styles/ui.css docs/evidence/fix-networkmap-zoom-access-20261211` แทนสำหรับโฟลเดอร์นี้
- ใช้สคริปต์เดิมของจอยเป็นฐาน; สำเนา `verify.mjs` เปลี่ยนโฟลเดอร์ output เพื่อไม่เขียนทับผลเดิม เพิ่ม rect/intersection และสถานะย่อย รัน `TOKEN_FILE=.data/qa-token-zoomfix.txt node docs/evidence/fix-networkmap-zoom-access-20261211/verify.mjs before` ก่อนแก้ (ตรวจพบ `reachable=false,false` บนมือถือทั้งสองหน้า) และคำสั่งเดียวกันต่อท้าย `after` หลังแก้ (exit 0)
- ใช้ `node .data/mint-qa-session.mjs --out .data/qa-token-zoomfix.txt --minutes 45` สำหรับ dev server เดิม (exit 0; token ไม่อยู่ในหลักฐาน) ไม่เปิด dev server ตัวที่สอง
- `npm run check:css`: exit 0; `560 files checked; 0 CSS quality violations; development-only legacy routes excluded (production 404)`
- `npm run typecheck`: exit 0; `node scripts/write-build-info.mjs --ensure` → `tsc --noEmit`
- `git diff --check -- src/styles/ui.css`: exit 0; คำสั่งตรวจบรรทัดที่เพิ่มไม่พบ `!important`

ผลดิบ: `before.json`, `after.json`; ภาพ PNG ก่อน/หลัง 8 รูป (2 routes × 2 viewports × 2 phases) อยู่ข้างรายงานนี้ ผลนี้เป็นการตรวจโดยผู้แก้ ไม่ใช่คำตัดสิน QA อิสระ

### ผล stdout ล่าสุดของ browser check

```text
1440x900 /site-facility | sizes=44x44,44x44 | reachable=true,true | insideMapView=true | overX=0 | err=0 | focus=3px | zoomClick={"clicked":true,"disabledBefore":[false,false],"disabledAfter":[false,false]}
  hits=SPAN.,SPAN. | zoom={"l":304,"t":299,"w":48,"h":92} | filterOverlap={"width":0,"height":91} | boxWithinMap=true | gap=0
  initialZoomY=299.31 | filterBottom=810.45 | clearBelowFilter=-511.14 | edgeInset=507 | overlaps=none
1440x900 /permission-out | sizes=44x44,44x44 | reachable=true,true | insideMapView=true | overX=0 | err=0 | focus=3px | zoomClick={"clicked":true,"disabledBefore":[false,false],"disabledAfter":[false,false]}
  hits=SPAN.,SPAN. | zoom={"l":304,"t":299,"w":48,"h":92} | filterOverlap={"width":0,"height":91} | boxWithinMap=true | gap=0
  initialZoomY=299.31 | filterBottom=762.3 | clearBelowFilter=-462.98 | edgeInset=507 | overlaps=none
390x844 /site-facility | sizes=44x44,44x44 | reachable=true,true | insideMapView=true | overX=0 | err=0 | focus=3px | zoomClick={"clicked":true,"disabledBefore":[false,false],"disabledAfter":[false,false]}
  hits=SPAN.,SPAN. | zoom={"l":32,"t":376,"w":48,"h":92} | filterOverlap={"width":47,"height":0} | boxWithinMap=true | gap=0
  initialZoomY=1019.78 | filterBottom=290.92 | clearBelowFilter=84.86 | edgeInset=21 | overlaps=none
  closed: hits=true,true | filterHeight=48.39 | clearBelowFilter=546.61 | mapScrollTop=0 | boxWithinMap=true | overlaps=none
  expandedMap: hits=true,true | filterHeight=510.14 | clearBelowFilter=23 | mapScrollTop=0 | boxWithinMap=true | overlaps=none
390x844 /permission-out | sizes=44x44,44x44 | reachable=true,true | insideMapView=true | overX=0 | err=0 | focus=3px | zoomClick={"clicked":true,"disabledBefore":[false,false],"disabledAfter":[false,false]}
  hits=SPAN.,SPAN. | zoom={"l":32,"t":573,"w":48,"h":92} | filterOverlap={"width":47,"height":0} | boxWithinMap=true | gap=0
  initialZoomY=1019.78 | filterBottom=439.77 | clearBelowFilter=133.02 | edgeInset=21 | overlaps=none
  closed: hits=true,true | filterHeight=48.39 | clearBelowFilter=546.61 | mapScrollTop=0 | boxWithinMap=true | overlaps=none
  nestedOpen: hits=true,true | filterHeight=1337.14 | clearBelowFilter=23 | mapScrollTop=0 | boxWithinMap=true | overlaps=none
  expandedMap: hits=true,true | filterHeight=1337.14 | clearBelowFilter=23 | mapScrollTop=0 | boxWithinMap=true | overlaps=none
WROTE docs/evidence/fix-networkmap-zoom-access-20261211/after.json
```
