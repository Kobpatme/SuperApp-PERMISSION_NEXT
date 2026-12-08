# FG-0 · Baseline, readiness และงานที่ยังตรวจไม่ได้

**Status:** inventory เทียบ skeleton **37/37** และเพิ่ม **15** templates ที่พบจริง (**52** รวม) • ภาพจริง **4 PNG ของ `/login`** • ไม่มีภาพ authenticated route • ไม่มีการเปลี่ยนแอปหรือข้อมูล. งานนี้เป็น author baseline ก่อน visual overhaul ไม่ใช่ QA PASS/Figma sign-off.

**Deliverables:** [Route ledger](phase0-route-ledger.md) · [CSS ownership](phase0-css-ownership.md) · [Anonymous route evidence](evidence/anonymous-ssr.json) · [Browser measurements](evidence/login-measurements.json) · [CSS selector index](evidence/css-selector-overlap.json).

## Freeze: Git และ ownership ของไฟล์

- ตอนเริ่มรัน `git rev-parse HEAD`, `git status --short`, `git diff --name-only` ได้ **`65ffd1b9394172e1fb88affd6d68d2d66e23f2c7`**, branch `codex/system-improvements-round-1`. Working tree **ไม่ได้ clean** ก่อนเริ่ม. รายการ `M` ที่เห็นตอนนั้น (ไม่ใช่การแก้ FG-0):

```text
next-env.d.ts
src/app/(platform)/buildings/buildings-workspace.tsx
src/app/(platform)/buildings/permission-buildings.css
src/app/(platform)/po-tracking/[id]/page.tsx
src/app/(platform)/po-tracking/new/page.tsx
src/app/(platform)/po-tracking/page.tsx
src/app/(platform)/po-tracking/stock/page.tsx
src/app/globals.css
src/components/module-nav.test.tsx
src/components/module-nav.tsx
src/features/po-tracking/po-tracking-list.tsx
src/features/work/components/task-actions.tsx
src/features/work/components/task-table.tsx
src/features/work/components/work-filters.test.tsx
src/features/work/components/work-filters.tsx
src/features/work/screens/work-list.module.css
src/lib/module-registry.ts
src/modules/site-facility/workspace.tsx
src/styles/components.css
src/styles/ui.css
```

- Untracked ณ ตอนเริ่ม (short status): `docs/design/`, `docs/evidence/`, `scratch/setup-f06-db.mjs`, `scratch/verify-f06-final.mjs`, `src/__security_evidence__/`. ไม่ stage/commit/delete สิ่งเหล่านี้. ปลายทาง `docs/design/figma-overhaul/` ยังไม่มีไฟล์ตอนสำรวจ scope.
- **HEAD เคลื่อนระหว่างงานโดยงานอื่น** เป็น `96483d7835903f26f5f859cf063ee5433ee9a63c` (`ux(quickwin): unify table/button type scale, row-action disclosure, TH labels`); `git diff --name-status 65ffd1b HEAD` แสดงชุด tracked ด้านบนอยู่ใน commit นั้นพร้อม evidence/quick-win docs. การเก็บ hash ก่อนเปลี่ยน HEAD ไม่ทันชุด dirty แรก: snapshot รอบถัดไปได้ stdin ว่าง จึงไม่อ้างว่าเทียบ bytes เดิมครบ. Ledger/CSS อ่าน working source; ทวนเส้นทางทั้งหมดอีกครั้งหลัง HEAD เปลี่ยน. Runtime เป็น server เดิมที่ตอบจริง; ไม่ได้ผูก build ID ของ server กับ SHA โดยตรง.
- ตอนตรวจปลายงาน `git diff --name-only` และ `git diff --cached --name-only` ว่าง; มีเฉพาะ **งานใหม่ของ FG-0** ใต้ `docs/design/figma-overhaul/`. `git status --short` แบบทั้ง repo ยังเห็น `docs/evidence/quickwin-qa/`, `docs/evidence/quickwin/`, `scratch/setup-f06-db.mjs`, `scratch/verify-f06-final.mjs`, `src/__security_evidence__/` ที่เป็นรายการเดิม. เกณฑ์ “global status มีเฉพาะ scope” จึงไม่จริงตามตัวอักษร; การแยก delta ตาม scope ผ่านโดยไม่ลบของเดิม. Rollback ให้แยกเฉพาะ artifacts FG-0 ไม่ reset/stash/restore working tree.

## Evidence: จับภาพและ SSR แยกกัน

- `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/login` คืน status `200` แต่ curl exit 23 จาก sink บน Windows; ทำซ้ำด้วย `curl -s -o NUL -w '%{http_code}\n' http://127.0.0.1:3000/login` ได้ `200` และ exit 0. ใช้ listener เดิม ไม่ restart, ไม่ build ทับ `.next`, ไม่เปิด server เพิ่ม (mode ใช้ตาม parent handoff ว่า prod; FG-0 ไม่รับรองจากชื่อ process).
- Chrome headless/Playwright ใช้ context ใหม่ต่อ viewport, deviceScaleFactor 1, light, เก็บเฉพาะ origin นี้ด้วย GET. รอบแรก tooling CDP capture timeout บางจังหวะ; เปลี่ยนเป็น Playwright ใน profile scratch. ภาพชุดส่งมอบรอ font และ desktop logo entrance จบ. ไม่กรอกหรือ submit login; คลิกไอคอนแสดงรหัสผ่านขณะช่องว่างแล้วคลิกซ่อนกลับ ตรวจ `type=password → text → password` จริง. Vault มีรายการบัญชี แต่ไม่ได้กรอกหรือใช้ เพราะงานกำหนด anonymous fallback และไม่ให้เปลี่ยน session/เขียน DB. ไม่มีการใช้ session จากงานคนอื่น.
- HTTP probe ไม่ตาม redirect และไม่บันทึกเนื้อหา HTML/headers ลับ: **40** requests สำหรับ concrete path (รวม catch-all ที่ URL ราก), **1 HTTP 200** (`/login`), **39 HTTP 307** ไป `/login`; ไม่มี authenticated template HTML. **12** dynamic record templates ไม่ยิง ID สมมติ. หลักฐาน body byte length/status และ location แบบ local อยู่ใน `anonymous-ssr.json`. ไม่ถ่ายภาพ login redirect ซ้ำแล้วนับเป็นภาพเนื้อหาหน้าปลายทาง.

| สถานะหน้า `/login` | 1440×900 | 375×812 | ค่าที่วัดได้ |
|---|---|---|---|
| โหลดฟอร์มโดยยังไม่กรอก | [Desktop PNG](evidence/login-1440x900-default.png) | [Mobile PNG](evidence/login-375x812-default.png) | body viewport scroll width เท่ากับ viewport; email focus; ฟอร์ม/help อยู่ครบในภาพ |
| คลิกแสดงรหัสผ่านขณะช่องว่าง | [Desktop PNG](evidence/login-1440x900-password-visible.png) | [Mobile PNG](evidence/login-375x812-password-visible.png) | input `text`, ปุ่มโฟกัสและสลับ label เป็น “ซ่อนรหัสผ่าน”; คลิกซ่อนได้จริงทั้งสองขนาด |

ผลรอบที่ใช้ส่งภาพ: desktop `responseStart` 22 ms / DOMContentLoaded 88 ms, mobile 18 ms / 61 ms; เป็น single navigation วัด public login เท่านั้น ไม่ใช่ cold-cache/performance ของ platform. ตรวจ PNG IHDR เทียบ viewport จริง. ไม่ได้ทดสอบ login success/failure, forced change, dark, screen reader, zoom หรือ WCAG compliance.

## Gaps: เส้นทางที่ยังไม่มีภาพทั้งสองขนาด

**51 templates** ที่ไม่ได้ render เนื้อหาจริง: กลุ่ม **307** ด้านล่างเป็นผล anonymous HTTP; กลุ่ม **ต้องมี record** ยังต้องใช้ fixture ID ที่มองเห็นและ role ที่เหมาะสม. ดู Primary path/overlays/permission gate รายแถวใน ledger.

| Family | ได้ 307 ไป `/login` | ไม่ยิง ID สมมติ / ต้องมี record ตาม scope |
|---|---|---|
| Core | `/`, `/notifications`, `/change-password` | — |
| Admin | `/admin`, `/admin/users`, `/admin/positions-teams`, `/admin/modules`, `/admin/car-booking` | — |
| Buildings | `/buildings`, `/buildings/map`, `/buildings/new`, `/buildings/quotation-settings` | `/buildings/[id]`, `/buildings/[id]/edit`, `/buildings/[id]/quotations/new`, `/buildings/[id]/quotations/[quoteId]` |
| Car | `/car-booking` | — (dialog states ต้องมี scoped booking) |
| Duct | `/duct-rental`, `/duct-rental/new`, `/duct-rental/renewal`, `/duct-rental/cancellation`, `/duct-rental/cancellation/new`, `/duct-rental/communication-cable`, `/duct-rental/settings`, `/duct-rental/tasks`, `/duct-rental/tracking`, `/duct-rental/downloads` | `/duct-rental/[id]`, `/duct-rental/[id]/edit`, `/duct-rental/[id]/[view]`, `/duct-rental/renewal/[id]`, `/duct-rental/cancellation/[id]` |
| Guarantees | `/guarantees`, `/guarantees/new` | `/guarantees/[id]` |
| Work | `/work`, `/work/assign`, `/work/kpi`, `/work/mine`, `/work/new`, `/work/people`, `/work/reports`, `/work/team`, `/work/tracker` | ไม่ใช่ template เพิ่ม: `/work?record=…` ต้องมี scoped task |
| PO/Stock | `/po-tracking`, `/po-tracking/new`, `/po-tracking/stock` | `/po-tracking/[id]`, `/po-tracking/stock/[material]` |
| Route analysis / Sites | `/permission-out`, `/site-facility` (base ของ catch-all templates; subviews เป็น code audit) | — |

ลำดับเก็บภาพเมื่อมี approved isolated test session: (1) preload platform shell และยืนยัน content render ไม่ใช่ skeleton; (2) pilot Work mine/new/record/dialog ทั้งสองขนาด; (3) ไล่ family ด้วย role อ่าน/ทำงาน/อนุมัติที่มี grants จริงแยกกัน; (4) ใช้ scoped synthetic records สำหรับ dialogs/states, views และ print/download; อย่านับ fallback หรือ unauthorized เป็น happy-path. ภาพ QW ของ parent เป็น historical evidence เท่านั้น ไม่คัดลอก/อ้างว่าเป็น baseline นี้.

## Integration readiness — ไม่ใช่คะแนน UX

| Integration | พบใน source (ผลรอบนี้) | ต้องมีอะไรเพื่อยืนยันจริง |
|---|---|---|
| Map · Buildings | Longdo SDK/MapLibre adapter ใน `features/buildings/map/longdo-map-adapter.ts`, `longdo-map-canvas.tsx` และ `location-picker.tsx`; loader `loading/ready/missing-key/error`, มี fallback list ใน map ที่ส่ง callback, มีช่องกรอกพิกัด; location-services แยก geocoding request. **Health/key/tiles/geocoding ยังไม่ยืนยัน**; route ถูก 307. | ใช้ account อ่านอาคาร + non-production config ยืนยัน list/marker/heatmap/picker และจำลอง missing key/SDK/network แยก. |
| Map · PEA/UFM / Site | shared `components/map-workspace/network-map.tsx` ใช้ Leaflet; layer/route dataset และ tile rendering ไม่ได้ทดสอบ. ไม่อนุมานว่าใช้ provider เดียวกับ Buildings. | ใช้ dataset fixture, role read/analysis; ตรวจ base-layer outage เทียบไม่มีข้อมูล layer และ shell failure. |
| NAS · Buildings | `src/app/api/nas/[...path]/route.ts` และ `src/lib/nas-bridge-building-server.ts` แยก access, bridge และ 503 upstream/unavailable; หน้า documents เป็น protected. **ไม่ยืนยัน bridge, mount, viewer หรือ read/write reachability**; ไม่เรียก NAS API/file. | scoped read-only test doc/fixtures, ตรวจ no files / denied / unavailable แยก และไม่ส่งข้อมูลจริง. |
| OSP · Car | `features/car-booking/car-reports.tsx` ใช้ reports/dashboard และ `/api/car-booking/osp-sync`; `car-booking-osp-jobs.ts` สะท้อน `configured`, job status และ `not_configured`; Google Sheets worker แยก. **ไม่ยืนยัน config/reachability/job delivery**; ไม่ sync/retry/export. | admin test session + test Sheets/worker ที่อนุญาต, แยก unconfigured/queued/running/sent/failed จาก UX layout. |
| Duct identity & data | `/duct-rental` และ `/tracking` มี identity fallback เพิ่มจาก module check; lifecycle/role/record readiness ยังไม่ยืนยัน. | fixture identity ที่ map ตรงกับระบบย่อยพร้อม grants และข้อมูลแยก. |

## Defects / discrepancies นอก scope

1. **Source mismatch:** Duct overview tab สร้าง dynamic `overview` แต่ route allowlist ไม่รับ; รายละเอียด/ตำแหน่ง source อยู่ใน ledger. ยังไม่ reproduce authenticated; ไม่แก้.
2. **Unresolved platform readiness:** parent `t_8e462215` รายงาน cold prod ~60–90s; independent `t_933e4dcd` รายงาน 4 หน้าค้าง skeleton ถึง 240s และสงสัยข้อความ 11px ใน Work shell. FG-0 ไม่ยืนยันหรือหักล้างสองข้อจาก public login; ไม่สรุปว่า dev-only หรือแก้แล้ว. ส่งต่อ DEVPIPE-1/QA visual matrix เดิม.
3. **Repository scope discrepancy:** มี untracked เดิมนอก scope และ HEAD เคลื่อนระหว่างงาน; อย่า clean/stage เพื่อให้ global status ตรงเกณฑ์. ไม่มี auth, business, CSS, build/deploy หรือ DB change จาก FG-0.

## คำสั่งตรวจและผล

- Git freeze/readback: `git rev-parse HEAD`; `git branch --show-current`; `git status --short`, `git status --short -uall` (รวม scoped/exclusion); `git diff --name-only`, `git diff --cached --name-only`; `git diff --name-status 65ffd1b HEAD`; `git log --format='%h %s' 65ffd1b..HEAD`; `git ls-files` และ `rg` สำรวจ route/CSS/integrations. เครื่องมือ `sha256sum`/`diff -u` ตรวจ snapshot รอบถัดไป แต่ไม่อ้าง hash guard ของชุด dirty แรกตามข้อจำกัดด้านบน. `date -Iseconds` ใช้บันทึกเวลาเครื่อง (UTC+07).
- Runtime commands: `curl … /login` ตามด้านบน; Browser/CDP attempt แล้ว `node <profile-scratch>/fg0-capture.cjs` สองรอบ (exit 0 ทั้งคู่) ยิง GET + Chrome capture; `node <profile-scratch>/fg0-inventory.cjs` assert exact skeleton/order, union ของ templates, uniqueness และ dimensions; ใช้ PostCSS สแกน 5 base sheets. ไม่มี suite browser/DB-backed ที่รันเป็นส่วนหนึ่งของ ship gate.
- `npm run verify` รันจาก `$HERMES_KANBAN_WORKSPACE` แบบ background timeout 900s: รอบแรก **exit 0**; Vitest 7,628 ผ่าน/5 skipped, CSS 0 violations, import closure 783 files; `test:db:privilege-inventory` ที่แทรกใน package script เป็น `node --test` ตรวจ fixture/static inventory ไม่ใช่ live DB suite. รอบหลัง HEAD เคลื่อน **exit 0** (`VERIFY_EXIT=0`) ที่ `96483d7835903f26f5f859cf063ee5433ee9a63c`; ดู [บันทึกผลและท้าย log 20 บรรทัด](evidence/verify-final.md).
- JEV: ค้นหาตามชื่อ `jev_health` ไม่พบใน catalog; ใช้ source + deterministic verification แทน ไม่มีข้อมูล/credentials ส่ง advisory provider.
