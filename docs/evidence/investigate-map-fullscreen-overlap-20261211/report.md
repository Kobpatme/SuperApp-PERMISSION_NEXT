# `/buildings` — ปุ่มเต็มหน้าจอทับเครดิตแผนที่ (t_f7af3d02)

**ข้อสรุป:** ปุ่ม **เต็มหน้าจอของแอป** ทับแถบเครดิต MapLibre ที่เปิดอยู่ **84.328 × 22 CSS px (1,855.219 CSS px²)** ที่ 360×844, 390×844 และ 430×844 ทั้ง light/dark ไม่พบการทับที่ 768×900 หรือ 1440×900 ในเงื่อนไขที่วัด เกิดก่อนและหลังงานขยายปุ่ม MapLibre โดยตำแหน่งและขนาดของคู่ที่ชนกันไม่เปลี่ยนเลย

## ตาราง bounding box ก่อนขยายปุ่ม MapLibre

หน่วย CSS px จากมุมซ้ายบน viewport; tuple = `(x, y, width, height)`; เฉพาะสถานะเปิดเครดิตตามหลักฐานเดิม รันทั้งสองธีมแล้วได้ค่าเท่ากันทุกแถว ค่า current หลังขยายปุ่ม MapLibre เท่ากับ before ทุกช่องของตาราง

| Viewport | Fullscreen ของแอป | Attribution (`details`) | ส่วนทับจริง กว้าง × สูง (พื้นที่) | Safe-area ล่าง |
|---|---|---|---|---|
| 360×844 | (33, 725.344, 84.328, 42) | (31, 745.344, 298, 44) | 84.328 × 22 (1,855.219 px²) | 0 |
| 390×844 | (33, 725.344, 84.328, 42) | (31, 745.344, 328, 44) | 84.328 × 22 (1,855.219 px²) | 0 |
| 430×844 | (33, 725.344, 84.328, 42) | (31, 745.344, 368, 44) | 84.328 × 22 (1,855.219 px²) | 0 |
| 768×900 | (49, 825.984, 84.328, 42) | (255.750, 865.984, 450.250, 24) | ไม่ทับ (0 px²) | 0 |
| 1440×900 | (313, 761.688, 84.328, 42) | (927.750, 801.688, 450.250, 24) | ไม่ทับ (0 px²) | 0 |

ที่ 390×844 dark เมื่อยุบเครดิตผ่านปุ่ม `Toggle attribution` กล่องเหลือ `(335, 765.344, 24, 24)` และไม่ทับ; เมื่อเปิดคืน ค่าทับกลับมาเท่าเดิม ทดสอบ `elementFromPoint` ในส่วนที่ทับลิงก์ **MapLibre** และ **Google** แล้วเจอปุ่ม fullscreen ของแอปอยู่บนสุด จึงไม่ใช่แค่สีพื้นหลังบังข้อความ แต่บังการกดบางส่วนจริง

## สาเหตุและผู้เป็นเจ้าของตำแหน่ง

- [`longdo-map-canvas.tsx:227–244`](../../../src/features/buildings/map/longdo-map-canvas.tsx#L227) สร้างปุ่ม `.building-longdo-fullscreen` ตอน map ready และเรียก Fullscreen API บน `.building-longdo-map` ปุ่มเป็น sibling ของ `.building-longdo-map-canvas` ไม่ใช่ `button.maplibregl-ctrl-fullscreen` ของ vendor ซึ่งอยู่มุม **บนขวา** ในรอบที่วัด
- [`building-map.css:5–6,49,102`](../../../src/features/buildings/map/building-map.css#L49): wrapper `.building-longdo-map` เป็น containing block (`position:relative; overflow:hidden; z-index:auto`) ปุ่มแอป `position:absolute; z-index:3`; กฎท้ายไฟล์ตั้ง `top/right:auto; left:12px; bottom:32px` ที่ทุกความกว้าง `display:flex` ของปุ่มจัดเนื้อหาในปุ่มเท่านั้น ไม่ได้จัดช่องว่างจากเครดิต ตัว host `.building-longdo-map-canvas.maplibregl-map` วัดจริงเป็น `position:relative; z-index:auto` เพราะกฎ vendor `.maplibregl-map` เข้ามาทับ `position:absolute` ของแอป แต่ขอบ host ยังตรงกับ wrapper ในชุดวัด
- เครดิตเป็น `details.maplibregl-ctrl-attrib` ภายใต้ `.maplibregl-ctrl-bottom-right` ที่ vendor ตั้ง `position:absolute; bottom:0; right:0; z-index:2` ไม่ได้ร่วม layout กับปุ่มแอป ตัวเครดิต compact มี margin 10 px และในสถานะเปิดแสดงบรรทัดละ 20 px; กล่องสูง 44 px เมื่อขึ้นสองบรรทัดที่ 360–430 จึงขึ้นมาถึง 54 px เหนือขอบแผนที่ ปุ่มจบที่ 32 px เหนือขอบแผนที่ ผลคือทับแนวตั้ง 22 px และแถบกว้างไปถึงด้านซ้าย ที่ 768/desktop เครดิตเหลือ 24 px แถวเดียวและเริ่มทางขวาของปุ่ม จึงไม่มี intersection แม้ช่วงแนวตั้งยังซ้อน 2 px
- ลำดับซ้อนอยู่ใน context ของ `.permission-workspace { position:relative; z-index:0; isolation:isolate }` ([`permission-buildings.css:2`](../../../src/app/(platform)/buildings/permission-buildings.css#L2)); app button `3` วาดเหนือ vendor corner `2` การสลับ z-index จะเปลี่ยนว่าอะไรบังอะไร แต่ไม่แก้การทับ พื้นที่ scale อยู่มุมล่างซ้ายและขอบบนของ scale ชิดขอบล่างปุ่ม (gap 0 px) จึงควรเป็นข้อจำกัดของทางแก้ด้วย
- ค่าที่วัดจาก computed `env(safe-area-inset-bottom, 0px)` เป็น `0px` ทั้งหมดใน Chromium desktop/mobile emulation; หน้าใช้ `width=device-width, initial-scale=1` ไม่พบ `viewport-fit=cover` ใน meta ที่วัดได้ ผลนี้ไม่ใช่การรับรองบน iOS ที่มี home indicator และไม่ใช่หลักฐานว่า safe area เป็นสาเหตุ

## ข้อเสนอให้ Developer — การ์ดแยก `t_b4e7cf78`

1. ผูกตำแหน่งปุ่มกับพื้นที่จริงที่ต้องเว้นด้านล่างของแผนที่ ไม่เดาจาก breakpoint และไม่แก้ vendor corner: ใน `LongdoMapCanvas` สังเกตการขยาย/ยุบและ resize ของ vendor attribution/scale หลัง ready (เช่น `ResizeObserver` กับ host และคอนโทรล; รับมือ vendor สร้าง node ใหม่และ cleanup เมื่อ unmount) แล้วส่งค่า reserve เข้า CSS custom property บน wrapper ปรับเฉพาะเมื่อกล่องด้านล่างเข้ามาในแนวคอลัมน์ของปุ่ม; ถ้าไม่ชนให้รักษาตำแหน่ง desktop/tablet เดิม ใช้ `building-map.css` กับ hook modifier/selector ที่จำกัด route `/buildings` ผ่าน wrapper ใน `buildings-workspace.tsx:304–306` เพื่อไม่กระทบ `/buildings/map` หรือ Location Picker ซึ่งแชร์คอมโพเนนต์
2. ใช้ gap 8 px สำหรับแถวที่ต้องเว้น: ตัวอย่าง 390×844 เปิดเครดิตแล้ว `map.bottom − attrib.top = 54px` จึงต้องตั้ง `bottom` อย่างน้อย **62 px** ในกรณีนั้น ไม่ใช่ hard-code 62 px ทุกจอ/ทุกสภาพ วัดจากขอบบนของคอนโทรลที่กินแนวเดียวกันจริง; ถ้า layout แบบ edge-to-edge ต้องเผื่อ `env(safe-area-inset-bottom, 0px)` ที่ขอบติด viewport หนึ่งครั้ง ไม่บวกซ้ำถ้า shell/parent เผื่อให้แล้ว
3. ตัว app button ปัจจุบัน **84.328×42** ไม่ถึงเป้าในแกนสูง: กฎ `min-height:42px!important` ที่ `building-map.css:49` ชนะกฎทั่วไป จึงต้องกำหนด min inline/block size ของปุ่มแอปจาก `--size-control-touch` ให้ ≥44×44 โดยคงกฎ MapLibre 44×44 ชุดเดิมไว้ ไม่ซ่อนเครดิตและไม่เปลี่ยน behavior ของปุ่ม fullscreen
4. ส่งต่อ QA ให้ตรวจ `intersection=0`, gap ตามสเปกในกรณีที่ต้องเว้น, กด/Tab เข้าถึงเครดิตและปุ่มได้, touch target ≥44×44, ไม่มีการทับ scale/คอนโทรลอื่นหรือ clipping เมื่อพื้นที่เตี้ย ทดสอบเครดิตเปิด/ปิดและข้อความหลายบรรทัด, เข้า/ออก fullscreen, 360/390/430/768/1440 ทั้ง light/dark และอุปกรณ์ขอบจอจริงถ้ามี

## วิธีวัดและหลักฐาน

- HEAD ตอนตรวจ `7cad07c`; `git diff 78a263f 7cad07c -- src/features/buildings/map/building-map.css` แสดงกฎขยาย vendor 3 selectors เท่านั้น ไม่มีการแก้ตำแหน่งปุ่มแอป/เครดิต
- เปิด authenticated localhost `/buildings` ผ่าน Browser Use + saved login; รอ Longdo SDK/renderer พร้อม วัดด้วย `getBoundingClientRect`, `getComputedStyle`, `elementsFromPoint`, CDP device metrics (DPR 1, เปิด touch emulation ที่ 360–430); สลับธีมเฉพาะ DOM และตรวจค่าที่อ่านกลับ วัด before โดยปิด 3 selectors ที่พบใน diff ชั่วคราวผ่าน CSSOM แล้วคืนทันที (`finally`); ไม่แก้ไฟล์โค้ด ตรวจว่า zoom width 29→44 จริง ขณะที่ bbox ของแอป/เครดิตเท่าเดิมทุกเคส
- เทียบ [before dark](../fix-map-control-touch-target-20261211/before-390x844-dark.png) กับ [after dark](../fix-map-control-touch-target-20261211/after-390x844-dark.png): ขอบปุ่มและส่วนที่บังเครดิตเหมือนกัน มีการเปลี่ยนขนาดกลุ่มปุ่ม vendor ด้านบน/ซ้ายเท่านั้นในการปรับ touch target; DOM ที่เก็บใน `before.json`/`after.json` ให้ตำแหน่งปุ่มและลิงก์เครดิตทั้ง 7 ตรงกับผลวัดสดทั้ง 8 เคสที่มีใน archive (max relative delta 0 px)
- [geometry.json](geometry.json): ผล CDP 20 แถว (5 viewport × 2 theme × 2 phase), ก่อน/หลังและ archive reconciliation; [state-and-css.json](state-and-css.json): ยุบ/เปิดเครดิตด้วยการคลิกจริง และกฎ CSS ของลำดับซ้อน วัดบน Chromium ไม่ใช่การรับรอง QA อิสระ
- คำสั่งตรวจ repo: `pwd`, `git status --short`, `git log -5 --oneline`, `git ls-files '*map*touch*' '*buildings*map*'`, `git show 7cad07c --stat`, `command -v browse`, `netstat -ano -p TCP | rg 'LISTENING'`, `git diff 78a263f 7cad07c -- src/features/buildings/map/building-map.css`, `git diff --name-only -- src/features/buildings/map`, `curl -sSI --max-time 12 https://api.longdo.com/map3/js/maplibre-gl.css`, `git log -2 --oneline`, `git status --short -- src/features/buildings/map 'src/app/(platform)/buildings' docs/evidence/investigate-map-fullscreen-overlap-20261211`, `git diff --check -- src/features/buildings/map 'src/app/(platform)/buildings'`. การลอง inline `node -e` ถูก runtime ปฏิเสธก่อนรัน จึงอ่าน JSON ด้วย Python ใน Browser Use แทน ไม่รัน ship gate เนื่องจากเป็นงานตรวจและไม่มี code diff
