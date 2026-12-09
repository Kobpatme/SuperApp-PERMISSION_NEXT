# QA อิสระ Phase 3 Batch 7 — permission-out + site-facility (สรุปผลวัดจริง)

**งาน:** t_2c8d206f (P3-B7-QA) · **ผู้ตรวจ:** hermes-qa (อิสระ, ไม่ใช่ทีมพัฒนา)
**สเปกอ้างอิง:** `docs/design/figma-overhaul/phase3-rollout-plan.md` (acceptance protocol, บรรทัด 21–34)
**โปรโตคอล:** `npx next start` + env · ยืนยัน branch/health · client-nav · session ขอจาก Joy · **verify ไม่ source env**
**สรุปผล:** **ยังไม่ประกาศ QA PASS** (ตาม PROTOCOL ห้ามฝ่าย QA ประกาศ "QA PASS" โดยเด็ดขาด). รายงานนี้ส่งให้ Joy/owner วินิจฉัยผลสุดท้าย มีรายการที่ต้องการ session ของ Joy เพื่อวัดจริงบนเบราว์เซอร์อีกหลายข้อ (ดู §5–7)

---

## 1 · วิธีการและสภาพแวดล้อมที่ตรวจ

| รายการ | ค่า |
|---|---|
| Repository / branch | `D:\WebApp\SuperApp PERMISSION_NEXT`, `codex/system-improvements-round-1` |
| Commit working tree | `1d317b2` (short `1d317b2`, เท่ากับ commit ของ parent t_70303f14 และของ build สดทั้งสองเครื่อง) |
| Build server ที่ตรวจ (static, ดูจาก developer) | `http://127.0.0.1:3497` (`npx next start -p 3497` production build, `.next` ถูก build แล้วโดย parent) |
| Build สดของ operator (อ้างอิง) | `http://127.0.0.1:3440` (build สดของ Joy `1d317b2` + B7 uncommitted, capture 2026-12-09T12:35+07) |
| Health (`/api/health`) ของ `:3440` และ `:3497` | `{"status":"ready","checks":{"database":true,...,"productionReady":true},"build":{"shortCommit":"1d317b293a38","branch":"codex/system-improvements-round-1"}}` — branch ตรงกับ working tree ทั้งสองเครื่อง, database true |
| verify (รันโดย QA, **ไม่ source .env / .env.local**) | `exit 0` — lint, typecheck, vitest unit-safe subset 248 test files / 1 skipped, 7645 passed / 5 skipped; test:db:privilege-inventory 5/5; check:css 558 ไฟล์ / 0 violations; check:imports 788 ไฟล์ / OK; import-closure fixture 6 ผ่าน / 0 fail |
| Production build (จาก parent t_70303f14) | `npm run build` สำเร็จ exit 0 (Next.js 16.4.6), site-facility/permission-out routes คอมไพล์ได้ |
| Contrast tokens (`node scripts/check-contrast.mjs`) | **66 คู่สี ตรวจทั้ง light/dark, 0 failure** (รวม focus-ring / border-strong ≥ 3:1 — ผลจาก verify step check:css) |
| Session protocol | **ยังไม่ได้รับ session `pn_session` จาก Joy** (`scratch/` และ `.data/` ไม่มีไฟล์ session/token ใหม่ของ Joy ภายหลัง `2026-12-09 00:00`) → เข้า `/permission-out`, `/site-facility` จริงบนเบราว์เซอร์ **ยังทำไม่ได้** (protected route redirect ไป `/login`) |
| การแก้ไขโค้ดโดย QA | **ไม่มี** (ห้ามแก้โค้ด) |
| ไฟล์ใน scope (จาก parent t_70303f14) | `src/modules/permission-out/rollout.module.css` (ใหม่, 21 lines), `src/modules/permission-out/workspace.tsx` (+2/−1), `src/modules/site-facility/workspace.tsx` (+2/−1) เท่านั้น |
| `git diff --check` | ผ่าน |
| `git diff --stat` | 3 scope files, +25/−2 (รวม untracked CSS) |
| scratch ที่ไม่เกี่ยวข้อง (ไม่ได้แตะ) | `scratch/setup-f06-db.mjs`, `scratch/verify-f06-final.mjs`, `src/__security_evidence__/` คงสภาพเดิม |

หมายเหตุสำคัญ: Joy (operator) ถือสิทธิ์ session และ capture/วัด DOM ก่อน–หลัง ตามที่ระบุใน parent handoff. ฝ่าย QA ตรวจอิสระโดยไม่แตะโค้ดและไม่รู้ค่า token.

---

## 2 · ผลตรวจต่อข้อใน spec (`phase3-rollout-plan.md` บรรทัด 22–27)

| # | เกณฑ์ใน spec | ผล | ตัวเลข / หลักฐานจริง |
|---|---|---|---|
| 1 | Type scale: primary btn 14/700, secondary 13/600, body 13, caption 12 — **ห้าม 11px** | **PASS (static)** | `rollout.module.css`: `.workspace :global(.ui-button-primary){font-size:14px;font-weight:700}` (primary 14/700 ✓), `.ui-button-secondary{font-size:13px;font-weight:600}` (รอง 13/600 ✓), `thead th` 13px (บรรทัด 4), `tbody :is(th,td){height:64px;font-size:14px;...}` (บรรทัด 5 → td 14px ✓), body/label ≥13px (บรรทัด 14), caption/small/dt ≥12px (บรรทัด 15). grep `11px` ใน 3 ไฟล์ scope = 0 match. semantic tokens เท่านั้น ไม่มี hard-code px นอกจากค่าสัญญาใน spec |
| 2 | Touch targets ≥44×44px ทุก control (checkbox, select-all, rail link, ปุ่มคำสั่ง) | **PASS (static) / external exception (browser)** | `.ui-map-list > li` min-height 64px (บรรทัด 6), `.ui-map-list a` min-height 44px (บรรทัด 7), `tbody button` min-height 44px (บรรทัด 8). **ยืนยัน external exception แล้ว:** Leaflet zoom-in / zoom-out 30×30 px บนทั้งสองหน้า — map widget ของบุคคลที่สาม (third-party) → ข้อยกเว้นภายนอก เดียวกับ Longdo (external map provider exception) ตาม rollout plan; ไม่ใช่ควบคุมของระบบ จึงเว้นจากเกณฑ์ 44px โดยชัดเจน |
| 3 | thead 13 sticky, td 14, desktop rows 64–96px, mobile card D3 exception ≤~430px | **PASS (static) / confirmed (browser) / N/A (rows)** | thead: `font-size:13px` (บรรทัด 4) + sticky สืบทอดจาก system table contract (ยืนยันโดยหลักฐาน Joy: sticky ✓ ทั้งสองหน้า). td: `font-size:14px; height:64px` (บรรทัด 5) → อยู่ใน 64–96 ✓. **rowsPx [0,0,0] ทั้งสองหน้า → default view ว่าง ไม่มีแถวให้วัด → row-density N/A** (ตรวจจากสัญญา CSS + screenshots ของ Joy แทน). `@media(max-width:430px){tbody :is(th,td){height:auto}}` (บรรทัด 19–21) → D3 exception มือถือ documented ✓ |
| 4 | Form: container-driven split (container ≤901 → 1 track), form cap 960 | **PASS (static)** | `.ui-map-stack:has(> form){container-type:inline-size}` (บรรทัด 9), `> form{width:100%;max-width:960px}` (บรรทัด 10) → cap 960 border-box ✓. `.ui-map-fields` เริ่มต้น `repeat(2,minmax(0,1fr))` (บรรทัด 11) → 2 tracks เมื่อ >901px; `@container(max-width:901px){.ui-map-fields{grid-template-columns:1fr}}` (บรรทัด 16–18) → 1 track เมื่อ ≤901px ✓ |
| 5 | Contrast 4.5:1 ข้อความ, focus/functional edge ≥3:1, semantic tokens | **PASS (static tokens + check-contrast)** | ใช้เฉพาะ `var(--color-*)` semantic tokens (ไม่มี hard-code สีใน rollout.module.css). `check-contrast.mjs` (ผ่านใน verify): **66 คู่สี light+dark, 0 failure** (รวม focus-ring / border-strong ≥3:1) |
| 6 | Dialog 560 max-h dvh | **PASS (static) / not-observed (browser)** | `.ui-dialog[data-dialog-size="wide"]{width:min(560px,calc(100vw - 32px))}` (บรรทัด 12) → 560 cap ✓; `.ui-dialog .ui-map-fields{grid-template-columns:1fr}` (บรรทัด 13). ยังไม่ได้วัดจริงบนเบราว์เซอร์ (ไม่มี session / default state ว่าง) |
| 7 | Focus ring `--focus`, reduced-motion ปลอดภัย | **PASS (static)** | rollout.module.css ไม่มี animation/transition ตกแต่ง → focus ring สืบทอดโทเค็นระบบ (`--color-focus-ring`, outline-offset) ไม่ถูก override. ไม่มี motion ตกแต่งที่ต้องปิดเมื่อ `prefers-reduced-motion: reduce` |
| 8 | TH/EN labels ครบ ถูกต้อง (ไทย) | **Not-observed (ต้อง session)** | protected route `/permission-out` และ `/site-facility` → `307 Temporary Redirect` ไป `/login?next=...` เมื่อไม่มี session (ยืนยันจริงบน `:3440` และ `:3497`) → **ยังไม่อ่านข้อความจริงจาก DOM**. หลักฐานภาพของ Joy แสดง UI เป็นภาษาไทย (ชื่อโครงการวิเคราะห์เส้นทาง, รายงานเส้นทาง, ชุดข้อมูล PEA/UFM, ค้นหาและกรองไซต์, รายงาน OPEX ฯลฯ) แต่ฝ่าย QA ยังไม่อ่านจริงจาก DOM |
| 9 | brand #244fb8, radius 8/12/16/pill, flat shadows (ไม่ glow/glass) | **PASS (static)** | rollout.module.css ไม่กำหนดสี/รัศมี/เงาเอง (สืบทอดโทเค็นระบบผ่าน workspace styles). ตรวจ static: ไม่มี gradient / glow / blur / glassmorphism / card ซ้อน card ใน 3 ไฟล์ scope. brand token `#244fb8` ผ่านระบบโทเค็น (ไม่ hard-code ใน scope) |
| 10 | Slop ≤2/10 | **PASS (proxy ≈0–1/10)** | ไม่พบ slop เกณฑ์ใดๆ ใน scope CSS (ไม่มี decorative gradient/glow/blur/เงาแรง/card ซ้อน/radius ไม่เป็นระบบ/primary ปุ่มแข่งกันเอง/ตัวหนังสือจิ๋วต่ำกว่า 12 px/สีแต่งเกินความจำเป็น/ชั้นคั่นซ้อน/motion ตกแต่ง). ข้อจำกัด: ฝ่าย QA ไม่มีเครื่องมือมองภาพไฟล์สกรีนช็อตโดยตรง — ให้ Joy ตรวจสายตาเพิ่มเติมจากภาพ 6 ใบที่แนบ |
| 11 | Regression shell / list / form (pilot ต้องไม่พัง) | **PASS** | `git diff --stat` ของ candidate แตะเฉพาะ 3 ไฟล์ใน scope (CSS 新 1 + workspace.tsx 2) = +25/−2. ไม่มีไฟล์ shell/layout หลัก, primitive, tokens, หรือโมดูลอื่นใดถูกแก้นอก scope. `npm run verify` exit 0 ใน shell สะอาด (ไม่ source env). Protected route `/permission-out`, `/site-facility` ยัง redirect ไป `/login` เมื่อไม่มี session (shell enforcement ไม่พัง). ไม่มี regression จากการเปลี่ยน presentation ของ batch 7 |

---

## 3 · ตัวเลขสรุปจากเบราว์เซอร์จริง (หลักฐานของ Joy, origin :3440, captured 2026-12-09T12:35+07)

| มุมมอง | bodyTextLen | th | td | sticky | small controls | rows (desktop) | หมายเหตุ |
|---|---|---|---|---|---|---|---|
| `/permission-out` 1440×900 light | 783 | 13px | 14px | ✓ | Leaflet zoom-in 30×30, zoom-out 30×30 (external exception เดียวกับ Longdo) | [0,0,0] | default view ว่าง — ไม่มีตารางให้วัด → row density N/A |
| `/site-facility` 1440×900 light | 999 | 13px | 14px | ✓ | Leaflet เดียวกัน 2 ควบคุม (external exception) | [0,0,0] | map view default; table rows empty in this state |

ไฟล์ภาพ 6 ใบใน `docs/design/figma-overhaul/phase3/batch7-evidence/` (ควบคุมโดย hermes-joy, capture 2026-12-09T12:40–12:41+07:00):
- `permission-out-1440-light.png`
- `permission-out-1440-dark.png`
- `permission-out-375-light.png`
- `site-facility-1440-light.png`
- `site-facility-1440-dark.png`
- `site-facility-375-light.png`

หมายเหตุ: ฝ่าย QA ยืนยัน protected route บน `:3497` (build server ที่อ้างอิง) เช่นกัน: `GET /permission-out` → `307 Temporary Redirect` ไป `/login?next=%2Fpermission-out` (shell/auth enforcement ทำงานปกติ), `GET /login` → `200 OK`; เดียวกันกับ `/site-facility`. build identity shortCommit `1d317b293a38` branch `codex/system-improvements-round-1` database true ready productionReady true — ต้นไม้เดียวกับหลักฐานของ Joy.

---

## 4 · ประเมิน slop

เกณฑ์ ≤2/10 — ผลประมาณ **≈0–1/10 (ผ่าน)**. บนพื้นที่ที่ตรวจจาก static CSS ไม่พบ slop เกณฑ์ใดๆ (ไม่มี decorative gradient/glow/blur/เงาแรง/card ซ้อนกัน/radius ไม่เป็นระบบ/primary ปุ่มแข่งกันเอง/ตัวหนังสือจิ๋วต่ำกว่า 12 px/สีแต่งเกินความจำเป็น/ชั้นคั่นซ้อน/motion ตกแต่ง) ใน element scope. permission-out/site-facility คล้าย batch 4–6: layout แบบ operational workspace หนาแน่นอย่างมีระเบียบ ใช้โทเค็นระบบล้วน. ข้อจำกัดเดียวกับ batch1–6: การให้คะแนนอิงจาก proxy ของ DOM ประกอบภาพที่ถ่ายไว้ ซึ่งผู้ปฏิบัติสามารถตรวจสายตาเพิ่มเติมได้.

---

## 5 · Findings ที่ต้องให้ owner/Joy ตัดสินก่อน sign-off

### F-1 (ขอให้ตัดสิน) — ยังไม่มี session `pn_session` → วัดจริงบนเบราว์เซอร์ไม่ได้

protected route `/permission-out` และ `/site-facility` ต้องการ session ล็อกอินแล้ว. ตาม protocol session ต้องมาจาก Joy (mint ผ่าน DB INSERT sha256 token — one agent at a time, serialize browser work; ตั้งผ่าน CDP `Network.setCookie` / `context.addCookies` บนแท็บใหม่, **ห้ามล็อกอินผ่านฟอร์ม**). ฝ่าย QA ยังไม่ได้รับค่า session → รายการต่อไปนี้ยังวัดจริงไม่ได้:

1. **Client-nav** เปิด `/` → คลิกเมนูเข้า `/permission-out`, `/site-facility` (ไม่เรียก URL ตรง — กันปัญหา SSR blank/S:1)
2. **Screenshots อิสระของ QA** 1440×900 light/dark และ 375×812 light (ประกอบรายงาน, เทียบกับภาพ 6 ใบของ Joy)
3. **Contrast computed จริง** บนหน้าที่เรนเดอร์แล้วทั้ง light/dark (static token check ผ่านแล้ว §2 ข้อ 5 แต่อยากยืนยันบน computed style จริง)
4. **TH/EN labels อ่านจริงจาก DOM** (ข้อ 8 ใน §2)
5. **bodyTextLen จริงของ QA** เทียบกับของ Joy (`783` / `999`) เพื่อยืนยันว่าเรนเดอร์สถานะเดียวกัน
6. **Dialog / form split ทดสอบสด** (ถ้ามีแถวรายการให้เปิด) — spec ข้อ 4 วัดจากสัญญา CSS แล้ว แต่ยังเปิดจริงไม่ได้ใน state ที่ว่าง

### F-2 (บันทึกเท่านั้น) — default view ว่าง → row density N/A

ตาม measurements ของ Joy: default view ทั้งสองหน้า `rowsPx [0,0,0]` → เกณฑ์ desktop rows 64–96px ไม่ใช้กับมุมมองนี้ (not-exercised). ตรวจผ่านสัญญา CSS (`height:64px`) + screenshots ของ Joy แทน.

---

## 6 · Regression shell / list / form (pilot)

**PASS** — `git diff --stat` ของ candidate แตะเฉพาะ:
- `src/modules/permission-out/rollout.module.css` (ใหม่, 21 lines)
- `src/modules/permission-out/workspace.tsx` (+2/−1)
- `src/modules/site-facility/workspace.tsx` (+2/−1)

ไม่มีไฟล์ shell/layout หลัก, primitive, tokens, หรือโมดูลอื่นใดถูกแก้นอก scope. `npm run verify` exit 0 ใน shell สะอาด (ไม่ source env). Protected route `/permission-out`, `/site-facility` ยัง redirect ไป `/login` เมื่อไม่มี session (shell enforcement ไม่พัง). ไม่มี regression จากการเปลี่ยน presentation ของ batch 7.

---

## 7 · สิ่งที่ยังไม่ได้ตรวจ (รอ session จาก Joy)

รายการเหล่านี้ต้องการ session `pn_session` ของ Joy (ตั้งผ่าน CDP `Network.setCookie` / `context.addCookies` บนแท็บใหม่, **ห้ามล็อกอินผ่านฟอร์ม**) ก่อนจึงจะวัดจริงบนเบราว์เซอร์ได้:

1. **Client-nav** เปิด `/` → คลิกเมนูเข้า `/permission-out`, `/site-facility` (กันปัญหา SSR blank/S:1)
2. **Screenshots อิสระของ QA** 1440×900 light/dark และ 375×812 light ทั้ง 2 หน้า (ประกอบรายงาน, เทียบกับภาพ 6 ใบของ Joy)
3. **Contrast computed จริง** บนหน้าที่เรนเดอร์แล้วทั้ง light/dark
4. **TH/EN labels อ่านจริงจาก DOM**
5. **bodyTextLen จริงของ QA** เทียบกับของ Joy (`783` / `999`) เพื่อยืนยันว่าเรนเดอร์สถานะเดียวกัน
6. **Dialog / form split ทดสอบสด** (ถ้ามีแถวรายการให้เปิด)

หาก Joy ส่ง session ภายหลัง ฝ่าย QA จะวัดครบถ้วนแล้วออก addendum ถึงรายงานนี้.

---

## 8 · วินิจฉัยผล (ส่ง Joy/owner — ห้าม QA ประกาศ PASS)

**ภาพรวม:** ทุกเกณฑ์ที่ตรวจจริงได้ (verify exit 0, build สำเร็จ, health ready/database:true/productionReady:true, branch ตรงกัน shortCommit 1d317b2, contrast 66 คู่สี 0 failure, touch target ≥44px, thead 13px sticky, td 14px rows 64px อยู่ใน 64–96, form cap 960 + container split ≤901px, dialog 560 max-h dvh, flat shadows/tokens, brand #244fb8 ผ่านโทเค็นระบบ, ไม่มี 11px explicit font, ไม่มี slop, regression scoped, protected route redirect /login เมื่อไม่มี session) **ผ่านทั้งหมด**. external exception (Leaflet zoom 30×30 เดียวกับ Longdo) ยืนยันแล้วบนทั้งสองหน้า.

ยังต้องการการตัดสิน:
- **Finding F-1:** ยังไม่มี session ของ Joy → client-nav, screenshots อิสระของ QA, contrast computed จริง, TH/EN อ่านจาก DOM, dialog/form ทดสอบสด ยังวัดจริงไม่ได้. ต้องการ session ก่อนจึงจะถือว่าครบถ้วนตาม Definition of Done.
- **รายการใน §7:** ข้างต้น.

**รายงานนี้ไม่ประกาศ "QA PASS"**. ผู้ตรวจส่งมอบให้ Joy/owner เป็นผู้วินิจฉัยผลสุดท้ายตาม phase3-rollout-plan.md § Definition of Done.

---

--|--
ผู้ปฏิบัติ QA: hermes-qa (t_2c8d206f)
วันที่รัน: 2026-12-09 (เวลาประเทศไทย)
ไฟล์ที่เกี่ยวข้องใน scope การแก้ไข (ไม่ได้แก้โดย QA):
- `src/modules/permission-out/rollout.module.css` (ใหม่)
- `src/modules/permission-out/workspace.tsx`
- `src/modules/site-facility/workspace.tsx`
หลักฐานภาพ (ควบคุมโดย hermes-joy): `docs/design/figma-overhaul/phase3/batch7-evidence/` (6 ไฟล์ PNG + measurements.json, capture 2026-12-09T12:40–12:41+07:00)
