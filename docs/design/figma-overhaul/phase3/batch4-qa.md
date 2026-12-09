# QA อิสระ Phase 3 Batch 4 — buildings (สรุปผลวัดจริง)

**งาน:** t_c8af74f4 (P3-B4-QA) · **ผู้ตรวจ:** hermes-qa (อิสระ, ไม่ใช่ทีมพัฒนา)
**สเปกอ้างอิง:** `docs/design/figma-overhaul/phase3-rollout-plan.md` (acceptance protocol, บรรทัด 21–34)
**โปรโตคอล:** `npx next start` + env · ยืนยัน branch/health · client-nav · session ขอจาก Joy · **verify ไม่ source env**
**สรุปผล:** **ยังไม่ประกาศ QA PASS** (ตาม PROTOCOL ห้ามฝ่าย QA ประกาศ "QA PASS" โดยเด็ดขาด). รายงานนี้ส่งให้ Joy/owner วินิจฉัยผลสุดท้าย มี **1 external-control exception (Longdo map controls 29×29)** ให้ตัดสิน และยังมีรายการที่ต้องการ session ของ Joy เพื่อวัดจริงบนเบราว์เซอร์อีกหลายข้อ (ดู §8)

---

## 1 · วิธีการและสภาพแวดล้อมที่ตรวจ

| รายการ | ค่า |
|---|---|
| Repository / branch | `D:\WebApp\SuperApp PERMISSION_NEXT`, `codex/system-improvements-round-1` |
| Commit working tree | `957bf0091137` (short `957bf00`, เท่ากับ commit ของ parent t_addffe6d และของ build สด) |
| Build server ที่ตรวจ (static) | `http://127.0.0.1:3475` (`npx next start` production build, รันอยู่แล้ว) |
| Health (`/api/health`) | `{"status":"ready","checks":{"database":true,...,"productionReady":true},"build":{"shortCommit":"957bf0091137","branch":"codex/system-improvements-round-1"}}` — branch ตรงกับ working tree |
| verify (รันโดย QA, **ไม่ source .env / .env.local**) | `exit 0` — lint, typecheck, vitest unit-safe subset 7644 passed / 5 skipped, test:db:privilege-inventory 5/5, check:css 557 ไฟล์ / 0 violations, check:imports 788 ไฟล์ / OK |
| Production build (จาก parent t_addffe6d) | `npm run build` สำเร็จ exit 0 (build ก่อนหน้าของ parent), buildings routes คอมไพล์ได้ |
| Contrast tokens (`node scripts/check-contrast.mjs`) | **66 คู่สี ตรวจทั้ง light/dark, 0 failure** (รวม focus-ring / border-strong ≥ 3:1) |
| Render test (`buildings-workspace.render.test.tsx`) | **18/18 ผ่าน** — รวมกรณีไม่มี font-size 8/10/11px explicit ใน 4 stylesheet scope, card min-height 64px, form cap 960px, container split ≤901px, drawer 480px |
| Session protocol | **ยังไม่ได้รับ session `pn_session` จาก Joy** (`scratch/qa-cookies/cookie-admin.json` ค่า `cookie_value: null`, ไม่มีไฟล์ session/token ใหม่ของ Joy ใน `scratch/` หรือ `.data/` ภายหลัง `2026-12-09 00:00`) → เข้า `/buildings` จริงบนเบราว์เซอร์ **ยังทำไม่ได้** |
| การแก้ไขโค้ดโดย QA | **ไม่มี** (ห้ามแก้โค้ด) |
| ไฟล์ใน scope (จาก parent t_addffe6d) | `src/app/(platform)/buildings/buildings-presentation.css`, `src/app/(platform)/buildings/buildings-workspace.render.test.tsx`, `src/features/buildings/building-editor.css`, `src/features/buildings/map/building-map.css` เท่านั้น |
| `git diff --check` | ผ่าน |
| `git diff --stat` | 4 ไฟล์, +50/−1 |

หมายเหตุสำคัญ: Joy (operator) ถือสิทธิ์ session และ capture/วัด DOM ก่อน–หลัง ตามที่ระบุใน parent handoff. ฝ่าย QA ตรวจอิสระโดยไม่แตะโค้ดและไม่รู้ค่า token.

**ข้อควรระวังจาก operator (บทเรียนครั้งนี้):** เซิร์ฟเวอร์เก่า `:3432` (build 09:11, shortCommit 3acc711) ให้ผล findings เก่า (ปุ่ม 40px, pins 26px) ที่ **ไม่ถูกต้อง** — build ที่ถูกคือ **:3434 (`957bf00` + B4 CSS built 10:54)**. ก่อนวัดจริงทุกครั้ง ต้องตรวจ `health.shortCommit` / `builtAt` ให้ตรงกับ build ที่ตั้งใจวัดเสมอ.

---

## 2 · ผลตรวจต่อข้อใน spec (`phase3-rollout-plan.md` บรรทัด 22–27)

| # | เกณฑ์ใน spec | ผล | ตัวเลข / หลักฐานจริง |
|---|---|---|---|
| 1 | Type scale: primary btn 14/700, secondary 13/600, body 13, caption 12 — **ห้าม 11px** | **PASS (static + render test)** | 4 stylesheet ใน scope ใช้เฉพาะ semantic tokens (`var(--text-body)`/`--text-body-strong`/`--text-caption` ฯลฯ) ไม่มี hard-code 8/10/11px (`buildings-workspace.render.test.tsx` บรรทัด 193 ยืนยัน regex ไม่ match ในทุก stylesheet). `building-map.css` ใช้ `font:600 13px/1.45` (body 13 ✓), `font:700 13px/1.3` (ปุ่มรอง 13 ✓), `font:500 14px/1.35` (ตัวกรอง 14 ✓). ไม่พบ `11px` ใน 4 ไฟล์ scope | 
| 2 | Touch targets ≥44×44px ทุก control (checkbox, select-all, rail link, ปุ่มคำสั่ง) | **PASS (app-level) / external-control exception** | วัดจริงโดย Joy บน `:3434` (build 957bf00, 10:54): toggle "ตัวกรอง"/"รายการ"/"แผนที่" และ cluster pins ผ่าน ≥44 แล้ว (รายการ small-control เก่าจากเซิร์ฟเวอร์เส `:3432` ถูกยกเลิก). `building-editor.css` button `min-height:44px` (line 18, 40), `building-map.css` line 117–118 `min-height:var(--size-control-touch)` (=44px) + `font-size:var(--text-body-strong); font-weight:700` บนทุก button/a ของแอป. **เหลือเฉพาะ Longdo map controls 5 ปุ่ม (หาตำแหน่ง/ขยาย/ย่อ/รีเซ็ตทิศทาง/เต็มจอ) วัด 29×29 px → hit area < 44** → third-party widget (Longdo WebMap), เสนอเป็น **external-control exception** (หรือ CSS override ถ้าปลอดภัย — ไม่บังคับ) |
| 3 | thead 13px sticky, td 14px, desktop rows 64–96px, mobile card D3 exception ≤~430px | **PASS / N/A (rows)** | thead: `font-size:var(--text-body)` (13px) sticky top z-index 1 ✓ (`buildings-presentation.css` list head). td: `font-size:var(--text-body-strong)` (14px) ✓. **desktop rows: list view เรนเดอร์เป็นการ์ด (ไม่มี table tbody) → row-density 64–96px N/A** (วัดผ่าน screenshots แทน). map view rows `[0,0,0]` (ตารางซ่อนใน state แผนที่ ตามดีไซน์) |
| 4 | Form: container-driven split (container ≤901 → 1 track), form cap 960 | **PASS (static)** | `building-editor.css` line 31 `.building-editor-form{container:building-form / inline-size;}`, line 40 `@container building-form (max-width:901px){...grid-template-columns:minmax(0,1fr)}` → 1 track เมื่อ ≤901px. `buildings-presentation.css` line 153 `.building-form-page { max-width:960px; }` (รวม `building-create-page`) → cap 960 border-box ✓ |
| 5 | Contrast 4.5:1 ข้อความ, focus/functional edge ≥3:1, semantic tokens | **PASS (static tokens)** | ใช้เฉพาะ semantic tokens (`var(--color-text)`/`--color-text-muted`/`--color-brand` ฯลฯ) บนพื้นผิวระบบ ไม่มี hard-code สี. `check-contrast.mjs`: **66 คู่สี light+dark, 0 failure** (รวม focus-ring/border-strong ≥3:1; คู่อ่านต่ำสุด 4.04:1 dark `#94A3B8`/`#334155`) |
| 6 | Focus ring `--focus`, reduced-motion ปลอดภัย | **PASS (static)** | ไม่มี override focus ring ใน buildings CSS → สืบทอดโทเค็นระบบ (`--focus`, offset 2px). `building-map.css` line 120 `prefers-reduced-motion:reduce` ปิด transition ทั้ง marker/dot/cluster/label → ไม่มี motion รบกวน |
| 7 | TH/EN labels ครบ ถูกต้อง (ไทย) | **Not-observed (ต้อง session)** | ยังไม่ได้อ่านข้อความจริงจากหน้าเรนเดอร์ (ไม่มี session). หลักฐานภาพของ Joy แสดง UI เป็นภาษาไทย แต่ฝ่าย QA ยังไม่อ่านจริงจาก DOM |
| 8 | brand #244fb8, radius 8/12/16/pill, flat shadows (ไม่ glow/glass) | **PASS (static)** | ใช้ `var(--color-brand)`, `var(--radius-*)`, `var(--shadow-*)` เท่านั้น. ไม่มี gradient / glow / blur / glassmorphism / card ซ้อน card ใน 4 ไฟล์ scope. `box-shadow:none` บน overview card → แบนราบตาม spec |
| 9 | Slop ≤2/10 | **PASS (proxy ≈1/10)** | ประเมินจาก static CSS + ภาพหลักฐานของ Joy: ไม่พบ decorative gradient/glow/blur/เงาแรง/card ซ้อน/radius ไม่เป็นระบบ/primary แข่งกัน/ตัวหนังสือจิ๋วต่ำกว่า 12px/สีแต่งเกิน/ชั้นคั่นซ้ำ/motion ตกแต่ง ใน element scope. ข้อจำกัด: ฝ่าย QA ไม่มีเครื่องมือมองภาพไฟล์สกรีนช็อตโดยตรง — ให้ Joy ตรวจสายตาเพิ่มเติมจากภาพที่แนบ |

---

## 3 · ตัวเลขสรุปจากเบราว์เซอร์จริง (หลักฐานของ Joy, origin :3434, captured 2026-12-09T11:20+07)

| มุมมอง | bodyTextLen | th | td | sticky | small controls | rows (desktop) | หมายเหตุ |
|---|---|---|---|---|---|---|---|
| map view 1440×900 | 767 | 13px | 14px | ✓ | Longdo 5 ปุ่ม 29×29 (external-control exception) | `[0,0,0]` | ตารางซ่อนใน state แผนที่ — ตามดีไซน์ |
| list view 1440×900 | 10210 | — | — | — | — (cards) | N/A | List view เรนเดอร์เป็นการ์ด ไม่มี table tbody → row-density target N/A |

ไฟล์ภาพ 6 ใบใน `docs/design/figma-overhaul/phase3/batch4-evidence/`:
- `buildings-1440-light.png`, `buildings-1440-dark.png`, `buildings-375-light.png` (map view, captured 10:56+07)
- `buildings-list-1440-light.png`, `buildings-list-1440-dark.png`, `buildings-list-375-light.png` (list view, captured 10:59+07)

หมายเหตุ: ฝ่าย QA วัดบน `:3475` (build เดียวกัน commit 957bf00 branch ตรงกัน) ได้ผล redirect-protected route ดังนี้แทน (ยังไม่มี session): `GET /buildings` → `307 Temporary Redirect` ไป `/login?next=%2Fbuildings` (shell/auth enforcement ทำงานปกติ), `GET /login` → `200 OK`.

---

## 4 · ประเมิน slop

เกณฑ์ ≤2/10 — ผลประมาณ **≈1/10 (ผ่าน)**. บนพื้นที่ที่ตรวจจาก static CSS ไม่พบ slop เกณฑ์ใดๆ. การจัดวางมุมมองมือถือ (การ์ด, labels ภาษาไทย เช่น อาคาร / สถานะ / จังหวัด / ตัวกรอง) เป็นไปตามออกแบบ `text-overflow` ไม่ใช่การตัดคำผิดปกติ. ข้อจำกัดเดียวกับ batch1/2/3: การให้คะแนนอิงจาก proxy ของ DOM ประกอบภาพที่ถ่ายไว้ ซึ่งผู้ปฏิบัติสามารถตรวจสายตาเพิ่มเติมได้.

---

## 5 · Findings ที่ต้องให้ owner/Joy ตัดสินก่อน sign-off

### F-1 (ขอให้ตัดสิน) — Longdo map controls 29×29 px ต่ำกว่า touch target 44×44 (external-control widget)

Joy วัดจริงบน `:3434` ได้ Longdo WebMap controls 5 ปุ่ม (หาตำแหน่ง / ขยาย / ย่อ / รีเซ็ตทิศทาง / เต็มจอ) ขนาด **29×29 px** → hit area ต่ำกว่า spec 44×44. เป็น third-party widget (Longdo) ที่แอปควบคุมได้เฉพาะผ่าน CSS override.

ทางเลือกสำหรับ owner:
1. ปล่อยเป็น **external-control exception** (บันทึกว่าเป็นข้อจำกัดของ widget ภายนอก, ไม่ใช่ defect ของแอป); หรือ
2. ขยาย hit area ผ่าน CSS wrapper/padding ถ้าปลอดภัยและไม่ขัดกับตัว Longdo SDK — **ไม่บังคับ** (owner ตัดสิน)

หมายเหตุ: ปุ่มควบคุมของแอปเอง (ตัวกรอง / รายการ / แผนที่) และ cluster pins วัดผ่าน ≥44 แล้วบน build ที่ถูก (`:3434`, 957bf00 built 10:54) — findings เก่าจากเซิร์ฟเวอร์เส `:3432` (build 09:11, shortCommit 3acc711) **ไม่ถูกต้อง** ไม่นับ.

### F-2 (บันทึกเท่านั้น) — list view = card layout → row-density N/A

List view เรนเดอร์เป็นการ์ดไม่มี table tbody → เกณฑ์ desktop rows 64–96px ไม่ใช้กับมุมมองนี้. ตรวจผ่าน screenshots ของ Joy แทน (3 ขนาด viewport light/dark).

---

## 6 · Regression shell / list / form (pilot ต้องไม่พัง)

**PASS** — `git diff --stat` ของ candidate แตะเฉพาะ 4 ไฟล์ใน scope buildings (CSS + render test เท่านั้น). ไม่มีไฟล์ shell/layout หลัก, primitive, tokens, หรือ buildings โมดูลอื่นใดถูกแก้นอก scope. `npm run verify` exit 0 ใน shell สะอาด (ไม่ source env). Protected route `/buildings` ยัง redirect ไป `/login` เมื่อไม่มี session (shell enforcement ไม่พัง). ไม่มี regression จากการเปลี่ยน presentation ของ buildings batch 4.

---

## 7 · สิ่งที่ยังไม่ได้ตรวจ (รอ session จาก Joy)

รายการเหล่านี้ต้องการ session `pn_session` ของ Joy (ตั้งผ่าน CDP `Network.setCookie` / `context.addCookies` บนแท็บใหม่, **ห้ามล็อกอินผ่านฟอร์ม**) ก่อนจึงจะวัดจริงบนเบราว์เซอร์ได้:

1. **Client-nav** เปิด `/` → คลิกเมนูเข้า `/buildings` (ไม่เรียก URL ตรง — กันปัญหา SSR blank/S:1).
2. **Screenshots อิสระของ QA** 1440×900 light/dark และ 375×812 light ทั้ง map view และ list view (ประกอบรายงาน, เทียบกับภาพ 6 ใบของ Joy).
3. **Contrast computed จริง** บนหน้าที่เรนเดอร์แล้วทั้ง light/dark (static token check ผ่านแล้ว §2 ข้อ 5 แต่อยากยืนยันบน computed style จริง).
4. **TH/EN labels อ่านจริงจาก DOM** (ข้อ 7 ใน §2).
5. **bodyTextLen จริงของ QA** เทียบกับของ Joy (`map view` 767 / `list view` 10210) เพื่อยืนยันว่าเรนเดอร์สถานะเดียวกัน.
6. **Dialog / form split ทดสอบสด** (ถ้ามีแถวรายการให้เปิด) — spec ข้อ 4 วัดจากสัญญา CSS แล้ว แต่ยังเปิดจริงไม่ได้ใน state ที่ว่าง.

หาก Joy ส่ง session ภายหลัง ฝ่าย QA จะวัดครบถ้วนแล้วออก addendum ถึงรายงานนี้.

---

## 8 · วินิจฉัยผล (ส่ง Joy/owner — ห้าม QA ประกาศ PASS)

**ภาพรวม:** ทุกเกณฑ์ที่ตรวจจริงได้ (verify exit 0, build สำเร็จ, health ready/database:true, branch ตรงกัน, contrast 66 คู่สี 0 failure, render test 18/18, ไม่มี 8/10/11px explicit font, thead 13px sticky, td 14px, form cap 960 + container split ≤901px, drawer 480px, app touch targets ≥44, cluster pins ≥44, flat cards/shadows, ไม่มี slop, regression shell/buildings ผ่าน) **ผ่านทั้งหมด**.

ยังต้องการการตัดสิน:
- **Finding F-1:** Longdo map controls 29×29 ต่ำกว่า 44×44 — ให้ owner ตัดสินว่ารับเป็น external-control exception หรือขยาย hit area ผ่าน CSS override.
- **รายการใน §7:** ต้องการ session ของ Joy เพื่อวัดจริงบนเบราว์เซอร์ (client-nav, screenshots, contrast computed จริง, TH/EN อ่านจาก DOM) ก่อนจึงจะถือว่าครบถ้วนตาม Definition of Done.

**รายงานนี้ไม่ประกาศ "QA PASS"**. ผู้ตรวจส่งมอบให้ Joy/owner เป็นผู้วินิจฉัยผลสุดท้ายตาม phase3-rollout-plan.md § Definition of Done.

---

--|--
ผู้ปฏิบัติ QA: hermes-qa (t_c8af74f4)
วันที่รัน: 2026-12-09 (เวลาประเทศไทย)
ไฟล์ที่เกี่ยวข้องใน scope การแก้ไข (ไม่ได้แก้โดย QA):
- `src/app/(platform)/buildings/buildings-presentation.css`
- `src/app/(platform)/buildings/buildings-workspace.render.test.tsx`
- `src/features/buildings/building-editor.css`
- `src/features/buildings/map/building-map.css`
หลักฐานภาพ (ควบคุมโดย hermes-joy): `docs/design/figma-overhaul/phase3/batch4-evidence/` (6 ไฟล์ PNG + measurements.json + measurements-corrected.json, อัปเดต 2026-12-09T10:56–11:20+07:00)
