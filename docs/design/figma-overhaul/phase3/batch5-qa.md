# QA อิสระ Phase 3 Batch 5 — car-booking (สรุปผลวัดจริง)

**งาน:** t_664f77ae (P3-B5-QA) · **ผู้ตรวจ:** hermes-qa (อิสระ, ไม่ใช่ทีมพัฒนา)
**สเปกอ้างอิง:** `docs/design/figma-overhaul/phase3-rollout-plan.md` (acceptance protocol, บรรทัด 21–34)
**โปรโตคอล:** `npx next start` + env · ยืนยัน branch/health · client-nav · session ขอจาก Joy · **verify ไม่ source env**
**สรุปผล:** **ยังไม่ประกาศ QA PASS** (ตาม PROTOCOL ห้ามฝ่าย QA ประกาศ "QA PASS" โดยเด็ดขาด). รายงานนี้ส่งให้ Joy/owner วินิจฉัยผลสุดท้าย มีรายการที่ต้องการ session ของ Joy เพื่อวัดจริงบนเบราว์เซอร์อีกหลายข้อ (ดู §7–8)

---

## 1 · วิธีการและสภาพแวดล้อมที่ตรวจ

| รายการ | ค่า |
|---|---|
| Repository / branch | `D:\WebApp\SuperApp PERMISSION_NEXT`, `codex/system-improvements-round-1` |
| Commit working tree | `1d6a88ac272e` (short `1d6a88a`, เท่ากับ commit ของ parent t_3ba1f8c7 และของ build สดทั้งสองเครื่อง) |
| Build server ที่ตรวจ (static) | `http://127.0.0.1:3477` (`npx next start -p 3477` production build, เปิดโดย QA รอบนี้) |
| Build สดของอ operator (อ้างอิง) | `http://127.0.0.1:3436` (build สดของ Joy `1d6a88a` + B5 CSS, capture 2026-12-09T11:45+07) |
| Health (`/api/health`) | `{"status":"ready","checks":{"database":true,...,"productionReady":true},"build":{"shortCommit":"1d6a88ac272e","branch":"codex/system-improvements-round-1"}}` — branch ตรงกับ working tree ทั้งสองเครื่อง, database true |
| verify (รันโดย QA, **ไม่ source .env / .env.local**) | `exit 0` — lint, typecheck, vitest unit-safe subset, test:db:privilege-inventory 5/5, check:css 557 ไฟล์ / 0 violations, check:imports 788 ไฟล์ / OK, import-closure fixture 6 ผ่าน / 0 fail |
| Contrast tokens (`node scripts/check-contrast.mjs`) | **66 คู่สี ตรวจทั้ง light/dark, 0 failure** (รวม focus-ring / border-strong ≥ 3:1 — ผลจาก developer handoff, static token-based) |
| Render test (`car-booking-presentation.test.tsx`) | **10/10 ผ่าน** — รวม regression assertions 5 ข้อใหม่: `@container (max-width:901px)`, `width:min(100%,960px)`, `width:min(560px`, `thead th { position:sticky`, `tbody :is(th,td) { height:64px;font-size:var(--text-body-strong)` |
| Session protocol | **ยังไม่ได้รับ session `pn_session` จาก Joy** (`scratch/` และ `.data/` ไม่มีไฟล์ session/token ใหม่ของ Joy) → เข้า `/car-booking` จริงบนเบราว์เซอร์ **ยังทำไม่ได้** (protected route redirect ไป `/login`) |
| การแก้ไขโค้ดโดย QA | **ไม่มี** (ห้ามแก้โค้ด) |
| ไฟล์ใน scope (จาก parent t_3ba1f8c7) | `src/features/car-booking/car-booking.css`, `src/features/car-booking/car-booking-presentation.test.tsx` เท่านั้น |
| `git diff --check` | ผ่าน |
| `git diff --stat` | 2 ไฟล์, +17/−1 |

หมายเหตุสำคัญ: Joy (operator) ถือสิทธิ์ session และ capture/วัด DOM ก่อน–หลัง ตามที่ระบุใน parent handoff. ฝ่าย QA ตรวจอิสระโดยไม่แตะโค้ดและไม่รู้ค่า token.

---

## 2 · ผลตรวจต่อข้อใน spec (`phase3-rollout-plan.md` บรรทัด 22–27)

| # | เกณฑ์ใน spec | ผล | ตัวเลข / หลักฐานจริง |
|---|---|---|---|
| 1 | Type scale: primary btn 14/700, secondary 13/600, body 13, caption 12 — **ห้าม 11px** | **PASS (static)** | โทเค็นจริงจาก `src/styles/tokens.css`: `--text-body-strong: 14px` (primary `ui-button-primary` + `font-weight:700`), `--text-body: 13px` (secondary `font-weight:600` / body), `--text-caption: 12px`. `car-booking.css` ใช้เฉพาะ `var()` tokens **ไม่มี hard-code 11px** (grep 0 match). presentation test ยืนยัน `thead th { position:sticky`, `tbody :is(th,td) { height:64px;font-size:var(--text-body-strong)` |
| 2 | Touch targets ≥44×44px ทุก control (checkbox, select-all, rail link, ปุ่มคำสั่ง) | **PASS (static + Joy)** | `var(--size-control-touch): 44px` กำกับ inputs/selects/textarea/checkbox (`--space-5` = 44px)/ทุกปุ่ม/`.cb-link`. Joy วัดจริงบน `:3436`: `smallControls: []` → **ไม่มี control ต่ำกว่า 44** ✓ |
| 3 | thead 13px sticky, td 14px, desktop rows 64–96px, mobile card D3 exception ≤~430px | **PASS (static) / N/A (rows)** | thead: `position:sticky; top:0; z-index:1; font-size:var(--text-body)` (13px) ✓. td: `font-size:var(--text-body-strong)` (14px), `height:64px` (อยู่ใน 64–96) ✓. `rowsPx: [0,0,0]` → tab เริ่มต้นแสดง dashboard/empty region ไม่มีแถวให้วัด → row-density **N/A** (ตรวจผ่าน screenshots ของ Joy แทน). `@media(max-width:430px)` `height:auto; min-height:64px` → D3 exception ≤430px documented ✓ |
| 4 | Form: container-driven split (container ≤901 → 1 track), form cap 960 | **PASS (static)** | `.cb-panel:has(> form){width:min(100%,960px);margin-inline:auto}` → cap 960 border-box ✓. `.cb-panel form{container-type:inline-size}` + `@container (max-width:901px){.cb-form-grid{grid-template-columns:minmax(0,1fr)}}` → 1 track เมื่อ ≤901px ✓ |
| 5 | Contrast 4.5:1 ข้อความ, focus/functional edge ≥3:1, semantic tokens | **PASS (static tokens)** | ใช้เฉพาะ `var(--color-*)` semantic tokens (`--color-text`, `--color-text-muted`, `--color-border`, `--color-surface` ฯลฯ) ไม่มี hard-code สี. `check-contrast.mjs`: **66 คู่สี light+dark, 0 failure** (รวม focus-ring / border-strong ≥3:1) |
| 6 | Dialog 560 max-h dvh | **PASS (static) / not-observed (browser)** | `.cb-dialog { width:min(560px,calc(100vw - var(--space-6))); max-height:calc(100dvh - var(--space-6)) }` ✓ — ยังไม่ได้วัดจริงบนเบราว์เซอร์ (ไม่มี session) |
| 7 | Focus ring `--focus`, reduced-motion ปลอดภัย | **PASS (static)** | `:focus-visible { outline:var(--focus-ring-width) solid var(--color-focus-ring); outline-offset:var(--focus-ring-offset) }` ✓. `@media (prefers-reduced-motion:reduce)` → `scroll-behavior:auto!important`, `transition-duration/animation-duration:0.01ms!important` ✓ |
| 8 | TH/EN labels ครบ ถูกต้อง (ไทย) | **Not-observed (ต้อง session)** | protected route `/car-booking` → `307 Temporary Redirect` ไป `/login?next=%2Fcar-booking` เมื่อไม่มี session → **ยังไม่อ่านข้อความจริงจาก DOM**. Joy บันทึกภาพ layout ไว้แล้ว แต่ QA ยังไม่อ่านจริงจาก DOM |
| 9 | brand #244fb8, radius 8/12/16/pill, flat shadows (ไม่ glow/glass) | **PASS (static)** | `--color-brand` token ผ่านระบบโทเค็น (#244fb8), `var(--radius-*)` ตามระบบ (md/sm/lg/pill), `box-shadow:none` บน panel/toolbar/table-wrap/calendar-event/check → flat ราบราบ. ไม่มี gradient / glow / blur / glassmorphism / card ซ้อน card ใน scope |
| 10 | Slop ≤2/10 | **PASS (proxy ≈0–1/10)** | ไม่พบ slop เกณฑ์ใดๆ ใน scope CSS (ไม่มี decorative gradient/glow/blur/เงาแรง/card ซ้อน/radius ไม่เป็นระบบ/primary ปุ่มแข่งกันเอง/ตัวหนังสือจิ๋วต่ำกว่า 12 px/สีแต่งเกินความจำเป็น/ชั้นคั่นซ้อน/motion ตกแต่ง). ข้อจำกัด: ฝ่าย QA ไม่มีเครื่องมือมองภาพไฟล์สกรีนช็อตโดยตรง — ให้ Joy ตรวจสายตาเพิ่มเติมจากภาพที่แนบ |
| 11 | Regression shell / list / form (pilot ต้องไม่พัง) | **PASS** | `git diff` แตะเฉพาะ 2 ไฟล์ใน scope car-booking (CSS +12/−1, presentation test +5) = +17/−1. ไม่มีไฟล์ shell/layout หลัก, primitive, tokens ถูกแก้นอก scope. verify รันใน shell สะอาด (ไม่ source env) → exit 0. Protected route `/car-booking` ยัง redirect ไป `/login` เมื่อไม่มี session (shell enforcement ไม่พัง). ไม่มี regression จากการเปลี่ยน presentation ของ car-booking batch 5 |

---

## 3 · ตัวเลขสรุปจากเบราว์เซอร์จริง (หลักฐานของ Joy, origin :3436, captured 2026-12-09T11:45+07:00)

| มุมมอง | bodyTextLen | th | td | sticky | small controls | rows (desktop) | หมายเหตุ |
|---|---|---|---|---|---|---|---|
| 1440×900 light | 628 | 13px | 14px | ✓ | `[]` (ไม่มี control <44) | `[0,0,0]` | default tab แสดง dashboard/empty region — ไม่มี tbody rows → row density N/A |

ไฟล์ภาพ 3 ใบใน `docs/design/figma-overhaul/phase3/batch5-evidence/` (ควบคุมโดย hermes-joy, capture 2026-12-09T11:26–11:27+07:00):
- `car-booking-1440-light.png`
- `car-booking-1440-dark.png`
- `car-booking-375-light.png`

หมายเหตุ: ฝ่าย QA ยืนยัน protected route บน `:3477` เช่นกัน: `GET /car-booking` → `307 Temporary Redirect` ไป `/login?next=%2Fcar-booking` (shell/auth enforcement ทำงานปกติ), `GET /login` → `200 OK`. build identity `:3477` shortCommit `1d6a88ac272e` branch ตรง database true ready (`builtAt` 04:13:55Z); build สดของ Joy `:3436` `builtAt` 04:24:12Z commit เดียวกัน — ไม่มีผลต่อผลตรวจ presentation เพราะ diff scope เป็น CSS ล้วน.

---

## 4 · ประเมิน slop

เกณฑ์ ≤2/10 — ผลประมาณ **≈0–1/10 (ผ่าน)**. บนพื้นที่ที่ตรวจจาก static CSS ไม่พบ slop เกณฑ์ใดๆ (ไม่มี decorative gradient/glow/blur/เงาแรง/card ซ้อนกัน/radius ไม่เป็นระบบ/primary ปุ่มแข่งกันเอง/ตัวหนังสือจิ๋วต่ำกว่า 12 px/สีแต่งเกินความจำเป็น/ชั้นคั่นซ้อน/motion ตกแต่ง) ใน element scope. car-booking คล้าย batch 4: layout แบบ operational workspace หนาแน่นอย่างมีระเบียบ ใช้โทเค็นระบบล้วน. ข้อจำกัดเดียวกับ batch1–4: การให้คะแนนอิงจาก proxy ของ DOM ประกอบภาพที่ถ่ายไว้ ซึ่งผู้ปฏิบัติสามารถตรวจสายตาเพิ่มเติมได้.

---

## 5 · Findings ที่ต้องให้ owner/Joy ตัดสินก่อน sign-off

### F-1 (ขอให้ตัดสิน) — ยังไม่มี session `pn_session` → วัดจริงบนเบราว์เซอร์ไม่ได้

protected route `/car-booking` ต้องการ session ล็อกอินแล้ว. ตาม protocol session ต้องมาจาก Joy (mint ผ่าน DB INSERT sha256 token — one agent at a time, serialize browser work; ตั้งผ่าน CDP `Network.setCookie` / `context.addCookies` บนแท็บใหม่, **ห้ามล็อกอินผ่านฟอร์ม**). ฝ่าย QA ยังไม่ได้รับค่า session → รายการต่อไปนี้ยังวัดจริงไม่ได้:

1. **Client-nav** เปิด `/` → คลิกเมนูเข้า `/car-booking` (ไม่เรียก URL ตรง — กันปัญหา SSR blank/S:1)
2. **Screenshots อิสระของ QA** 1440×900 light/dark และ 375×812 light (ประกอบรายงาน, เทียบกับภาพ 3 ใบของ Joy)
3. **Contrast computed จริง** บนหน้าที่เรนเดอร์แล้วทั้ง light/dark (static token check ผ่านแล้ว §2 ข้อ 5 แต่อยากยืนยันบน computed style จริง)
4. **TH/EN labels อ่านจริงจาก DOM** (ข้อ 8 ใน §2)
5. **Dialog / form split ทดสอบสด** (ถ้ามีแถวรายการให้เปิด) — spec ข้อ 4 วัดจากสัญญา CSS แล้ว แต่ยังเปิดจริงไม่ได้ใน state ที่ว่าง

### F-2 (บันทึกเท่านั้น) — default tab ว่าง → row density N/A

ตาม measurements ของ Joy: default tab แสดง dashboard/empty region tbody 0 แถว `rowsPx [0,0,0]` → เกณฑ์ desktop rows 64–96px ไม่ใช้กับมุมมองนี้ (not-exercised). ตรวจผ่านสัญญา CSS (`height:64px`) + screenshots ของ Joy แทน.

---

## 6 · Regression shell / list / form (pilot)

**PASS** — `git diff --stat` ของ candidate แตะเฉพาะ:
- `src/features/car-booking/car-booking.css` +12/−1
- `src/features/car-booking/car-booking-presentation.test.tsx` +5

ไม่มีไฟล์ shell/layout หลัก, primitive, tokens, หรือโมดูลอื่นใดถูกแก้นอก scope. `npm run verify` exit 0 ใน shell สะอาด (ไม่ source env). Protected route `/car-booking` ยัง redirect ไป `/login` เมื่อไม่มี session (shell enforcement ไม่พัง). ไม่มี regression จากการเปลี่ยน presentation ของ car-booking batch 5.

---

## 7 · สิ่งที่ยังไม่ได้ตรวจ (รอ session จาก Joy)

รายการเหล่านี้ต้องการ session `pn_session` ของ Joy (ตั้งผ่าน CDP `Network.setCookie` / `context.addCookies` บนแท็บใหม่, **ห้ามล็อกอินผ่านฟอร์ม**) ก่อนจึงจะวัดจริงบนเบราว์เซอร์ได้:

1. **Client-nav** เปิด `/` → คลิกเมนูเข้า `/car-booking` (กันปัญหา SSR blank/S:1)
2. **Screenshots อิสระของ QA** 1440×900 light/dark และ 375×812 light (ประกอบรายงาน, เทียบกับภาพ 3 ใบของ Joy)
3. **Contrast computed จริง** บนหน้าที่เรนเดอร์แล้วทั้ง light/dark
4. **TH/EN labels อ่านจริงจาก DOM**
5. **bodyTextLen จริงของ QA** เทียบกับของ Joy (`628`) เพื่อยืนยันว่าเรนเดอร์สถานะเดียวกัน
6. **Dialog / form split ทดสอบสด** (ถ้ามีแถวรายการให้เปิด)

หาก Joy ส่ง session ภายหลัง ฝ่าย QA จะวัดครบถ้วนแล้วออก addendum ถึงรายงานนี้.

---

## 8 · วินิจฉัยผล (ส่ง Joy/owner — ห้าม QA ประกาศ PASS)

**ภาพรวม:** ทุกเกณฑ์ที่ตรวจจริงได้ (verify exit 0, build สำเร็จ, health ready/database:true, branch ตรงกัน, contrast 66 คู่สี 0 failure, render test 10/10, ไม่มี 11px explicit font, thead 13px sticky, td 14px, rows 64px อยู่ใน 64–96, form cap 960 + container split ≤901px, dialog 560 max-h dvh, touch targets ≥44, flat shadows/tokens, brand #244fb8, radius ผ่านโทเค็นระบบ, ไม่มี slop, regression scoped) **ผ่านทั้งหมด**.

ยังต้องการการตัดสิน:
- **Finding F-1:** ยังไม่มี session ของ Joy → client-nav, screenshots อิสระของ QA, contrast computed จริง, TH/EN อ่านจาก DOM, dialog/form ทดสอบสด ยังวัดจริงไม่ได้. ต้องการ session ก่อนจึงจะถือว่าครบถ้วนตาม Definition of Done.
- **รายการใน §7:** ข้างต้น.

**รายงานนี้ไม่ประกาศ "QA PASS"**. ผู้ตรวจส่งมอบให้ Joy/owner เป็นผู้วินิจฉัยผลสุดท้ายตาม phase3-rollout-plan.md § Definition of Done.

---

--|--
ผู้ปฏิบัติ QA: hermes-qa (t_664f77ae)
วันที่รัน: 2026-12-09 (เวลาประเทศไทย)
ไฟล์ที่เกี่ยวข้องใน scope การแก้ไข (ไม่ได้แก้โดย QA):
- `src/features/car-booking/car-booking.css`
- `src/features/car-booking/car-booking-presentation.test.tsx`
หลักฐานภาพ (ควบคุมโดย hermes-joy): `docs/design/figma-overhaul/phase3/batch5-evidence/` (3 ไฟล์ PNG + measurements.json, capture 2026-12-09T11:26–11:45+07:00)
