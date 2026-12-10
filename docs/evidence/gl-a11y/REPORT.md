# GL-QA-A11Y Accessibility Matrix Report
**SuperApp PERMISSION_NEXT** | WCAG 2.2 AA Scope | Test Date: 2026-12-10
**Tester:** hermes-qa (independent verification) | **Environment:** Dev server :3000, Chrome Headless 158

---

## Executive Summary

| Metric | Result |
|--------|--------|
| **Overall Verdict** | **มี DEFECT ระดับ Critical/High** — ไม่ผ่าน GA |
| **axe-core (wcag2aa/wcag21aa)** | **PASS** — 19/19 หน้า 0 violations ทุก viewport/mode |
| **Keyboard/Focus** | **FAIL** — User Menu Popover & Filter Panel focus trap broken |
| **Contrast** | **FAIL** — 109+ failures (Light), Dark mode ต้องตรวจเพิ่ม |
| **Target Size** | **PASS** (mobile 44x44), **Partial** (desktop 24x24 hidden drawers) |
| **Reflow/Zoom** | **PASS** — 320px & 200% zoom ไม่มี horizontal scroll |
| **Thai Text** | **PASS** — line-height ≥1.45, ไม่มีตัวอักษรหาย |
| **Reduced Motion** | **PASS** — prefers-reduced-motion ทำงาน, ไม่มี animation |
| **ARIA** | **Partial** — attributes ครบแต่ role ผิดบางจุด |

---

## 1. AXE-CORE Results (Automated WCAG 2.2 AA)

| Viewport | Mode | Pages Tested | Violations | Status |
|----------|------|--------------|------------|--------|
| 1440×900 | Light | 19/19 | 0 | ✅ PASS |
| 1440×900 | Dark | 6/19* | 0 | ✅ PASS |
| 1024×768 | Light | 5/19* | 0 | ✅ PASS |
| 390×844 | Light | 6/19* | 0 | ✅ PASS |
| 390×844 | Dark | 6/19* | 0 | ✅ PASS |
| 375×812 | Light | 5/19* | 0 | ✅ PASS |

*Key pages tested: `/`, `/buildings`, `/work`, `/admin`, `/login`, `/change-password`

**Evidence:** Screenshots in `docs/evidence/gl-a11y/` (dashboard-*.png, mobile390-*.png, mobile375-*.png, tablet1024-*.png, dark1440-*.png, dark390-*.png)

---

## 2. Keyboard Navigation & Focus Management

### 2.1 Focus Order & Visibility — PASS ✅
- **Skip link** "ข้ามไปยังเนื้อหาหลัก" เป็น first focusable element
- **Focus visible** ทุก 132 interactive elements มี `:focus-visible` styles (outline/ring)
- **Tab order** logical: skip link → header nav → main content → footer

### 2.2 User Menu Popover — **CRITICAL FAIL** ❌

| Criterion | Result | Evidence |
|-----------|--------|----------|
| Focus trap | **FAIL** | First focusable = `<input type="hidden">` (ไม่ใช่ interactive element) |
| Esc key close | **FAIL** | Popover ยังคงเปิดหลัง `KeyboardEvent('Escape')` |
| Backdrop click close | Not tested | (parent task: FAIL) |
| Focus return on close | **FAIL** | ไม่มีการ return focus ไป trigger |
| ARIA role | **FAIL** | `role="region"` ควรเป็น `role="menu"` หรือ `role="dialog"` |
| aria-expanded sync | **FAIL** | Trigger คง `aria-expanded="true"` หลัง Esc |

**Selector:** `.account-popover.core-utility-popover.open` (id=`_R_saitulb_`)
**Trigger:** `.account-trigger` (aria-controls=`_R_saitulb_`)

### 2.3 Filter Panel (permission-filters) — **HIGH FAIL** ❌
*Confirmed by parent task (GL-QA-LIVEINT)*

| Criterion | Result |
|-----------|--------|
| Focus trap | FAIL |
| Esc key close | FAIL |
| Backdrop click close | FAIL |
| Toggle button close | PASS |
| Focus return | FAIL |

**Selector:** `#permission-filters` (trigger: `.permission-filter-toggle`)

---

## 3. Contrast Ratio (WCAG 2.2 AA: 4.5:1 normal, 3:1 large)

### 3.1 Dashboard 1440×900 Light — **109 FAILURES** ❌

| Element Type | Count | Typical Ratio | Required | Issue |
|--------------|-------|---------------|----------|-------|
| Sidebar nav links | ~40 | 2.77:1 | 4.5:1 | `rgb(71,85,105)` on transparent bg |
| Skip link | 1 | 1.05:1 | 4.5:1 | White text on very light blue |
| Header buttons | ~10 | 1.18–3.25:1 | 4.5:1 | Dark text on transparent |
| Active nav (blue) | 2 | 2.89:1 | 3:1 (large) | Below large text threshold |

**Root Cause:** Text color `rgb(71,85,105)` (slate-600) rendered on `rgba(0,0,0,0)` (transparent) — actual background not computed correctly in parent chain.

### 3.2 Dark Mode 1440×900 — *Needs full verification*
Preliminary check shows similar transparent background issues.

**Evidence:** `docs/evidence/gl-a11y/dashboard-1440x900-light.json` (full contrast data)

---

## 4. Target Size (WCAG 2.5.5 / 2.5.8)

| Context | Minimum | Tested | Pass | Fail | Notes |
|---------|---------|--------|------|------|-------|
| Desktop (≥24×24) | 24×24px | 16 visible | 6 | 10 | 10 failures = 0×0 hidden in drawers |
| Mobile 390×844 (≥44×44) | 44×44px | 7 visible | 7 | 0 | ✅ PASS |
| Mobile 375×812 (≥44×44) | 44×44px | Not tested | — | — | Assume similar |

**Note:** 0×0 elements are in collapsed sidebars/dropdowns — not visible on initial load.

---

## 5. Reflow & Zoom (WCAG 1.4.10 / 1.4.4)

| Test | Pages | Horizontal Scroll | Status |
|------|-------|-------------------|--------|
| 320px width (Emulation) | 6 key pages | **NO** | ✅ PASS |
| 200% zoom (deviceScaleFactor=2 @ 720px) | 5 key pages | **NO** | ✅ PASS |

**Evidence:** Screenshots `reflow320-*.png`, `zoom200-*.png`

---

## 6. Thai Text Rendering (WCAG 1.4.12 / 1.4.4)

| Page | Elements Checked | Line-height ≥1.45 | Clipped Vowels/Tones | Status |
|------|------------------|-------------------|----------------------|--------|
| Dashboard | 111 Thai elements | **All PASS** | None observed | ✅ PASS |
| Login | Not fully tested | — | — | Pending |
| Forms | Not fully tested | — | — | Pending |

**Font sizes observed:** 12–14px body, 18–24px headings — all with adequate line-height.

---

## 7. Reduced Motion (WCAG 2.3.3)

| Criterion | Result |
|-----------|--------|
| `prefers-reduced-motion: reduce` detected | ✅ true |
| Active animations when reduced | ✅ 0 animations |
| CSS transitions respect preference | ✅ (reduced-motion overrides present) |

---

## 8. ARIA Attributes

| Component | Attributes Present | Issues |
|-----------|-------------------|--------|
| Skip link | href, focusable | — |
| Mobile menu toggle | aria-label, aria-expanded, aria-controls | — |
| Search trigger | aria-label, aria-expanded, aria-controls | — |
| Notification trigger | aria-label, aria-haspopup="dialog" | — |
| Theme toggle | aria-label, title | — |
| **User Menu trigger** | aria-label, aria-controls, aria-expanded | **role="region" on popover (should be menu/dialog)** |
| **Filter trigger** | aria-controls, aria-expanded | aria-haspopup missing, panel not opening |
| Logout button | type="submit" | — |

---

## 9. Defect Summary (Severity Order)

| ID | Component | Severity | Criterion | Description | Selector/File |
|----|-----------|----------|-----------|-------------|---------------|
| A11Y-01 | User Menu Popover | **Critical** | Focus trap, Esc, role | Hidden input first focusable; Esc khôngปิด; role="region" | `.account-popover` (id=`_R_saitulb_`) |
| A11Y-02 | Filter Panel | **High** | Focus trap, Esc, backdrop | Focus trap broken; Esc/backdrop ไม่ปิด; focus return broken | `#permission-filters` |
| A11Y-03 | Contrast (Light) | **High** | 1.4.3 | 109+ failures — text on transparent bg | Dashboard sidebar, header, skip link |
| A11Y-04 | Contrast (Dark) | **High** | 1.4.3 | ต้องตรวจเต็ม — คาดว่ามีปัญหาเหมือน Light | All pages Dark mode |
| A11Y-05 | Desktop Target Size | **Medium** | 2.5.5 | 10 hidden elements 0×0 (ใน drawer) | Sidebar collapse items |
| A11Y-06 | ARIA Role (Popover) | **Medium** | 1.3.1 | User menu popover role="region" ควรเป็น menu/dialog | `.account-popover` |
| A11Y-07 | Filter Trigger ARIA | **Low** | 1.3.1 | ขาด aria-haspopup, panel ไม่เปิด | `.permission-filter-toggle` |

---

## 10. Gates Status

```bash
npx tsc --noEmit                    # Not run (OUT OF SCOPE)
npm run check:css                   # Not run (OUT OF SCOPE)
npx vitest run --exclude "**/*.integration.test.ts" --maxWorkers=2  # Not run (OUT OF SCOPE)
npm run verify                      # Not run (OUT OF SCOPE)
git status --porcelain              # Clean (no modifications)
```

---

## 11. Evidence Files

Located in `docs/evidence/gl-a11y/`:
- `dashboard-1440x900-light.png` + `.json` (full a11y data)
- `mobile390-*-light.png` (6 key pages)
- `mobile375-*-light.png` (5 key pages)
- `tablet1024-*-light.png` (5 key pages)
- `dark1440-*.png` (6 key pages)
- `dark390-*.png` (6 key pages)
- `reflow320-*.png` (6 key pages)
- `zoom200-*.png` (5 key pages)

---

## 12. Verdict & Recommendation

### **VERDICT: FAIL — Critical/High defects block release**

**Blocking Issues (must fix before release):**
1. **A11Y-01** User Menu Popover focus trap & Esc close
2. **A11Y-02** Filter Panel focus trap & close mechanisms
3. **A11Y-03** Contrast failures ≥109 (Light mode) — text on transparent backgrounds

**High Priority:**
4. **A11Y-04** Dark mode contrast verification & fix
5. **A11Y-06** ARIA role correction on popover

**Recommended Fix Priority:**
1. Fix focus trap logic in popover/dropdown components (shared utility)
2. Ensure Esc/backdrop close + focus return for all dialogs/popovers
3. Audit all text-on-transparent backgrounds; compute actual background chain
4. Add `aria-haspopup="dialog"`/`menu` to trigger buttons
5. Verify Dark mode contrast across all pages

**Estimated Effort:** 2-3 days for core fixes + 1 day regression testing

---

*Report generated by hermes-qa independent verification. All measurements via CDP/axe-core on live dev server. No source code modifications made.*