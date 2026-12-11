# หลักฐานตรวจ `/car-booking` — t_0bdba3e1

แก้เฉพาะ `.cb-tablist` ใน `src/features/car-booking/car-booking.css:160`: `gap:var(--space-1)` → `gap:var(--space-2)` ไม่แก้ token กลางหรือพฤติกรรมของแท็บ

| Viewport | ระยะจริงทั้ง 4 คู่ ก่อน → หลัง | ความสูงต่ำสุด | หน้า overflow แนวนอน | การเลื่อนแถบ | เปิดหน้าซ้ำและกดแท็บ |
| --- | --- | --- | --- | --- | --- |
| 1440×900 | `[4,4,4,4]` → `[8,8,8,8]` px; คู่ `จองรถ → รายการของฉัน` = 8 px | 44 px | 0 px | ไม่ต้องเลื่อน | 5 แท็บ; `aria-selected` สลับจากแท็บแรกไปแท็บที่สอง |
| 390×844 | `[4,4,4,4]` → `[8,8,8,8]` px | 44 px | 0 px | `overflow-x:auto`, `scrollLeft` 0 → 66 px (เดิม 0 → 50 px); เลื่อนสุดแล้วเห็นและ hit-test ถึงแท็บ `ข้อมูลรถ`; ป้ายไม่ตัดบรรทัด | 5 แท็บ; `aria-selected` สลับเหมือน desktop |

ภาพ crop เฉพาะแถบแท็บจากหน้า local จริง: `before-1440x900.png`, `before-390x844.png`, `after-1440x900.png`, `after-390x844.png` และ `after-scroll-end-390x844-scrolled.png`. ค่า bounding box และผลคลิกอ้างอิง `before-measurements.json` กับ `after-scroll-end-measurements.json`.

- AC3: Joy kit ได้ error 0 ก่อน/หลังทั้งสอง viewport (`joy-before.json`, `joy-after.json`). Probe เพิ่มเติมพบ React hydration error เป็นบางครั้งบนมือถือก่อนแก้ และทั้งสอง viewport ในบางรอบหลังแก้ จึงไม่สรุปว่าไม่มี error ทุกครั้งหรือยืนยันสาเหตุ. แยกตรวจใน `t_2c5e4281`. รอบ `after-scroll-end` ได้ desktop 0, mobile 1 (ชนิดเดียวกับ mobile baseline). ผลชุด `after-recheck` ใช้ `clientWidth` ซึ่งหัก scrollbar gutter 15 px จึงให้ผลลบลวงในการคำนวณ visibility ของแท็บสุดท้าย; ตรวจซ้ำด้วย bounding box และ hit-test ในรอบ `after-scroll-end`.
- AC5: `git diff --name-only` ทั้ง repo ไม่ตรงเกณฑ์ตามตัวอักษร เพราะมี 6 tracked files ค้างก่อนเริ่มและยังเหมือนเดิมทั้งหมดจาก SHA-256. Scoped diff รายงานเฉพาะ `car-booking.css`; `git status` แสดงหลักฐานใหม่เป็น untracked. ไม่ stage, stash, revert หรือแก้ไฟล์งานอื่น.
- `npm run verify` background (timeout 900s) จบ exit 0. Lint รายงาน 2 warnings ใน `src/lib/auth-session-rls.integration.test.ts` และ 0 errors; fixture privilege inventory ไม่ต่อฐานข้อมูล. `git diff --name-only` / scoped `git diff --check` exit 0.

## คำสั่งที่รัน

รันจาก repository root (`cd "$HERMES_KANBAN_WORKSPACE"`); `E=docs/evidence/qa-car-booking-tab-gap-20261211`. ใช้ `PROBE=C:/Users/kobpat_m/AppData/Local/hermes/profiles/hermes-ux-ui/cache/scratch/t_0bdba3e1-probe.mjs` เป็นสคริปต์ Playwright ชั่วคราวนอก source.

- ตรวจ baseline: `git status --short`, `git diff --name-only`, `git ls-files -- CODEX-MASTER-PLAN-V2.md`, `git check-ignore .data/qa-token-car-booking-tab.txt`, `git rev-parse HEAD` (`549a54efab758b4871e48565e358ec571282a46c`), `git diff --name-only -z | xargs -0 sha256sum > "$TMPDIR/t_0bdba3e1-before.sha256"`, `git check-attr text eol -- src/features/car-booking/car-booking.css`, `git diff --cached --name-only`, `git status --short -- src/features/car-booking/car-booking.css "$E"`, `git ls-files 'docs/*car-booking*'`, `test -d node_modules/next/dist/docs`.
- ตรวจ local server ด้วย `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/car-booking` และ `curl -s --max-time 10 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/car-booking`: ได้ redirect 307 ก่อนยืนยันตัวตน; ใช้ `127.0.0.1` ใน Playwright. ตรวจ profile ด้วย `git profile` (ไม่มีคำสั่งนี้), `hermes profile list` (timeout) และ `command -v hermes`; ยืนยันชื่อ profile จาก metadata ของบอร์ดและไดเรกทอรี profile แทน.
- `node .data/mint-qa-session.mjs --out .data/qa-token-car-booking-tab.txt --minutes 45 >/dev/null` → exit 0; ไม่พิมพ์ค่า session. จบแล้ว `rm -- .data/qa-token-car-booking-tab.txt && test ! -e .data/qa-token-car-booking-tab.txt` → exit 0.
- `TOKEN_FILE=.data/qa-token-car-booking-tab.txt OUT_DIR="$TMPDIR/t_0bdba3e1-joy-before" node .data/joy-ui-kit.mjs /car-booking` → exit 0. `mkdir -p "$E" && cp /d/tmp/t_0bdba3e1-joy-before/joy-ui-audit.json "$E/joy-before.json"` → exit 0. คำสั่งคัดลอกแบบ `node -e` ถูกบล็อกก่อน execute; ใช้ `cp` แทน.
- `node --check "$TMPDIR/t_0bdba3e1-probe.mjs"` รอบแรก exit 1 เพราะ Node บน Windows ตีความ `/tmp` เป็น `D:\tmp`; `node --check "$PROBE"` ด้วย native path ใช้งานได้. `node "$PROBE" before` 2 รอบ จบ exit 1 เพราะ assertion console error เป็นศูนย์; เก็บทั้งสองผลโดย `cp "$E/before-measurements.json" "$E/before-initial-measurements.json"` ก่อนวัดซ้ำ.
- `OUT_DIR='C:/Users/kobpat_m/AppData/Local/hermes/profiles/hermes-ux-ui/cache/scratch/t_0bdba3e1-joy-after' TOKEN_FILE=.data/qa-token-car-booking-tab.txt node .data/joy-ui-kit.mjs /car-booking` และ `cp "$OUT_DIR/joy-ui-audit.json" "$E/joy-after.json"` (ใช้ absolute path เดียวกันในคำสั่ง `cp`) → exit 0. ไม่เขียนทับ audit เดิมของจอย.
- `node "$PROBE" after` → exit 1 (desktop hydration); `node "$PROBE" after after-recheck` → exit 1 (desktop hydration และตัววัด visibility แบบหัก gutter); `node "$PROBE" after after-scroll-end` → exit 0 ด้วย hit-test และการเทียบ console กับ baseline.
- `npm run verify` → exit 0; `git diff --name-only`, `git diff --check -- src/features/car-booking/car-booking.css`, `git diff -- src/features/car-booking/car-booking.css`, `git status --short --untracked-files=all -- "$E/"`, `git diff --name-only -- src/features/car-booking/car-booking.css "$E/"`, `git diff --cached --name-only`, `sha256sum -c "$TMPDIR/t_0bdba3e1-before.sha256"` → exit 0.

## `npm run verify` — 20 บรรทัดท้ายจาก output จริง

```text
559 files checked; 0 CSS quality violations; development-only legacy routes excluded (production 404)

> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 783 files checked
✔ healthy committed imports exit zero (1880.8482ms)
✔ an imported file left untracked is reported with importer and target (1582.3008ms)
✔ an imported file deleted before the check is reported (1926.0564ms)
✔ alias and relative specifiers resolve while bare packages are ignored (1664.3364ms)
✔ generated JSON and Next dev type imports are ignored (1551.5859ms)
✔ --json emits the same violations as the text report (1871.773ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10654.5843
```
