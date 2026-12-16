# สเปกตำแหน่งซูม NetworkMap บนมือถือ

**การ์ด `t_21fe6545` · ขอบเขต `/site-facility` และ `/permission-out` · สเปกเท่านั้น**

## คำตัดสิน

ที่ **≤650 CSS px** ให้แสดงปุ่ม **ซูมเข้า (+)** และ **ซูมออก (−)** แนวนอนในแถวเครื่องมือเฉพาะ **ใต้หัวแผนที่และเหนือกรอบแผนที่** ใน normal flow ไม่วางทับ canvas หรือแผงตัวกรอง ผู้ใช้ที่เลื่อนมาถึงแผนที่จึงซูมได้ทันทีโดยไม่ต้องย่อแผงหรือเลื่อนไปท้ายแผนที่ และตำแหน่งไม่ขึ้นกับความสูงของตัวกรอง ที่ **>650 px** คงกลุ่ม Leaflet ที่มุมบนซ้ายและการเรียงแนวตั้งเดิม สเปกนี้ปรับเฉพาะข้อกำหนดตำแหน่งมือถือจาก [สเปกขนาดเดิม](network-map-leaflet-zoom-touch-target.md) ไม่เปลี่ยนเกณฑ์ 44×44 px

## AC1 — ทางเลือกและระยะห่าง

ตัวเลขในตารางเป็น CSS px วัดจากขอบกล่อง (ระยะสั้นที่สุดระหว่างสอง rect เมื่อระบุเป็นระยะรวม) ที่ viewport 390×844; ค่าแบบจำลองระบุแยกจากการวัดจริง ให้รักษาระยะจากปุ่มขยายและเครดิต **อย่างน้อย 8 px** และห้าม intersection กับทั้งสองเมื่อแสดง

| ทางเลือก | เป้าสัมผัสและระยะห่าง | ข้อดี | ข้อเสีย/คำตัดสิน |
|---|---|---|---|
| A. ย้ายกลุ่มแนวตั้งไปมุมขวาล่างของ canvas เฉพาะมือถือ | 44×44 ต่อปุ่ม กล่องรวม 48×92; จากเครดิตเดิมที่ `y=1114.98` ถ้ายกกลุ่มขึ้น 8 px เหนือเครดิต ขอบบนจะอยู่ที่ `y=1014.98` (นอก viewport แรก 170.98 px) และอยู่ต่ำกว่าขอบล่างปุ่มขยาย (`318.78`) จึงไม่ชนปุ่มขยาย แต่ต้องสงวนระยะจากเครดิตตามความสูงจริงเมื่อเครดิตขึ้นบรรทัดใหม่ | คง Leaflet control ชุดเดิมและไม่แทรกแถวใหม่ | มุมล่างของ **canvas** ไม่ใช่มุมล่างของ **viewport**; แม้ไม่ชนก็ต้องเลื่อน ส่วนการลอยกลุ่มไว้ที่ก้น viewport ขณะที่แผงเปิดจะยังเสี่ยงทับแผง ไม่เลือก |
| B. ย่อ/พับแผงตัวกรอง แต่คงซูมบนซ้าย | คง 44×44 ได้; baseline `/site-facility` ห่างปุ่มขยาย 158.70 และเครดิต 611.09 แต่ไม่ได้ช่วย hit area ของซูม แม้ย่อเป็น summary ที่สูง 48.39 px (วัดในโหมดขยาย) ถ้าใช้ความสูงนั้นที่ `y=424.78` กับตำแหน่งเดิม ยังทับกลุ่ม ≈2,274.33 px² (คำนวณ) | เห็น canvas มากขึ้นเมื่อพับ | แค่พับยังไม่พอ ต้องย้าย summary/จัดแถวใหม่ และการบังคับพับเพิ่มขั้นตอนให้คนกรองข้อมูล ไม่เลือก |
| **C. แถวซูมในเครื่องมือแผนที่ (เลือก)** | **44×44** ต่อปุ่ม, ช่องว่างระหว่างปุ่ม **8**; prototype วัดห่างปุ่มขยาย **122.80**, เครดิต **718.12** และแผง **24** ในโหมดปกติทั้งสองหน้า | ปุ่มอยู่เหนือแผงทั้งตอนพับ/เปิดและโหมดขยาย; ไม่ต้องย้ายหรือซ่อนเครดิต; ไม่พึ่ง z-index หรือความสูงของเนื้อหา | เพิ่มพื้นที่แนวตั้ง **60 px** ที่ 390×844 ใน prototype; ผูกปุ่มเข้ากับสถานะของ Leaflet และดูแลให้เหลือเพียงชุดเดียวที่ใช้งานได้ต่อ breakpoint |

## AC2 — พิสูจน์ตำแหน่งที่ 390×844

พิกัด `(x, y, กว้าง, สูง)` จาก `getBoundingClientRect()` ที่ `scrollY=0` เว้นแต่มีระบุอย่างอื่น

- **ฐานของจอย** ([Joy Playwright JSON](../evidence/fix-networkmap-zoom-touch-20261211/joy-review-zoom.json)): filter `(33, 424.78, 324, 510.14)` มีขอบขวา `357` และขอบล่าง `934.92`; ซูม `(32, 423.78, 48, 92)` ทับ `47×91 = 4,277 px²` ทั้งสองหน้า ขณะที่ปุ่มจำลอง 30 px ยังทับ `2,112 px²`. กึ่งกลางถูกหัวข้อ/ฟิลด์บัง, คลิก timeout; desktop 1440×900 ทับ `0` และซูม `6→7→6`.
- **พื้นที่ปลอดภัยใน viewport ฐาน:** ช่วงเหนือแผงคือ `y < 424.78` แต่จาก top canvas `412.78` เหลือใน canvas เพียง **12 px**; ด้านข้างแผงถึงขอบ viewport เหลือ **33 px ต่อข้าง (<44 px)**; ตั้งแต่ `y=424.78` ถึงขอบล่าง viewport มีแผงกินแนวกลางต่ออีก **419.22 px** โดยยังไม่สิ้นสุดในจอ จึงไม่มีช่องพอวางปุ่มที่ขอบข้างหรือใต้แผงใน viewport แรก วิธีที่เลือกสร้างพื้นที่ใหม่ด้วยแถวใน normal flow ไม่ใช่ยกกลุ่มขึ้นทับแผงเดิม
- **วัด prototype บนหน้า dev จริง:** แทรกแถวก่อน frame ชั่วคราวใน browser; canvas เดิม `(21, 412.78, 348, 720)` เลื่อนไป `(21, 472.78, 348, 720)` จึงต้องเทียบกับ **filter หลัง layout ขยับ** ไม่ใช่เอา rect เก่ามาซ้อนกับปุ่มใหม่ ตัวปุ่มอยู่ใน viewport แรกทั้งสองปุ่ม โดยไม่ได้เลื่อนหน้า

| สิ่งที่วัดใน prototype โหมดปกติ | `/site-facility` | `/permission-out` |
|---|---:|---:|
| Filter หลังแทรกแถว | `(33,484.78,324,510.14)` | `(33,484.78,324,461.98)` |
| กลุ่มปุ่ม | `(29,416.78,96,44)` | เหมือนกัน |
| ซูมเข้า / ซูมออก | `(29,416.78,44,44)` / `(81,416.78,44,44)` | เหมือนกัน |
| Center hit ที่ `(51,438.78)` / `(103,438.78)` | `A` ตัวปุ่มจริงทั้งสอง | `A` ตัวปุ่มจริงทั้งสอง |
| ระยะถึงแผง / intersection | `484.78−460.78 = 24` / `0 px²` | `24` / `0 px²` |
| ปุ่มขยาย / เครดิต | `(199,274.78,183,44)` / `(199.92,1174.98,168.08,16.8)` | เหมือนกัน |
| ระยะถึงปุ่มขยาย / เครดิต | `122.80` / `718.12` | เหมือนกัน (เครดิตอยู่นอก viewport แรก แต่ยังอยู่ท้าย canvas) |
| ล้นแนวนอน | `0 px` | `0 px` |
| คลิกแบบควบคุม (tile request ถูก abort หลังรอ fallback, reduced motion) | `6→7→6` | `6→7→6` |

ที่ 390×844 ในโหมดขยายแผนที่ แผงเปิด/พับมี intersection `0`; hit ตรงตัวปุ่มทั้งสอง, ปุ่ม `44×44`, overflow `0`; ระยะถึงปุ่มขยาย **74.97 / 97.84** และถึงเครดิต **632.66 / 632.66** (`/site-facility` / `/permission-out`) ค่าจาก JSON รอบปกติ ที่ 360×800 และ 650×844 prototype มี geometry/hit/overflow ตรงเกณฑ์เดียวกันทั้งสอง route; 651×844 และ 1440×900 วัด control เดิม (`44×44`, intersection/overflow `0`) โดย Leaflet คืน `SPAN` ที่เป็น glyph ลูกของ anchor จึงนับว่า anchor รับ pointer แต่ **ไม่ใช่** ผล strict equality แบบมือถือ

### แยกข้อมูลคนละ baseline

ระหว่างวัดมี draft นอก scope ใน `src/styles/ui.css` จัดกลุ่มเดิมลงล่างซ้ายที่ ≤600 px. เข้าเงื่อนไขนี้ `/permission-out` ที่ 390×844 วัดได้ `(32,1019.78,48,92)`; ทั้งคู่ในรอบควบคุมมี intersection `0` แต่ hit กลางได้ `null` เพราะปุ่มอยู่นอก viewport แรก ไม่เท่ากับแก้ defect สำหรับผู้ใช้แล้ว ภาพ `current-*` คือภาพก่อนแทรกแถวที่ถ่ายระหว่างรันนั้น ไม่ใช่การอ้างว่า baseline ของทั้งสองหน้าไม่เปลี่ยน และ filter `/permission-out` ปัจจุบันสูง 461.98 px ต่างจากหลักฐานจอย (510.14 px) แยกตัวเลขไว้ตามที่วัดจริง รอบที่ไม่ควบคุม tile ได้ค่า zoom ไม่สม่ำเสมอในสองกรณี (`/permission-out` 390: `6→7→5`; `/site-facility` 360: `6→6→5`); ไม่ใช้รอบดังกล่าวยืนยันความคงที่ของ zoom lifecycle

## AC3 — จุดแก้สำหรับงาน implementation (การ์ดนี้ไม่แก้)

| จุดที่ตรวจแล้ว | การเปลี่ยนที่สเปกกำหนด |
|---|---|
| `src/components/map-workspace/network-map.tsx:27–35,51–53` — lifecycle ของ map ref, `L.control.zoom`, attribution | คง map instance/API และ desktop control เดิม ให้แถวมือถือเรียก `mapRef.current.zoomIn()` / `.zoomOut()` ผ่านปุ่มจริง `type="button"` และผูกสถานะ `disabled` กับ instance ที่ใช้งานอยู่ (init/unmount และ `zoomend`/`zoomlevelschange`); unsubscribe เมื่อ map ถูกสร้างใหม่ รวมกรณีเปลี่ยน basemap/ธีม อย่าใช้ MutationObserver ย้าย DOM ของ Leaflet เป็นโค้ดจริง — ใช้เฉพาะ probe ทดสอบ |
| `src/components/map-workspace/network-map.tsx:55–62` — `.ui-map-toolbar`, `.ui-map-heading`, `.ui-map-frame` | แทรก `.ui-map-zoom-strip` ใน `.ui-map-surface` หลัง heading ก่อน frame; อย่า portal ไปกับ `toolbarTarget` รักษาตำแหน่งเดียวกันเมื่อ `.ui-map-expanded` ทำงาน. ใช้กลุ่มชื่อ `ซูมแผนที่` และชื่อปุ่ม `ซูมเข้า`/`ซูมออก`; Tab ซูมเข้า → ซูมออกตาม DOM. คง `พอดีจอ`, `ขยายแผนที่`, Escape และพฤติกรรมแผงเดิม |
| `src/styles/ui.css:612–628,644–663,671–679` — surface/heading/frame, โหมดขยาย, attribution, Leaflet size/focus และ mobile draft ที่พบ | เพิ่มกฎ `(max-width: 650px)` scope เฉพาะ `.ui-map-surface` ที่ NetworkMap สร้าง (เพิ่ม marker class ให้จำเพาะได้) สลับด้วย `display:none` เพื่อไม่ให้ชุดที่ซ่อนรับ pointer/Tab/AT. ขนาดปุ่มอย่างน้อย `--size-control-touch` ทั้งสองแกน, gap `--space-2` (8px), padding block 4px / inline 8px จากสเกลเดิม, focus token เดิม, ไอคอนตกแต่ง `aria-hidden`/`pointer-events:none` เพื่อให้ center hit ได้ตัวปุ่ม. คงกฎ attribution และ desktop placement; ประสานเจ้าของ draft ≤600 ก่อนแก้ อย่าปล่อยกฎสองชุดครอบตำแหน่งเดียวกัน |
| `src/modules/site-facility/workspace.tsx:58–59`; `src/modules/permission-out/workspace.tsx:102` | ใช้ NetworkMap ชุดเดียวกัน; ไม่ต้องแก้ราย route หรือเงื่อนไข `(canRun||result)` แถวซูมยังมีเมื่อไม่มีแผง ให้ตรวจทั้งสิทธิ์ที่มีแผงและไม่มีกับ QA fixture |
| `src/app/(platform)/buildings/buildings-workspace.tsx:8,306`; `src/features/buildings/map/longdo-map-canvas.tsx:6,51` | `/buildings` ใช้ `LongdoMapCanvas` ไม่ได้ใช้ NetworkMap/Leaflet ชุดนี้ ห้ามนำกฎไปใช้กับ `.maplibregl-*` หรือแก้ fullscreen/attribution ของอาคารในงานนี้ |

ใช้ token เดิมเท่านั้น **ห้ามแตะ `src/styles/tokens.css`**; ไม่เปลี่ยน gesture, wheel zoom, zoom limits, แหล่งแผนที่, attribution, ตรรกะตัวกรอง หรือ permissions. ตอน map ยังไม่พร้อมหรือซูมถึงขอบเขต ปุ่ม disabled ไม่ยุบกล่อง; เมื่อ tile ล้มแต่ instance ยังอยู่ ปุ่มยังใช้ได้. คง focus ที่มองเห็นได้ทั้งธีม; เมื่อ resize แล้วปุ่มที่มี focus ถูกซ่อน ให้ย้าย focus ไปปุ่มของอีกชุดในทิศเดียวกัน (ถ้าพร้อมใช้งาน) หรือ map region โดยไม่แย่ง focus ผู้ใช้ที่อยู่นอกกลุ่ม ไม่ต้องเพิ่ม animation

## AC4 — วิธีวัดและเกณฑ์งานแก้

1. ใช้ Chromium/Playwright บน fixture local เปิดทั้งสอง route รอ `document.fonts.ready` และ map/control พร้อม; เก็บ route, viewport, theme, scroll และสถานะ filter/expand. เริ่มที่ `scrollY=0` สำหรับ 390×844 **ก่อน** `locator.click()` (Playwright อาจเลื่อนให้อัตโนมัติ). วัดอีกครั้งเมื่อเปิด/พับแผง, เข้า/ออก expand, ข้อความ/ตัวกรองยาวขึ้น, ไม่มีแผง, และเปลี่ยนธีม/แผนที่พื้นหลัง. ขนาดอ้างอิง 360×800, 390×844, 430×932, 650×844, 651×844, 1440×900; ตรวจสว่าง/มืด และ mobile device มี touch; รอบหลักฐานสเปกยังไม่ได้วัดทุก combination เหล่านี้
2. ใช้สูตรด้านล่างใน `page.evaluate` โดย selector จริงของงานแก้คือ `.ui-map-zoom-strip`; สำหรับ prototype เปลี่ยนเป็น `.spec-zoom-band` (ใช้ `.leaflet-control-zoom` เป็นกล่องด้านในของ strip) ตรวจ `hits === true` ทั้งสองปุ่ม (ไม่ใช้ `contains` แทน) เฉพาะชุดมือถือ ส่วน desktop ตรวจ `hit?.closest('a') === button` เพื่อคง glyph ของ Leaflet. ขอบทั้งสองปุ่มต้องอยู่ใน viewport ที่จุดเริ่มต้นที่กำหนด, ขนาด ≥44×44, group/ทุกปุ่ม intersection `0`, gap ≥8 กับปุ่มขยายและเครดิตที่แสดง, overflow ≤1 px; เมื่อไม่มี filter ให้รายงาน N/A ไม่ใช่ปลอม rect, เมื่อไม่แสดงเครดิต (เช่น basemap บางกรณี) ให้ระบุ N/A

```js
const strip = document.querySelector('.ui-map-zoom-strip');
const buttons = [...strip.querySelectorAll('button')];
const filter = document.querySelector('.ui-map-filter-card');
const rect = el => el?.getBoundingClientRect();
const area = (a, b) => !b ? null :
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const gap = (a, b) => !b ? null : Math.hypot(
  Math.max(0, a.left - b.right, b.left - a.right),
  Math.max(0, a.top - b.bottom, b.top - a.bottom));
const a = rect(strip); // strip ควรครอบเฉพาะกลุ่มปุ่ม หรือวัด wrapper กลุ่มจริงแยกจากแถวเต็มความกว้าง
const fullscreen = [...document.querySelectorAll('.ui-map-toolbar button[aria-pressed]')]
  .find(el => /^(ขยายแผนที่|ออกจากแผนที่ขยาย)$/.test(el.textContent.trim()));
const credit = document.querySelector('.ui-map-view .leaflet-control-attribution');
const root = document.documentElement;
console.log({ group: a.toJSON(), filter: rect(filter)?.toJSON(),
  filterOverlap: area(a, rect(filter)), fullscreenGap: gap(a, rect(fullscreen)),
  attributionGap: gap(a, rect(credit)), overflow: root.scrollWidth - root.clientWidth,
  buttons: buttons.map(button => {
    const r = rect(button), x = r.x + r.width / 2, y = r.y + r.height / 2;
    return { rect: r.toJSON(), x, y, hits: document.elementFromPoint(x, y) === button,
      inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      filterOverlap: area(r, rect(filter)) };
  }) });
```

3. คลิก/แตะโดย **ไม่ใช้ `force`**; รอ `zoomend` จาก map instance เดียวกัน เทียบ `z → z+1 → z` (ไม่เริ่มที่ min/max). ทดสอบที่ min/max ว่าปิดการใช้งานเฉพาะปุ่มทิศที่ตัน; Tab/Shift+Tab และ Enter/Space บนปุ่มมือถือ, focus ring ไม่ถูกบัง, ไม่มี duplicate ที่ซ่อน, pan/wheel และการกด filter/ปุ่มขยาย/เครดิตยังใช้ได้. ตรวจเครดิตหลังเลื่อนถึงขอบแผนที่ด้วย ไม่สรุปว่าอ่านได้จริงจาก rect ที่อยู่นอก viewport อย่างเดียว

## AC5 — หลักฐานและขอบเขต

- [ภาพปัจจุบัน Site Facility](../evidence/map-mobile-control-placement-20261211/current-site-facility-390x844.png) · [ภาพปัจจุบัน Permission Out](../evidence/map-mobile-control-placement-20261211/current-permission-out-390x844.png) · [ภาพ prototype Site Facility](../evidence/map-mobile-control-placement-20261211/prototype-site-facility-390x844.png) · [ภาพ prototype Permission Out](../evidence/map-mobile-control-placement-20261211/prototype-permission-out-390x844.png)
- [ข้อมูล rect / hit รอบจริง](../evidence/map-mobile-control-placement-20261211/placement-measure.json) · [ข้อมูลคลิกแบบควบคุม](../evidence/map-mobile-control-placement-20261211/placement-controlled-click.json). Prototype ทดลองย้าย anchor ที่ Leaflet สร้างใน browser ชั่วคราวเพื่อรักษา listener จริง; หลักฐานนี้ไม่ใช่งาน implementation หรือการรับรอง QA
- งานนี้เพิ่มเฉพาะสเปกและหลักฐานด้านบนใน repo โดยไม่ stage/reset/แก้ source. `git diff --name-only` แบบทั้ง working tree ยังมีไฟล์ที่แก้ค้างจากงานอื่น (`src/**` มีตั้งแต่ก่อนเริ่ม) และตรวจพบ concurrent edits ใน `src/styles/ui.css` กับ `src/features/buildings/map/building-map.css`; ดังนั้น **AC5 แบบทั้ง tree ยังไม่ตรง** แม้ไม่มีการแก้ source จากงานนี้ ให้ตรวจไฟล์ใหม่ประกอบด้วย `git status --short --untracked-files=all -- docs/design/network-map-leaflet-zoom-mobile-placement.md docs/evidence/map-mobile-control-placement-20261211` (ไฟล์ใหม่ยังไม่ปรากฏใน plain `git diff`). ไม่ล้างงานของคนอื่นเพื่อให้คำสั่งดูเขียว

### ผลตรวจของผู้ทำสเปก (ไม่ใช่ผล QA)

- `npm run verify` (timeout 600 วินาที): รอบแรก exit **1**, fail 2 assertion ใน `src/app/(platform)/admin/unlock-user-lockout-action.test.ts` (ไม่มี diff ของไฟล์นี้); รอบสอง exit **0** โดยงานสเปกไม่ได้แก้ source ระหว่างรัน รอบสอง Vitest **7,653 ผ่าน / 5 ข้าม**, lint 0 errors มี warnings, typecheck ผ่าน, fixture privilege inventory ผ่าน 5 ข้อ (ไม่มี DB connection) ไม่มีข้อสรุปเรื่อง root cause ของความต่างระหว่างสองรอบ
- คำสั่งตรวจ repo ที่รัน: `git status --short`, `git diff --name-only`, `git diff --cached --name-only`, `git rev-parse --short HEAD` (`7cad07c`), `git show -s --format='%h %s' HEAD`, `git diff -- src/styles/ui.css src/features/buildings/map/building-map.css`, `git diff --name-only -- 'src/app/(platform)/admin/unlock-user-lockout-action.test.ts'`, `git status --short --untracked-files=all -- docs/design/network-map-leaflet-zoom-mobile-placement.md docs/evidence/map-mobile-control-placement-20261211`; ใช้ `git diff -z --name-only | xargs -0 sha256sum` ก่อน และ `sha256sum -c` หลังเพื่อแยก concurrent edit ออกจากไฟล์ส่งมอบ. `git check-ignore .data/qa-token-zoom.txt` ยืนยันว่า fixture session อยู่ใน path ที่ ignore; `curl` กับ `/login` ของ `127.0.0.1:3000` คืน HTTP 200 ในการตรวจบริการ local
- คำสั่งวัด: `node <profile-scratch>/t_21fe6545-probe.cjs` (รอบแรกใช้ path ผิด; รอบลองใหม่เจอ remount ระหว่างคลิก; รอบที่เก็บจริง exit 0), `node <profile-scratch>/t_21fe6545-probe.cjs --controlled` (exit 0), `node <profile-scratch>/t_21fe6545-summarize.cjs` (exit 0), `node <profile-scratch>/t_21fe6545-check.cjs` (exit 0: 8 ลิงก์, 10 route/viewport records, 18 mobile geometry states, 2 controlled click sequences, 4 PNG ที่ 390×844)

20 บรรทัดท้ายของ `npm run verify` รอบสองจาก log จริง:

```text
560 files checked; 0 CSS quality violations; development-only legacy routes excluded (production 404)

> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 783 files checked
✔ healthy committed imports exit zero (2197.1749ms)
✔ an imported file left untracked is reported with importer and target (2795.7509ms)
✔ an imported file deleted before the check is reported (2857.6186ms)
✔ alias and relative specifiers resolve while bare packages are ignored (3077.9694ms)
✔ generated JSON and Next dev type imports are ignored (3025.5947ms)
✔ --json emits the same violations as the text report (5533.9479ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 19693.6071
```

สถานะ scope: `git diff --name-only` แบบทั้ง repo มีรายการนอกงานที่ค้างอยู่ 9 รายการ (รวม `src/**` 5 รายการ); staged diff ว่าง; ไฟล์ที่ส่งจากงานนี้เป็นไฟล์ใหม่ 7 รายการภายใน path ที่อนุญาตเท่านั้น ให้จอยตัดสินข้อยกเว้น AC5 และตรวจ implementation แยกจากสเปกนี้
