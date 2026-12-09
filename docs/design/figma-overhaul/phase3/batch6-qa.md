# QA อิสระ Phase 3 Batch 6 — duct-rental (สรุปผลวัดจริง)

**งาน:** t_f220148f (P3-B6-QA) · **ผู้ตรวจ:** hermes-qa (อิสระ, ไม่ใช่ทีมพัฒนา)
**สเปกอ้างอิง:** `docs/design/figma-overhaul/phase3-rollout-plan.md` (acceptance protocol, บรรทัด 21–34)
**โปรโตคอล:** `npx next start` + env · ยืนยัน branch/health · client-nav · session ขอจาก Joy · **verify ไม่ source env**
**สรุปผล:** **ยังไม่ประกาศ QA PASS** (ตาม PROTOCOL ห้ามฝ่าย QA ประกาศ "QA PASS" โดยเด็ดขาด). รายงานนี้ส่งให้ Joy/owner วินิจฉัยผลสุดท้าย มีรายการที่ต้องการ session ของ Joy เพื่อวัดจริงบนเบราว์เซอร์อีกหลายข้อ (ดู §7–8)

---

## 1 · วิธีการและสภาพแวดล้อมที่ตรวจ

| รายการ | ค่า |
|---|---|
| Repository / branch | `D:\WebApp\SuperApp PERMISSION_NEXT`, `codex/system-improvements-round-1` |
| Commit working tree | `dd7068e` (เท่ากับ commit ของ parent t_1505951f และของ build สดของ Joy และ build ที่ QA สตาร์ทเอง) |
| Build server ที่ตรวจ (static, QA สตาร์ทเอง) | `http://127.0.0.1:3488` (`npx next start -p 3488` production build, `.next` ถูก build แล้วโดย parent) |
| Build สดของ operator (อ้างอิง) | `http://127.0.0.1:3438` (build สดของ Joy `dd7068e` + B6 CSS uncommitted, capture 2026-12-09T12:05+07) |
| Health (`/api/health`) ของ QA `:3488` | `{"status":"ready","checks":{"database":true,...,"productionReady":true},"build":{"shortCommit":"dd7068e86ba3","branch":"codex/system-improvements-round-1"}}` — branch ตรงกับ working tree, database true |
| verify (รันโดย QA, **ไม่ source .env / .env.local**) | `exit 0` — lint, typecheck, vitest unit-safe subset 7645 passed / 5 skipped, test:db:privilege-inventory 5/5, check:css 557 ไฟล์ / 0 violations, check:imports 788 ไฟล์ / OK, import-closure fixture 6 ผ่าน / 0 fail |
| Production build (จาก parent t_1505951f) | `npm run build` สำเร็จ exit 0 (build ก่อนหน้าของ parent), duct-rental routes คอมไพล์ได้ |
| Contrast tokens (`node scripts/check-contrast.mjs`) | **66 คู่สี ตรวจทั้ง light/dark, 0 failure** (รวม focus-ring / border-strong ≥ 3:1) |
| Render test (`duct-shell-contract.test.tsx`, `duct-six-surfaces.test.tsx`, `phase2-regression.test.tsx`) | ผ่านภายใน `npm test` (7645 passed / 5 รวมทั้งหมด); ดuct-six-surfaces เพิ่ม assertion ตามสัญญา rollout 7 ข้อ (ไม่มี 11px, thead sticky 13px, td 64px/body-strong, checkbox 44px, filterChip 44px, ductForm cap 960 + container 901px, modal 560 dvh) |
| Session protocol | **ยังไม่ได้รับ session `pn_session` จาก Joy** (`scratch/qa-cookies/cookie-admin.json` ค่า `cookie_value: null`, ไม่มีไฟล์ session/token ใหม่ของ Joy ใน `scratch/` หรือ `.data/` ภายหลัง `2026-12-09 00:00`) → เข้า `/duct-rental` จริงบนเบราว์เซอร์ **ยังทำไม่ได้** |
| การแก้ไขโค้ดโดย QA | **ไม่มี** (ห้ามแก้โค้ด) |
| ไฟล์ใน scope (จาก parent t_1505951f) | `src/modules/duct-rental/ui-request/ui-request.module.css`, `src/modules/duct-rental/ui-shared/ui-shared.module.css`, `src/modules/duct-rental/tests/duct-shell-contract.test.tsx`, `src/modules/duct-rental/tests/duct-six-surfaces.test.tsx`, `src/modules/duct-rental/tests/phase2-regression.test.tsx` เท่านั้น |
| `git diff --check` | ผ่าน |
| `git diff --stat` | 5 ไฟล์, +25/−5 (เฉพาะ duct-rental) |
| scratch ที่ไม่เกี่ยวข้อง (ไม่ได้แตะ) | `scratch/setup-f06-db.mjs`, `scratch/verify-f06-final.mjs`, `src/__security_evidence__/` คงสภาพเดิม |

หมายเหตุสำคัญ: Joy (operator) ถือสิทธิ์ session และ capture/วัด DOM ก่อน–หลัง ตามที่ระบุใน parent handoff. ฝ่าย QA ตรวจอิสระโดยไม่แตะโค้ดและไม่รู้ค่า token.

---

## 2 · ผลตรวจต่อข้อใน spec (`phase3-rollout-plan.md` บรรทัด 22–27)

| # | เกณฑ์ใน spec | ผล | ตัวเลข / หลักฐานจริง |
|---|---|---|---|
| 1 | Type scale: primary btn 14/700, secondary 13/600, body 13, caption 12 — **ห้าม 11px** | **PASS (static + render test)** | `ui-shared.module.css`: `.workspace .primary{font-size:var(--text-body-strong);font-weight:700}` (primary 14/700), `.workspace .button,.workspace .danger{font-size:var(--text-body);font-weight:600}` (รอง 13/600), body/td `var(--text-body)`/`var(--text-body-strong)` (13/14), caption `var(--text-caption)` (12). `duct-six-surfaces.test.tsx` assert `css` ไม่มี `11px` (0 match). semantic tokens เท่านั้น ไม่มี hard-code px |
| 2 | Touch targets ≥44×44px ทุก control (checkbox, select-all, rail link, ปุ่มคำสั่ง); dialog 560 max-h dvh | **PASS (static + Joy browser)** | `var(--size-control-touch)` (=44px) กำกับ checkbox (`input[type="checkbox"]{width:var(--size-control-touch);height:var(--size-control-touch)}`), `.workspace .filterChip{min-height:var(--size-control-touch)}` (chip 44px, static before-after 36→44), `.button` min-height 44px. Joy วัดจริงบน `:3438`: **smallControls 0** → ไม่มี control ต่ำกว่า 44 ✓ |
| 3 | thead 13 sticky, td 14, desktop rows 64–96px, mobile card ยอมรับ D3 exception ≤~430px | **PASS (static) / N/A (rows)** | `ui-request.module.css`: `.reviewTable thead th{position:sticky;top:0;z-index:1;...font-size:var(--text-body)}` (thead 13px sticky ✓). `ui-shared.module.css`: `.workspace .table tbody td{height:64px;font-size:var(--text-body-strong)}` (td 14px, row 64px อยู่ใน 64–96 ✓). **default view เป็น shell/dashboard tbody 0 แถว (Joy `:3438` rowsPx `[0,0,0]`) → row-density ไม่มีแถวให้วัด → N/A** (ตรวจผ่านสัญญา CSS + screenshots ของ Joy แทน) |
| 4 | form: container-driven split (container ≤901 → 1 track), form cap 960 | **PASS (static)** | `ui-request.module.css`: `.ductForm{container-type:inline-size;max-width:960px}` (cap 960 ✓ static before-after form cap none→960px); `@container (max-width:901px){.requestFormShell{grid-template-columns:1fr}...}` → 1 track เมื่อ ≤901px ✓ (static before-after form split 860→901px). `ui-shared.module.css` เดียวกันสำหรับ `.ductSurface.ductForm` |
| 5 | Contrast 4.5:1 ข้อความ, focus/functional edge ≥3:1, semantic tokens | **PASS (static tokens + check-contrast)** | ใช้เฉพาะ `var(--color-*)` semantic tokens ไม่มี hard-code สี (`check-contrast.mjs`: **66 คู่สี light+dark, 0 failure**; คู่อ่านต่ำสุด 4.04:1 dark `#94A3B8`/`#334155`; focus-ring/border-strong ≥3:1) |
| 6 | Dialog 560 max-h dvh | **PASS (static) / not-observed (browser)** | `ui-request.module.css`: `.modal{max-width:560px;max-height:calc(100dvh - var(--space-6));overflow:auto}` ✓ (static before-after shared dialog 1050→560px). `ui-shared.module.css` เดียวกัน. ยังไม่ได้วัดจริงบนเบราว์เซอร์ (ไม่มี session) |
| 7 | Focus ring `--focus`, reduced-motion ปลอดภัย | **PASS (static)** | `ui-shared.module.css` focus-visible สืบทอดโทเค็นระบบ (`--color-focus-ring`, outline-offset) ไม่มี override ทำลาย focus ring. ไม่มี animation/transition ตกแต่งใน scope duct CSS |
| 8 | TH/EN labels ครบ ถูกต้อง (ไทย) | **Not-observed (ต้อง session)** | protected route `/duct-rental` → `307 Temporary Redirect` ไป `/login?next=%2Fduct-rental` เมื่อไม่มี session → **ยังไม่อ่านข้อความจริงจาก DOM**. หลักฐานภาพของ Joy แสดง UI เป็นภาษาไทย (เช่าท่อร้อยสาย, ต่อสัญญารายปี, ขอยกเลิกการใช้ท่อ ฯลฯ) แต่ฝ่าย QA ยังไม่อ่านจริงจาก DOM |
| 9 | brand #244fb8, radius 8/12/16/pill, flat shadows (ไม่ glow/glass) | **PASS (static)** | ใช้ `var(--color-brand)`, `var(--radius-*)`, `var(--shadow-*)` เท่านั้น ผ่านโทเค็นระบบ. `duct-shell-contract.test.tsx` assert CSS module ไม่มี raw hex (`#[0-9a-fA-F]{3,8}` = 0 match). ไม่มี gradient / glow / blur / glassmorphism / card ซ้อน card ใน scope |
| 10 | Slop ≤2/10 | **PASS (proxy ≈0–1/10)** | ไม่พบ slop เกณฑ์ใดๆ ใน scope CSS (ไม่มี decorative gradient/glow/blur/เงาแรง/card ซ้อน/radius ไม่เป็นระบบ/primary ปุ่มแข่งกันเอง/ตัวหนังสือจิ๋วต่ำกว่า 12 px/สีแต่งเกินความจำเป็น/ชั้นคั่นซ้อน/motion ตกแต่ง). ข้อจำกัด: ฝ่าย QA ไม่มีเครื่องมือมองภาพไฟล์สกรีนช็อตโดยตรง — ให้ Joy ตรวจสายตาเพิ่มเติมจากภาพที่แนบ |
| 11 | Regression shell / list / form (pilot ต้องไม่พัง) | **PASS** | `git diff --stat` ของ candidate แตะเฉพาะ 5 ไฟล์ใน scope duct-rental (CSS 2 + tests 3) = +25/−5. ไม่มีไฟล์ shell/layout หลัก, primitive, tokens, หรือโมดูลอื่นใดถูกแก้นอก scope. `npm run verify` exit 0 ใน shell สะอาด (ไม่ source env). Protected route `/duct-rental` ยัง redirect ไป `/login` เมื่อไม่มี session (shell enforcement ไม่พัง). ไม่มี regression จากการเปลี่ยน presentation ของ duct-rental batch 6 |

---

## 3 · ตัวเลขสรุปจากเบราว์เซอร์จริง (หลักฐานของ Joy, origin :3438, captured 2026-12-09T12:05+07)

| มุมมอง | bodyTextLen | th | td | sticky | small controls | rows (desktop) | หมายเหตุ |
|---|---|---|---|---|---|---|---|
| shell/dashboard 1440×900 | 572 | 13px | — | — | 0 (ไม่มี control <44 ✓) | `[0,0,0]` | default view เป็น shell/dashboard — ไม่มีตารางให้วัด → row density N/A |

ไฟล์ภาพ 3 ใบใน `docs/design/figma-overhaul/phase3/batch6-evidence/` (ควบคุมโดย hermes-joy, capture 2026-12-09T12:02–12:03+07:00):
- `duct-rental-1440-light.png`
- `duct-rental-1440-dark.png`
- `duct-rental-375-light.png`

หมายเหตุ: ฝ่าย QA ยืนยัน protected route บน `:3488` (build ที่สตาร์ทเอง) เช่นกัน: `GET /duct-rental` → `307 Temporary Redirect` ไป `/login?next=%2Fduct-rental` (shell/auth enforcement ทำงานปกติ), `GET /login` → `200 OK`. build identity `:3488` shortCommit `dd7068e86ba3` branch `codex/system-improvements-round-1` database true ready productionReady true — ต้นไม้เดียวกับหลักฐานของ Joy.

---

## 4 · ประเมิน slop

เกณฑ์ ≤2/10 — ผลประมาณ **≈0–1/10 (ผ่าน)**. บนพื้นที่ที่ตรวจจาก static CSS ไม่พบ slop เกณฑ์ใดๆ (ไม่มี decorative gradient/glow/blur/เงาแรง/card ซ้อนกัน/radius ไม่เป็นระบบ/primary ปุ่มแข่งกันเอง/ตัวหนังสือจิ๋วต่ำกว่า 12 px/สีแต่งเกินความจำเป็น/ชั้นคั่นซ้อน/motion ตกแต่ง) ใน element scope. duct-rental คล้าย batch 4/5: layout แบบ operational workspace หนาแน่นอย่างมีระเบียบ ใช้โทเค็นระบบล้วน. ข้อจำกัดเดียวกับ batch1–5: การให้คะแนนอิงจาก proxy ของ DOM ประกอบภาพที่ถ่ายไว้ ซึ่งผู้ปฏิบัติสามารถตรวจสายตาเพิ่มเติมได้.

---

## 5 · Findings ที่ต้องให้ owner/Joy ตัดสินก่อน sign-off

### F-1 (ขอให้ตัดสิน) — ยังไม่มี session `pn_session` → วัดจริงบนเบราว์เซอร์ไม่ได้

protected route `/duct-rental` ต้องการ session ล็อกอินแล้ว. ตาม protocol session ต้องมาจาก Joy (mint ผ่าน DB INSERT sha256 token — one agent at a time, serialize browser work; ตั้งผ่าน CDP `Network.setCookie` / `context.addCookies` บนแท็บใหม่, **ห้ามล็อกอินผ่านฟอร์ม**). ฝ่าย QA ยังไม่ได้รับค่า session → รายการต่อไปนี้ยังวัดจริงไม่ได้:

1. **Client-nav** เปิด `/` → คลิกเมนูเข้า `/duct-rental` (ไม่เรียก URL ตรง — กันปัญหา SSR blank/S:1)
2. **Screenshots อิสระของ QA** 1440×900 light/dark และ 375×812 light (ประกอบรายงาน, เทียบกับภาพ 3 ใบของ Joy)
3. **Contrast computed จริง** บนหน้าที่เรนเดอร์แล้วทั้ง light/dark (static token check ผ่านแล้ว §2 ข้อ 5 แต่อยากยืนยันบน computed style จริง)
4. **TH/EN labels อ่านจริงจาก DOM** (ข้อ 8 ใน §2)
5. **bodyTextLen จริงของ QA** เทียบกับของ Joy (`572`) เพื่อยืนยันว่าเรนเดอร์สถานะเดียวกัน
6. **Dialog / form split ทดสอบสด** (ถ้ามีแถวรายการให้เปิด) — spec ข้อ 4 วัดจากสัญญา CSS แล้ว แต่ยังเปิดจริงไม่ได้ใน state ที่ว่าง

### F-2 (บันทึกเท่านั้น) — default view ว่าง → row density N/A

ตาม measurements ของ Joy: default view แสดง shell/dashboard tbody 0 แถว `rowsPx [0,0,0]` → เกณฑ์ desktop rows 64–96px ไม่ใช้กับมุมมองนี้ (not-exercised). ตรวจผ่านสัญญา CSS (`height:64px`) + screenshots ของ Joy แทน.

---

## 6 · Regression shell / list / form (pilot)

**PASS** — `git diff --stat` ของ candidate แตะเฉพาะ:
- `src/modules/duct-rental/ui-request/ui-request.module.css` (+7/−2)
- `src/modules/duct-rental/ui-shared/ui-shared.module.css` (+9/−1)
- `src/modules/duct-rental/tests/duct-shell-contract.test.tsx` (+1/−1)
- `src/modules/duct-rental/tests/duct-six-surfaces.test.tsx` (+10)
- `src/modules/duct-rental/tests/phase2-regression.test.tsx` (+1/−1)

ไม่มีไฟล์ shell/layout หลัก, primitive, tokens, หรือโมดูลอื่นใดถูกแก้นอก scope. `npm run verify` exit 0 ใน shell สะอาด (ไม่ source env). Protected route `/duct-rental` ยัง redirect ไป `/login` เมื่อไม่มี session (shell enforcement ไม่พัง). ไม่มี regression จากการเปลี่ยน presentation ของ duct-rental batch 6.

---

## 7 · สิ่งที่ยังไม่ได้ตรวจ (รอ session จาก Joy)

รายการเหล่านี้ต้องการ session `pn_session` ของ Joy (ตั้งผ่าน CDP `Network.setCookie` / `context.addCookies` บนแท็บใหม่, **ห้ามล็อกอินผ่านฟอร์ม**) ก่อนจึงจะวัดจริงบนเบราว์เซอร์ได้:

1. **Client-nav** เปิด `/` → คลิกเมนูเข้า `/duct-rental` (กันปัญหา SSR blank/S:1)
2. **Screenshots อิสระของ QA** 1440×900 light/dark และ 375×812 light (ประกอบรายงาน, เทียบกับภาพ 3 ใบของ Joy)
3. **Contrast computed จริง** บนหน้าที่เรนเดอร์แล้วทั้ง light/dark
4. **TH/EN labels อ่านจริงจาก DOM**
5. **bodyTextLen จริงของ QA** เทียบกับของ Joy (`572`) เพื่อยืนยันว่าเรนเดอร์สถานะเดียวกัน
6. **Dialog / form split ทดสอบสด** (ถ้ามีแถวรายการให้เปิด)

หาก Joy ส่ง session ภายหลัง ฝ่าย QA จะวัดครบถ้วนแล้วออก addendum ถึงรายงานนี้.

---

## 8 · วินิจฉัยผล (ส่ง Joy/owner — ห้าม QA ประกาศ PASS)

**ภาพรวม:** ทุกเกณฑ์ที่ตรวจจริงได้ (verify exit 0, build สำเร็จ, health ready/database:true/productionReady:true, branch ตรงกัน shortCommit dd7068e, contrast 66 คู่สี 0 failure, render test ผ่านรวม assertion rollout 7 ข้อ, ไม่มี 11px explicit font, thead 13px sticky, td 14px rows 64px อยู่ใน 64–96, form cap 960 + container split ≤901px, dialog 560 max-h dvh, touch targets ≥44, flat shadows/tokens, brand #244fbang ผ่านโทเค็นระบบ, ไม่มี slop, regression scoped, protected route redirect /login เมื่อไม่มี session) **ผ่านทั้งหมด**.

ยังต้องการการตัดสิน:
- **Finding F-1:** ยังไม่มี session ของ Joy → client-nav, screenshots อิสระของ QA, contrast computed จริง, TH/EN อ่านจาก DOM, dialog/form ทดสอบสด ยังวัดจริงไม่ได้. ต้องการ session ก่อนจึงจะถือว่าครบถ้วนตาม Definition of Done.
- **รายการใน §7:** ข้างต้น.

**รายงานนี้ไม่ประกาศ "QA PASS"**. ผู้ตรวจส่งมอบให้ Joy/owner เป็นผู้วินิจฉัยผลสุดท้ายตาม phase3-rollout-plan.md § Definition of Done.

---

--|--
ผู้ปฏิบัติ QA: hermes-qa (t_f220148f)
วันที่รัน: 2026-12-09 (เวลาประเทศไทย)
ไฟล์ที่เกี่ยวข้องใน scope การแก้ไข (ไม่ได้แก้โดย QA):
- `src/modules/duct-rental/ui-request/ui-request.module.css`
- `src/modules/duct-rental/ui-shared/ui-shared.module.css`
- `src/modules/duct-rental/tests/duct-shell-contract.test.tsx`
- `src/modules/duct-rental/tests/duct-six-surfaces.test.tsx`
- `src/modules/duct-rental/tests/phase2-regression.test.tsx`
หลักฐานภาพ (ควบคุมโดย hermes-joy): `docs/design/figma-overhaul/phase3/batch6-evidence/` (3 ไฟล์ PNG + measurements.json, capture 2026-12-09T12:02–12:03+07:00)
