# Phase 3 — Full-System Rollout Plan (Figma-aligned visual overhaul)

Owner decision (2026-12-08): เริ่มจากลำดับที่ Joy แนะนำ · คืนละ 1–2 โมดูล · QA อิสระต่อ batch.

## ลำดับ (from route ledger ~52 templates / 9 modules)
| Batch | Modules | Notes |
|---|---|---|
| B1 | PO-tracking + stock | กระทบรายได้สูงสุด |
| B2 | guarantees | |
| B3 | work / KPI | pilot ได้ shell+list/form ไปแล้ว — rollout ส่วนที่เหลือ |
| B4 | buildings | |
| B5 | car-booking | |
| B6 | duct-rental | |
| B7 | permission-out + site-facility | |
| B8 | admin/permissions + leftovers | |

## Pace
- 1–2 modules per night (หนึ่ง batch ต่อคืน).
- แต่ละ batch: **UX spec → dev → QA อิสระ** (build-then-review) → Joy ตรวจ artifact → owner sign-off รวมก่อน push (หรือ push ตามที่เจ้าของสั่งเป็นราย batch).

## Acceptance protocol (reuse pilot, no regression)
- Type scale: primary btn 14/700, secondary 13/600, body 13, caption 12 — **ห้าม 11px** (ยกเว้นตาม D ข้อความ).
- Touch targets ≥44×44 ทุก control (checkbox/select-all/rail link/ปุ่มคำสั่ง); dialog 560 max-h dvh.
- Tables: thead 13 sticky, td 14, desktop rows 64–96px, **mobile card ยอมรับ D3 exception ≤~430px** (บันทึกเหตุผลเนื้อหาไทย).
- form: container-driven split (container ≤901 → 1 track), form cap 960.
- Contrast 4.5:1, focus ring `--focus`, reduced-motion safe, TH/EN labels ครบ, slop ≤2/10.
- brand blue #244fb8, radius 8/12/16/pill, flat shadows (no glow/glass).

## Capture/verify protocol (critical — learned 2026-12-08)
- **Serve the correct build**: `cd <worktree_or_repo> && set -a; . ../../.env.local (or ./.env.local); set +a && PORT=<p> npx next start -p <p>` — `npm start` serves MAIN checkout only. Confirm `curl /api/health` → expected `branch`.
- **Direct-URL document SSR anomaly (S:1)**: on await-searchParams pages use **client-side navigation** (open `/po-tracking` → click nav) for DOM/screenshot evidence; direct URL blank = known backlog `t_85c50ea4`, not a fix defect.
- **Session**: single-active-session, idle 30 min; mint via DB INSERT (sha256 token) — one agent at a time, serialize browser work.
- **Gate**: `npm run verify` WITHOUT sourcing env (exit 0); `git diff --name-only` in scope; no commit/push until owner approval per batch.

## Definition of Done (per batch)
- diff limited to module CSS/components (+ tests), verify exit 0, before/after numbers + screenshots (client-nav), QA PASS (independent), Joy artifact check, owner push approval.

## Out of scope
- auth/RBAC/money/KPI/DB/behavior changes; Next S:1 deep fix (separate backlog); retention enablement (env at deploy).
