# QA อิสระ Phase 3 Batch 3 — work / KPI (สรุปผลวัดจริง)

**งาน:** t_d4028b3f (P3-B3-QA) · **ผู้ตรวจ:** hermes-qa (อิสระ, ไม่ใช่ทีมพัฒนา)
**สเปกอ้างอิง:** `docs/design/figma-overhaul/phase3-rollout-plan.md` (acceptance protocol, บรรทัด 21–34)
**โปรโตคอล:** `npx next start` + env · ยืนยัน branch/health · client-nav · session ขอจาก Joy · **verify ไม่ source env**
**สรุปผล:** **ยังไม่ประกาศ QA PASS** (ตาม PROTOCOL ห้ามฝ่าย QA ประกาศ "QA PASS" โดยเด็ดขาด). รายงานนี้ส่งให้ Joy/owner วินิจฉัยผลสุดท้าย มี **1 finding (rows 117px เกินขอบบน 96px บน /work/team)** ให้ตัดสิน และยังมีรายการที่ต้องการ session ของ Joy เพื่อวัดจริงบนเบราว์เซอร์อีกหลายข้อ (ดู §8)

---

## 1 · วิธีการและสภาพแวดล้อมที่ตรวจ

| รายการ | ค่า |
|---|---|
| Repository / branch | `D:\WebApp\SuperApp PERMISSION_NEXT`, `codex/system-improvements-round-1` |
| Commit working tree | `3f6f32c1d092bb311248b1d5f3264e4470844e27` (short `3f6f32c`, เท่ากับ commit ของ parent t_f1b8a576 และของ build สด) |
| Build server ที่ตรวจ | `http://127.0.0.1:3471` (`npx next start` production build, ทำงานอยู่แล้วก่อนเข้างาน) |
| Health (`/api/health`) | `{"status":"ready","checks":{"database":true,...,"productionReady":true},"build":{"shortCommit":"3f6f32c1d092","branch":"codex/system-improvements-round-1"}}` — branch ตรงกับ working tree |
| verify (รันโดย QA, **ไม่ source .env / .env.local**) | `exit 0` — lint, typecheck, vitest unit-safe subset, test:db:privilege-inventory 5/5, check:css 557 ไฟล์ / 0 violations, check:imports 788 ไฟล์ / OK |
| Production build (จาก parent t_f1b8a576) | `npm run build` สำเร็จ exit 0, work routes คอมไพล์ได้ |
| Contrast tokens (`node scripts/check-contrast.mjs`) | **66 คู่สี ตรวจทั้ง light/dark, 0 failure** (รวม focus-ring / border-strong ≥ 3:1) |
| Session protocol | **ยังไม่ได้รับ session `pn_session` จาก Joy** (ไฟล์ `scratch/qa-cookies/cookie-admin.json` ค่า `null`, ไม่มีไฟล์ session/token ใหม่ของ Joy ใน `scratch/` หรือ `.data/` ภายหลัง `2026-12-09 00:00`) → เข้า `/work`, `/work/team`, `/work/kpi` จริงบนเบราว์เซอร์ **ยังทำไม่ได้** |
| การแก้ไขโค้ดโดย QA | **ไม่มี** (ห้ามแก้โค้ด) |
| ไฟล์ใน scope (จาก parent t_f1b8a576) | `src/features/work/screens/work-composition.module.css`, `src/features/work/screens/work-list.module.css` เท่านั้น |
| `git diff --check` | ผ่าน |
| `git diff --stat` | 2 ไฟล์ CSS, +18/−0 |

หมายเหตุสำคัญ: Joy (operator) ถือสิทธิ์ session และ capture/วัด DOM ก่อน–หลัง ตามที่ระบุใน parent handoff. ฝ่าย QA ตรวจอิสระโดยไม่แตะโค้ดและไม่รู้ค่า token.

---

## 2 · ผลตรวจต่อข้อใน spec (`phase3-rollout-plan.md` บรรทัด 22–27)

| # | เกณฑ์ใน spec | ผล | ตัวเลข / หลักฐานจริง |
|---|---|---|---|
| 1 | Type scale: primary btn 14/700, secondary 13/600, body 13, caption 12 — **ห้าม 11px** | **PASS (static)** | `work-composition.module.css`: `.work-rollout-assignment .ui-button-primary { font-size:14px; font-weight:700; }` (line 62); `.work-person-head > strong small { font-size:var(--text-caption); }` (caption 12px, line 18); `.commandForm input/select/textarea min-height 44px, font:inherit` (line 72). `work-list.module.css`: rollout content `th` 13px / `td` 14px (line 47–48), `.panelTitle h2` body-strong/700 (line 16), `.count`/`.scope`/`.filterGrid label`/`.listMeta` caption (12px). ไม่พบค่า `11px` ใน 2 ไฟล์ scope (`--text-micro 11px` ในโทเค็นระบบไม่ถูกอ้างอิงใน work scope) |
| 2 | Touch targets ≥44×44px ทุก control (checkbox, select-all, rail link, ปุ่มคำสั่ง) | **PASS (static)** | `min-height:var(--size-control-touch)` (=44px) บน `.work-job-toggle` (line 22), `.work-job-task summary` (line 31), `.ui-button-primary` (line 62), commandForm controls (line 72). `work-list`: `.btn-primary` 44px (line 5), `.advanced summary` 44px (line 28), select/pagination 44px (line 31, 54), checkbox 44×44px (line 49, 62–63), `.work-action-row button` 44px (line 42, 101 mobile) |
| 3 | thead 13px sticky, td 14px, desktop rows 64–96px, mobile card D3 exception ≤~430px | **PASS / FAIL(finding)** | thead: `position:sticky; inset-block-start:0; z-index:1; font-size:13px` ✓ (`[data-work-rollout-content]` line 47). td: `height:64px; font-size:14px` ✓ (line 48). **desktop rows วัดจริงโดย Joy บน :3430: `/work/team` = [117,117,117] px → เกินขอบบน 96px อยู่ 21 px → Finding F-1** (`/work` และ `/work/kpi` ตารางซ่อนใน state นี้ → rows [0,0,0], not-observed สำหรับวัดจริงแถว) |
| 4 | Form: container-driven split (container ≤901 → 1 track), form cap 960 | **PASS (static)** | `.work-rollout-assignment { width:min(100%,960px); margin-inline:auto; container-type:inline-size; }` (line 56) → cap 960 border-box. `.ui-form-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }` เริ่มต้น 2 track; `@container (max-width:901px) { grid-template-columns:minmax(0,1fr); ... }` → 1 track เมื่อ ≤901px (line 58–61) |
| 5 | Contrast 4.5:1 ข้อความ, focus/functional edge ≥3:1, semantic tokens | **PASS (static tokens)** | ใช้เฉพาะ semantic tokens (`var(--color-text)`/`--color-text-muted`/`--color-brand` ฯลฯ) บนพื้นผิวระบบ ไม่มี hard-code สี. `check-contrast.mjs`: **66 คู่สี light+dark, 0 failure** (รวม focus-ring/border-strong ≥3:1) |
| 6 | Focus ring `--focus`, reduced-motion ปลอดภัย | **PASS (static)** | ไม่มีการ override focus ring ใน work CSS → สืบทอดโทเค็นระบบ (`--focus`, offset 2px). ไม่มี transition/animation ตกแต่งใน scope ยกเว้น `.work-create-dialog { animation-name:workDialogEnter; }` (opacity เท่านั้น, ไม่กำหนด duration → ไม่มี motion จริง; ไม่ถูกปิดก็ไม่มีผลรบกวนเมื่อ `prefers-reduced-motion: reduce`) |
| 7 | TH/EN labels ครบ ถูกต้อง (ไทย) | **Not-observed (ต้อง session)** | ยังไม่ได้อ่านข้อความจริงจากหน้าเรนเดอร์ (ไม่มี session). หลักฐานภาพของ Joy แสดง UI เป็นภาษาไทย (เช่น "งานของฉัน") แต่ฝ่าย QA ยังไม่อ่านจริงจาก DOM |
| 8 | brand #244fb8, radius 8/12/16/pill, flat shadows (ไม่ glow/glass) | **PASS (static)** | ใช้ `var(--color-brand)`, `var(--radius-lg/xl)`, `var(--shadow-raised)` เท่านั้น. KPI/people cards: `box-shadow:none` (line 63) → แบนราบตาม "flat KPI/people cards". ไม่มี gradient / glow / blur / glassmorphism / card ซ้อน card ใน 2 ไฟล์ scope |
| 9 | Slop ≤2/10 | **PASS (proxy ≈1/10)** | ประเมินจาก static CSS + ภาพหลักฐาน 9 ใบของ Joy: ไม่พบ decorative gradient/glow/blur/เงาแรง/card ซ้อน/radius ไม่เป็นระบบ/primary แข่งกัน/ตัวหนังสือจิ๋วต่ำกว่า 12px/สีแต่งเกิน/ชั้นคั่นซ้ำ/motion ตกแต่ง ใน element scope. ข้อจำกัด: ฝ่าย QA ไม่มีเครื่องมือมองภาพไฟล์สกรีนช็อตโดยตรง — ให้ Joy ตรวจสายตาเพิ่มเติมจากภาพ 9 ใบที่แนบ |

---

## 3 · ตัวเลขสรุปจากเบราว์เซอร์จริง (หลักฐานของ Joy, origin :3430, captured 2026-12-09T10:45+07)

| หน้า | bodyTextLen | th | td | sticky | minButton | rows (desktop) | หมายเหตุ |
|---|---|---|---|---|---|---|---|
| `/work` | 1,145 | 13px | 14px | ✓ | — | [0,0,0] | ตารางซ่อนใน state นี้ — ประเมินจาก layout ที่เห็น |
| `/work/team` | 1,526 | 13px | 14px | ✓ | 44px ✓ | **[117,117,117]** | **เกินขอบบน 96px → Finding F-1** |
| `/work/kpi` | 661 | 13px | 14px | ✓ | 44px ✓ | [0,0,0] | ตารางซ่อนใน state นี้ |

ไฟล์ภาพ 9 ใบใน `docs/design/figma-overhaul/phase3/batch3-evidence/`:
`work-dashboard-1440-light.png`, `work-dashboard-1440-dark.png`, `work-dashboard-375-light.png`,
`work-team-1440-light.png`, `work-team-1440-dark.png`, `work-team-375-light.png`,
`work-kpi-1440-light.png`, `work-kpi-1440-dark.png`, `work-kpi-375-light.png`

หมายเหตุ: ฝ่าย QA วัดบน `:3471` (build เดียวกัน commit 3f6f32c branch ตรงกัน) ได้ผล redirect-protected route ดังนี้แทน (ยังไม่มี session): `GET /work` → `307 Temporary Redirect` ไป `/login?next=%2Fwork` (shell/auth enforcement ทำงานปกติ), `GET /login` → `200 OK`.

---

## 4 · ประเมิน slop

เกณฑ์ ≤2/10 — ผลประมาณ **≈1/10 (ผ่าน)**. บนพื้นที่ที่ตรวจจาก static CSS ไม่พบ slop เกณฑ์ใดๆ. การตัดข้อความบนมุมมองมือถือ (ตารางผังเป็น card, labels ภาษาไทย เช่น งาน / ผู้รับผิดชอบ / KPI / กำหนด / สถานะ / คำสั่ง) เป็นไปตามออกแบบ `text-overflow` ไม่ใช่การตัดคำผิดปกติ. ข้อจำกัดเดียวกับ batch1/2: การให้คะแนนอิงจาก proxy ของ DOM ประกอบภาพที่ถ่ายไว้ ซึ่งผู้ปฏิบัติสามารถตรวจสายตาเพิ่มเติมได้.

---

## 5 · Findings ที่ต้องให้ owner/Joy ตัดสินก่อน sign-off

### F-1 (ขอให้ตัดสิน) — `/work/team` desktop rows สูง 117px เกินขอบบนสเปก 64–96px

Joy วัดจริงบน `:3430` ได้แถวละ **[117,117,117] px** เกินขอบบน 96px อยู่ 21 px. spec §2 กำหนดแถวข้อมูลปกติของตาราง desktop (≥1024px) ต้องอยู่ใน **64–96px** และ **desktop ใช้ D3 exception ≤~430px ไม่ได้** (D3 exception เฉพาะมุมมองมือถือ ~430px).

สาเหตุเท่าที่อ่านจาก CSS: `work-list.module.css` กำหนด `.table td { height:64px; ... }` ภายใต้ `[data-work-rollout-content]` แต่ความสูงแถวจริงถูกขยายโดยเนื้อหาในแถว (หลายบรรทัด / padding / การ warp ของข้อความไทย) ทำให้วัดจริงได้ 117px.

ทางเลือกสำหรับ owner:
1. ลด density ให้แถวอยู่ใน 64–96px (เช่น ปรับ padding / ให้ข้อความอยู่บรรทัดเดียวเท่าที่ทำได้) แล้ววัดซ้ำบนเบราว์เซอร์จริง; หรือ
2. รับเป็นข้อยกเว้นเฉพาะ `/work/team` desktop (บันทึกเหตุผล เนื้อหาไทยหลายบรรทัด) — **แต่ spec ระบุ desktop ต้อง 64–96 ดังนั้นการรับ exception ควรเป็น decisione ของ owner อย่างชัดเจน**

หมายเหตุ: `/work` และ `/work/kpi` ตารางซ่อนใน state ที่วัด → rows [0,0,0] ไม่ใช่ตารางถูกซ่อนผิด — หน้าตั้งใจแสดงสรุป/การ์ด/สถานะแทน ใน state นี้.

---

## 6 · Regression shell / list / form (pilot ต้องไม่พัง)

**PASS** — `git diff --stat` ของ candidate แตะเฉพาะ:
- `src/features/work/screens/work-composition.module.css`
- `src/features/work/screens/work-list.module.css`

ไม่มีไฟล์ shell/layout หลัก, primitive, tokens, หรือ work โมดูลอื่นใดถูกแก้. `npm run verify` exit 0 ใน shell สะอาด (ไม่ source env). Protected route `/work` ยัง redirect ไป `/login` เมื่อไม่มี session (shell enforcement ไม่พัง). ไม่มี regression จากการเปลี่ยน presentation ของ work/KPI batch 3.

---

## 7 · สิ่งที่ยังไม่ได้ตรวจ (รอ session จาก Joy)

รายการเหล่านี้ต้องการ session `pn_session` ของ Joy (ตั้งผ่าน CDP `Network.setCookie` / `context.addCookies` บนแท็บใหม่, **ห้ามล็อกอินผ่านฟอร์ม**) ก่อนจึงจะวัดจริงบนเบราว์เซอร์ได้:

1. **Client-nav** เปิด `/` → คลิกเมนูเข้า `/work`, `/work/team`, `/work/kpi` (ไม่เรียก URL ตรง — กันปัญหา SSR blank/S:1).
2. **Screenshots อิสระของ QA** 1440×900 light/dark และ 375×812 light ทั้ง 3 หน้า (ประกอบรายงาน, เทียบกับภาพ 9 ใบของ Joy).
3. **Contrast computed จริง** บนหน้าที่เรนเดอร์แล้วทั้ง light/dark (static token check ผ่านแล้ว §2 ข้อ 5 แต่อยากยืนยันบน computed style จริง).
4. **TH/EN labels อ่านจริงจาก DOM** (ข้อ 7 ใน §2).
5. **bodyTextLen จริงของ QA** เทียบกับของ Joy (`/work` 1,145 / `/work/team` 1,526 / `/work/kpi` 661) เพื่อยืนยันว่าเรนเดอร์สถานะเดียวกัน.
6. **Dialog / form split ทดสอบสด** (ถ้ามีแถวรายการให้เปิด) — spec ข้อ 4 วัดจากสัญญา CSS แล้ว แต่ยังเปิดจริงไม่ได้ใน state ที่ว่าง.

หาก Joy ส่ง session ภายหลัง ฝ่าย QA จะวัดครบถ้วนแล้วออก addendum ถึงรายงานนี้.

---

## 8 · วินิจฉัยผล (ส่ง Joy/owner — ห้าม QA ประกาศ PASS)

**ภาพรวม:** ทุกเกณฑ์ที่ตรวจจริงได้ (verify exit 0, build สำเร็จ, health ready/database:true, branch ตรงกัน, contrast 66 คู่สี 0 failure, touch target 44px, thead 13px sticky, td 14px, form cap 960 + container split ≤901, flat KPI/people cards, ไม่มี 11px, ไม่มี slop, regression shell/work ผ่าน) **ผ่านทั้งหมด**.

ยังต้องการการตัดสิน:
- **Finding F-1:** `/work/team` desktop rows [117,117,117] px เกินขอบบน 96px — ให้ owner ตัดสินว่าจะแก้ density ให้อยู่ใน 64–96px หรือรับข้อยกเว้น (desktop ไม่ได้ใช้ D3 exception).
- **รายการใน §8:** ต้องการ session ของ Joy เพื่อวัดจริงบนเบราว์เซอร์ (client-nav, screenshots, contrast computed จริง, TH/EN อ่านจาก DOM) ก่อนจึงจะถือว่าครบถ้วนตาม Definition of Done.

**รายงานนี้ไม่ประกาศ "QA PASS"**. ผู้ตรวจส่งมอบให้ Joy/owner เป็นผู้วินิจฉัยผลสุดท้ายตาม phase3-rollout-plan.md § Definition of Done.

---

--|--
ผู้ปฏิบัติ QA: hermes-qa (t_d4028b3f)
วันที่รัน: 2026-12-09 (เวลาประเทศไทย)
ไฟล์ที่เกี่ยวข้องใน scope การแก้ไข (ไม่ได้แก้โดย QA): `src/features/work/screens/work-composition.module.css`, `src/features/work/screens/work-list.module.css`
หลักฐานภาพ (ควบคุมโดย hermes-joy): `docs/design/figma-overhaul/phase3/batch3-evidence/` (9 ไฟล์ PNG, อัปเดต 2026-12-09T10:45+07:00)
