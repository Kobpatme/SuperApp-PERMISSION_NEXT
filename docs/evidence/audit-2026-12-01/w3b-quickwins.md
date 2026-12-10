# W3b — UX quick wins: implementation checkpoint (ยังไม่ปิดทั้ง task)

Task `t_34ff9a59` · 1 ธันวาคม 2026 · UX/UI author checks **ไม่ใช่ independent QA PASS**

## สรุป

ดำเนินการ 6 ข้อแล้ว และ **F29 ยังไม่ทำ integration เพราะติด ownership ของ source ที่แก้ค้าง/ยังไม่อยู่ใน Git** ไม่อ้างว่าครบ 7 ข้อ รอ owner ยืนยัน baseline ก่อนดำเนินการต่อ

- Baseline HEAD: `03a696577d206265d08013c00b0c7f848edf444a`
- Implementation commit: `cf4fb6c6477188472b6fa8b5ae18cdca693e5de9`
- `npm run verify`: **exit 0**, 240 files / 7560 tests passed / 1 skipped; import closure ของ committed tree ผ่าน 742 files
- `npm run build`: **exit 0**, compiled successfully, generated 25/25 static pages
- ไม่ restart server 3400, ไม่แก้ `.env.local`, ไม่ push/deploy ไม่เปลี่ยน business transitions, RBAC, payload values, สูตรเงิน หรือ KPI
- เปรียบเทียบ pre-existing tracked diff ก่อนเริ่มกับหลัง implementation commit ด้วย `cmp`: **exit 0 (เหมือนเดิมทุก byte)**; guarantee detail เทียบ snapshot เดิม: **exit 0** จึงไม่มีการรวมหรือเขียนทับงานค้างของผู้อื่น

## สถานะ 7 ข้อและ before / after

ก่อน = source ที่ baseline SHA ข้างต้น (ยกเว้น F29 ที่ระบุ working tree); หลัง = implementation commit ข้างต้น หมายเลขบรรทัดอาจเคลื่อนในงานถัดไป

| ID | สถานะ | ก่อน | หลัง / หลักฐาน / เหตุผล |
|---|---|---|---|
| F01 | ทำ | `src/components/auth/auth-shell.tsx:26`: แสดงเพียง “ติดต่อผู้ดูแลระบบได้เลย” เมื่อ contact ว่าง | `auth-shell.tsx:26`: หากมี `SUPPORT_CONTACT_TEXT` ยังคงแสดงค่าจริงตามเดิม; หากไม่มี บอกให้หัวหน้าทีมหรือผู้ประสานงานส่งคำขอตั้งรหัสผ่านใหม่ พร้อมชื่อ/อีเมลงาน และไม่ส่งรหัสผ่าน ไม่สร้างอีเมลหรือลิงก์สมมติ ดู `w3b-login.json:9,20,31,42` และภาพ login |
| F02 | ทำ | `src/styles/tokens.css:9,93` ใช้ field token เดิม แต่ `src/styles/ui.css:361` override building field ด้วย `--color-border`; login วัดเดิม 1.4847:1 | `tokens.css:9,93`: `--field-border:var(--color-border-strong)` ใช้สีที่มีอยู่แล้ว; `ui.css:364` follower ใช้ `--field-border`; `src/components/ui/form.tsx:24–26` ให้ direct native text/select/textarea ที่ยังไม่มี skin รับ shared field skin โดยไม่แตะ checkbox/radio/file/hidden และไม่เพิ่ม class ซ้ำให้ skin เดิม ค่าใหม่ light 4.8345:1 / dark 5.7053:1 บน field surface |
| F22 | ทำ | `src/modules/site-facility/workspace.tsx:83,88,90,98` และ `src/modules/permission-out/workspace.tsx:70–79,149–159` ส่ง raw `.message` ให้ผู้ใช้ อาจเห็น Site/Workspace request failed | `src/lib/workspace-error-copy.ts:3–19` เป็น mapper ไทยกลาง; Site `:84,89,91,99`, Permission Out `:71–72,80,90,95,150,160` เรียก mapper แทน ครอบคลุม 401 เข้าระบบใหม่, 403 ขอสิทธิ์ผ่านหัวหน้าทีม, 409 เก็บข้อความก่อนโหลดล่าสุด, 400/422 ตรวจช่อง, 404 กลับรายการ, เครือข่าย/5xx ลองใหม่ เก็บ opaque request ID ที่ปลอดภัย ไม่แสดง upstream/SQL/stack |
| F25 | ทำ | `src/modules/duct-rental/components/request-form.tsx:88–89,103–106`: Design/Documents/Review/Signing/Complete และชื่อ key ในตาราง; editor `:7–8` มี Fiber Type/Support/Contract | `request-form.tsx:88–89,91,103–106` ใช้คำไทยและ `designFieldLabels`; `design-editor.tsx:6–14,17–24,30–31` เป็นชุด label/value display ร่วม editor/read-only/review และกัน validation อังกฤษหลุด; `schemas/design.ts:81` เปลี่ยนเฉพาะข้อความ error เป็นไทย; ค่า enum และ payload ไม่เปลี่ยน |
| F17 | ทำ | `src/features/po-tracking/po-tracking-list.tsx:130` มี title-only สำหรับรหัสที่ถูก ellipsis ด้วย `po-tracking.css:45` | ไม่แตะสองไฟล์ PO ที่มีงานค้าง; เพิ่มที่ shared table owner `src/styles/ui.css:253–255`: `.po-table td.po-material-code` ใช้ normal wrap / overflow visible / overflow-wrap anywhere จึงเห็นเต็มตลอดเวลาโดยไม่ต้อง hover หรือเปิด popup; native title เดิมยังอยู่แต่ไม่ใช่ทางเดียว ดู browser proof ด้านล่าง |
| F29 | **ยังไม่ทำ / needs input** | `src/app/(platform)/guarantees/[id]/page.tsx:38,41,43` ยังแสดงวันที่/สถานะดิบ; quotation detail `:9,23–25` ยังมี local status map / decimal / costType | guarantee page มี pre-existing building-link/landmark changes; quotation detail และ quotation-copy/print dependencies เป็น pre-existing **untracked** จึงไม่สามารถรวมทั้ง baseline เป็น commit ของ W3b โดยพลการ ขอ owner commit baseline นี้หรืออนุมัติ exact ownership/partial-hunk merge ก่อนแก้ ไม่ได้นำเสนอ formatter ที่ยังไม่ถูกใช้เป็นงานเสร็จ |
| F30 | ทำ | `DESIGN_SYSTEM.md:1` ดูเหมือน current และมี geometry/test claims เก่า; `DESIGN-SYSTEM.md:1–3` deprecated อยู่แล้ว | `DESIGN_SYSTEM.md:1–4` ติด HISTORICAL และชี้ spec ปัจจุบัน; `docs/product/design-system.md:3` ระบุ owner เดียว UX/UI (`hermes-ux-ui`) และ implementation owners; เก็บเนื้อหาประวัติทั้งหมด ไม่แก้เอกสารเก่าให้เหมือนผลตรวจรอบนี้ |

**หลักฐานข้อความก่อน/หลังครบทุก hunk:** `w3b-before-after.diff` เป็นผลจริงจาก `git show --format= --unified=5 cf4fb6c` รวมข้อความ error/label/test ที่เปลี่ยน ไม่ใช่รายการคัดเลือกเฉพาะบางข้อความ

## Glossary ของ Duct Rental ที่ใช้

ใช้ label ใน `designSections` เป็นแหล่งเดียวทั้ง editor/review ไม่พบ glossary โมดูลแยกที่ authoritative กว่า field labels จึงเสนอ/ใช้ชุดสั้นดังนี้:

| ก่อน | ใช้แสดงผล |
|---|---|
| Design / Documents / Review / Signing / Complete | ข้อมูลออกแบบ / เอกสาร / ตรวจทาน / ลงนาม / เสร็จสิ้น |
| projectName / ownerDuct / routeName | ชื่อโครงการ / เจ้าของท่อ / ชื่อเส้นทาง / ถนน |
| Memo / Fiber Type / Support / UIH Area / Contract | บันทึกข้อความ / ชนิดเส้นใยนำแสง / ข้อมูลรองรับ / พื้นที่ / สัญญา UIH |
| diameter / distance | เส้นผ่านศูนย์กลาง (มม.) / ระยะทาง (เมตร) |
| Network / Access / Regulatory (display only) | งานโครงข่าย / งานเชื่อมต่อ / งานกำกับดูแล |

คง **NT Form**, NT/TRUE/AWN, UIH, ชื่อชนิดสาย ADSS/ARSS/Drop OFC, รหัสศูนย์บริการและชนิดเส้นใยที่เป็นศัพท์/identifier จริง ไม่แปลข้อมูลที่ผู้ใช้กรอกเอง ค่า `<option value>` ยังเป็น source enum เดิมทั้งหมด ข้อกำหนด “ไม่มีคำอังกฤษหลุด” ในรายงานนี้หมายถึงไม่มี UI label/field key ภายในหลุด ไม่ใช่การลบ proper names หรือข้อมูลจริง

## Contrast — วิธีวัดและค่า

`npm run check:contrast` / `scripts/check-contrast.mjs` อ่าน token จาก source จริง resolve `var()` aliases แล้วแปลง sRGB เป็น linear RGB (ช่อง <= 0.04045 ใช้ c/12.92 มิฉะนั้น ((c+0.055)/1.055)^2.4), luminance = 0.2126R+0.7152G+0.0722B และอัตรา (Lสว่าง+0.05)/(Lมืด+0.05)

| Theme | Border / adjacent surface | Ratio |
|---|---|---:|
| Light | #6B7280 / #FFFFFF | 4.8345:1 |
| Light | #6B7280 / #F1F5F9 | 4.4130:1 |
| Light | #6B7280 / #F8FAFC | 4.6207:1 |
| Dark | #94A3B8 / #1E293B | 5.7053:1 |
| Dark | #94A3B8 / #334155 | 4.0384:1 |
| Dark | #94A3B8 / #0F172A | 6.9627:1 |

66 token pairs checked, 0 failures; ไม่เปลี่ยน palette ทั้งระบบ เปลี่ยน semantic alias และแก้ follower ที่ใช้ token ผิดเท่านั้น ค่าจริงจาก login computed CSS ตรงกับสีด้านบน (`w3b-login.json`) รอ theme transition จบก่อนเก็บค่า; disabled controls ยังใช้ faded treatment เดิมและได้รับข้อยกเว้น inactive component ไม่อ้างว่า disabled ≥3:1 หรือรับรอง WCAG ทั้งหน้า

## Keyboard / responsive author proof

- **F17:** เลือก always-visible wrapping แทนเพิ่ม tab stop/disclosure ให้ทุกแถว ผู้ใช้ Tab ไป region “ตารางรายการ PO” แล้วใช้ลูกศรเลื่อนตารางได้ รหัสเต็มอยู่ใน cell เสมอ ไม่มี hidden content ที่ต้องใช้เมาส์เปิด; screen-reader อ่าน text node เต็มได้ ไม่ต้องอาศัย title ส่วนการเลือกคัดลอกแบบ keyboard ใช้ browser caret browsing/selection ได้ตาม browser ไม่ได้เพิ่ม clipboard action
- Isolated proof bundle **production React components จริง** `PoTrackingList`, `RequestForm`, `FormField` พร้อม CSS import order จริง, CSS modules และฟอนต์ local เดิม; mock เฉพาะ Next navigation/Link และ resource read ด้วยข้อมูล TEST ชัดเจน ไม่เรียกว่า authenticated acceptance ไม่เรียก API/DB และไม่ start server
- `w3b-browser.json`: light/dark × 375/768/1440 = 6 cases; long material code เต็มตรง fixture, scrollWidth ≤ clientWidth, scrollHeight ≤ clientHeight; page scroll width เท่ากับ viewport ทุก case
- Native keyboard จริง: focus ช่องแรก → Tab ไป readonly; focus table region → ArrowRight; focus “ข้อมูลออกแบบ” → ArrowRight สองครั้ง → “ตรวจทาน” aria-checked=true แสดงชื่อโครงการ/เจ้าของท่อ ไม่แสดง projectName/ownerDuct หรือ enum Network
- หลักฐานภาพ `w3b-{light,dark}-{375,768,1440}.png` ตรวจด้วยตาแล้ว: code ตัดบรรทัดได้เต็ม, review labels ไทยและ panel mobile เรียงแนวตั้ง; รหัสที่ยาวมากทำให้แถวสูงขึ้น เป็น trade-off ที่ตั้งใจเพื่ออ่านครบ ใน fixture รวมหลาย component จึงไม่ใช่ข้อสรุป shell layout
- **Login จริง server 3400:** read-only, ไม่กรอก/submit credentials; light/dark × 375/1440 = 4 cases, focus-visible true, document width เท่ากับ viewport; `w3b-login-{light,dark}-{375,1440}.png` และ `w3b-login.json` แสดง fallback help ใหม่และ field border จริง
- Loading/error/read-only/disabled ไม่เปลี่ยน behavior; unit cases ครอบคลุม fallback contact, existing contact, unskinned/skinned text controls, toggle exemption, known error status, unknown network error, unsafe request ID, Thai labels/enum values/review และ retained historical docs
- ยังต้อง independent QA ของ authenticated workflows, populated Duct edit, real 409/403 และ full accessibility audit; ไม่ใช่ QA PASS

## คำสั่งที่รันและผลจริง

รันจาก repository root (`cd "$HERMES_KANBAN_WORKSPACE"`)

| คำสั่ง / กลุ่ม | ผล |
|---|---|
| `pwd`, `git status --short`, `git rev-parse HEAD`, `git diff --numstat`, `git diff -- <scope>`, `git ls-files --error-unmatch <quotation detail>` | ตรวจ baseline; quotation path ไม่มีใน HEAD (exit 1 ตามที่คาด) |
| `mkdir -p "$TMPDIR/w3b-before"`, `git diff --binary > .../tree.patch`, `cp <guarantee page> .../guarantee-page.tsx`, `git status --porcelain > .../status.txt` | snapshot ก่อนแก้; ไม่แก้ source ที่ค้าง |
| `node scripts/check-contrast.mjs` ก่อนแก้ | 62 pairs, 0 failures; ของเดิมไม่ได้พิสูจน์ follower CSS เพราะ token ถูก override |
| `npm test -- --run src/modules/w3b-quickwins.test.tsx` | exit 0, 12 passed |
| `npm run check:contrast` (หลังแก้; รันซ้ำลง `w3b-contrast.log`) | exit 0, 66 pairs, 0 failures |
| `npm run verify > w3b-verify.log 2>&1` รอบแรก | exit 1, 7 assertions ล้มจาก exact class/ข้อความเดิม; ไม่ลด coverage แก้ shared skin ให้ไม่เติม class ซ้ำ และปรับเฉพาะ expected label Memo เป็นไทย |
| `npm test -- --run src/modules/w3b-quickwins.test.tsx src/components/work-create-form.fields.test.tsx src/components/deposit-unified.test.tsx src/modules/duct-rental/tests/duct-shell-contract.test.tsx` | exit 0, 4 files / 73 tests passed |
| `git diff --check` | exit 0 |
| `git add -- <15 W3b files>` / `git diff --cached --stat` / `git commit -m "fix(ux): improve Thai recovery copy and shared field accessibility"` | exit 0, implementation SHA ด้านบน; ไม่ stage dirty baseline ของผู้อื่น |
| `npm run verify > w3b-verify-final.log 2>&1` | exit 0, หลัง commit เพื่อให้ import closure ตรวจ new module จริง |
| `npm run build > w3b-build.log 2>&1` | exit 0, 25 static pages; dynamic filesystem tracing warnings เดิม 3 จุดใน guarantee-storage ไม่ใช่ error |
| `node .data/audit-2026-12-01/w3b-browser.cjs` ระหว่างพัฒนา fixture | รอบแรก exit 1 (process env boundary), รอบถัดไป exit 1 (readonly locator ไม่ unique); แก้เฉพาะ harness ไม่แก้ production เพื่อให้ test ผ่าน |
| `node .data/audit-2026-12-01/w3b-browser.cjs > w3b-browser.log 2>&1` รอบสุดท้าย | exit 0, 6 cases พร้อม fonts, keyboard และ JSON/ภาพจริง |
| `node .data/audit-2026-12-01/w3b-login.cjs` รอบแรก | exit 1 จาก networkidle timeout; ไม่ restart server เปลี่ยนเป็น DOM-ready และรอ computed token หลัง transition |
| `node .data/audit-2026-12-01/w3b-login.cjs > w3b-login-final.log 2>&1` | exit 0, 4 read-only live login cases |
| `git show --format= --unified=5 cf4fb6c > w3b-before-after.diff` | before/after ทุกข้อความ |
| `git diff --binary > .../after.patch`; `cmp .../tree.patch .../after.patch`; `cmp <guarantee page> .../guarantee-page.tsx` | exit 0 ทั้งสอง compare: pre-existing tracked dirty changes ไม่เปลี่ยน |

คำสั่ง inline `node -e` และ execute_code ถูก environment block ก่อนรัน จึงไม่ได้ใช้เป็นหลักฐานหรือเปลี่ยน approval configuration ไม่แก้ skill เพราะผู้ใช้กำหนดให้ขออนุมัติก่อน

### 20 บรรทัดสุดท้ายของ verify จริง

```text
548 files checked; 0 CSS quality violations; development-only legacy routes excluded (production 404)

> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 742 files checked
✔ healthy committed imports exit zero (2585.7773ms)
✔ an imported file left untracked is reported with importer and target (2570.97ms)
✔ an imported file deleted before the check is reported (2093.8927ms)
✔ alias and relative specifiers resolve while bare packages are ignored (2552.1573ms)
✔ generated JSON and Next dev type imports are ignored (2127.6745ms)
✔ --json emits the same violations as the text report (2948.1675ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 15075.8591
```

### 20 บรรทัดสุดท้ายของ build จริง

```text
├ ƒ /po-tracking/stock
├ ƒ /po-tracking/stock/[material]
├ ○ /robots.txt
├ ƒ /site-facility/[[...view]]
├ ƒ /work
├ ƒ /work/assign
├ ƒ /work/kpi
├ ƒ /work/mine
├ ƒ /work/new
├ ƒ /work/people
├ ƒ /work/reports
├ ƒ /work/team
└ ƒ /work/tracker


ƒ Proxy (Middleware)

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand

```

## สิ่งที่ต้องตัดสินใจก่อนปิด F29

ขอ owner ยืนยันอย่างใดอย่างหนึ่งบน card นี้:
1. Commit baseline ของ quotation detail/new/list/settings/export และ quotation-copy/print ที่มีอยู่ก่อน แล้วให้ W3b ทำ presentation changes ต่อบน tracked source; หรือ
2. อนุมัติให้แก้ exact existing dirty/untracked files เฉพาะ F29 และกำหนดผู้รับผิดชอบรวม baseline แยกจาก W3b

จากนั้นใช้ status vocabulary เดิม `src/lib/status-vocabulary.ts` สำหรับ quotation, `workflowLabels` ของเงินประกันสำหรับ workflow semantics จริง (อย่า alias สถานะสอง domain จนความหมายเปลี่ยน), formatter business date ไทย/พ.ศ. และ timestamps Asia/Bangkok, exact decimal grouping ที่ไม่ผ่าน Number และไม่เปลี่ยน rounding policy เพื่อปิด list/detail/history ตาม F29 งานนี้ยังไม่ได้ apply formatter ดังกล่าว จึง **ยังไม่ครบ Definition of Done ทั้งชุด** แม้ verify/build ของ 6 ข้อที่ส่งจะผ่านแล้ว
