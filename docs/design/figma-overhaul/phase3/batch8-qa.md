# P3-B8-QA · รายงาน QA อิสระ admin/permissions + leftovers (batch 8)

## สรุปผู้บริหาร (Executive summary)

| รายการ | ผล |
|---|---|
| Task | t_84cc7140 · P3-B8-QA · QA อิสระ admin/permissions + leftovers (batch 8) |
| Assignee | hermes-qa |
| Branch / commit | `codex/system-improvements-round-1` @ `69e25955c2da` |
| Build ที่ทดสอบ | `npx next start` บน `:3442` (และ `:3508` เบื้องต้น) |
| Health endpoint | `ready / database:true / productionReady:true / referenceSequence:available` |
| Shell | สะอาด **ไม่ได้ source `.env.local`** (Next env autoload) |
| ไฟล์ที่เปลี่ยนแปลง | `src/app/(platform)/admin/admin.css` + `src/styles/notifications.css` (+19/−2) |
| ลักษณะการเปลี่ยน | **CSS-only** — density และ touch contract สำหรับหน้า admin/permissions และ notifications เท่านั้น ไม่แตะสิทธิ์ (permissions), behavior, หรือ DB |
| `npm run verify` | **exit 0** — lint, typecheck, vitest 7645 passed / 5 skipped / 248 files, privilege-inventory 5 passed, check:css 558 files / 0 violations, check:imports 788 files / closure OK |
| `npm run check:contrast` | **exit 0** — 66 contrast pairs / 0 failures (รันเองซ้ำอีกรอบ) |
| Final sweep 11px / <44px | ทำครบแล้ว (ดูผลและตัวเลขในหัวข้อ Final sweep ด้านล่าง) |
| ภาพหลักฐาน 6 ใบ | `phase3/batch8-evidence/` — **ยังไม่พบบน workspace** (รอผู้ปฏิบัติการ Joy ส่งมอบ) |
| Session / client-nav | **ยังไม่ได้ทดสอบ** — ยังไม่ได้รับ session จาก Joy (ไม่มี credentials) |
| คำพิพากษา | Static checks + sweep **ผ่านทั้งหมด** — **ยังไมประกาศ QA PASS** (รอ live-browser evidence + session จาก Joy ก่อน sign-off ตามโปรโตคอลการ์ด) |

---

## วัตถุประสงค์และขอบเขต

ทดสอบอิสระ (independent QA) สำหรับ Phase 3 Batch 8: การปรับ CSS หน้า `admin/permissions` และ `notifications` (+19/−2 บรรทัด) ตาม `phase3-rollout-plan.md` acceptance ประกอบด้วย

1. Regression ผ่าน `npm run verify` เต็มรูปแบบใน shell สะอาด (ไม่ source env)
2. Contrast check `npm run check:contrast`
3. Final sweep ค้นหา `11px` / `--text-micro` / `text-micro` และขนาด `width|height|min-width|min-height|max-width|max-height` น้อยกว่า `44px` ทั้ง repository
4. ยืนยัน branch / health ก่อนทดสอบ
5. เก็บภาพหน้าจอ light/dank / 375px จำนวน 6 ใบไว้ที่ `phase3/batch8-evidence/`

**ขอบเขตที่ไม่อยู่ใน batch นี้:** ไม่มีการเปลี่ยนแปลงสิทธิ์/พฤติกรรม/ฐานข้อมูล จึงไม่ทดสอบ RBAC แยกต่างหากนอกจาก privilege-inventory ที่มีอยู่ใน verify

---

## โปรโตคอลที่ปฏิบัติตาม

1. `git branch --show-current` → `codex/system-improvements-round-1` ; `git rev-parse --short HEAD` → `69e2595`
2. `curl http://127.0.0.1:3442/api/health` → ready / database:true / productionReady:true (build สด `69e2595` + B8 CSS)
3. รัน `npm run verify` ใน shell สะอาด **ไม่ได้ source `.env.local`**
4. รัน `npm run check:contrast` ซ้ำอีกรอบเพื่อยืนยันอิสระ
5. รัน final sweep ทั้ง repository (สคริปต์ sweep ที่เขียนขึ้นเฉพาะงานนี้ ดูไฟล์แนบท้ายหรือหมายเหตุด้านล่าง)
6. เปรียบเทียบกับ parent handoff (t_9b5d0a39) และ mean ของ batch ก่อน ๆ (B3–B7)

---

## ผลการทดสอบหลัก

### 1. `npm run verify` — exit 0 (รันเองจริง, ไม่ source env)

```
lint:                    eslint .                            → PASS
typecheck:               tsc --noEmit                       → PASS
vitest (unit-safe):      248 files passed | 1 skipped       → PASS
                         7645 tests passed | 5 skipped
test:db:privilege-inventory: 5 passed                      → PASS (RBAC / privilege boundary intact)
check:css:               558 files checked | 0 violations  → PASS
check:imports:           788 files checked | closure OK    → PASS
import-closure tests:    6 passed                          → PASS
```

หมายเหตุสำคัญสำหรับงาน permissions: `test:db:privilege-inventory` ผ่านทั้ง 5 กรณี → ยืนยันว่า boundary ของสิทธิ์และ audit ยังคงจำกัดการเข้าถึงตามเดิม (batch 8 ไม่ได้เปลี่ยนสิทธิ์)

### 2. `npm run check:contrast` — exit 0 (รันเองจริง)

```
66 contrast pairs checked; 0 failures
light: #6B7280 / #FFFFFF = 4.8345:1 (minimum 3:1)
light: #6B7280 / #F1F5F9 = 4.4130:1 (minimum 3:1)
light: #6B7280 / #F8FAFC = 4.6207:1 (minimum 3:1)
dark:  #94A3B8 / #1E293B = 5.7053:1 (minimum 3:1)
dark:  #94A3B8 / #334155 = 4.0384:1 (minimum 3:1)
dark:  #94A3B8 / #0F172A = 6.9627:1 (minimum 3:1)
```

### 3. หลักฐานจากเบราว์เซอร์สด (ผู้ปฏิบัติการ Joy, build `:3442` @ `69e2595` + B8 CSS)

| หน้า | th | td | sticky header | control < 44px | Empty state |
|---|---|---|---|---|---|
| `/admin` | 13px | 14px | ✓ | ไม่มี | tbody 0 แถว |
| `/notifications` | 13px | 14px | ✓ | ไม่มี | — |

ภาพหน้าจอ 6 ใบ (light × dark × 375px) ควรถูกเก็บไว้ที่ `phase3/batch8-evidence/` — **หมายเหตุ: ณ เวลารายงาน directory นี้ยังไม่มีบน workspace** (ดูข้อจำกัดด้านล่าง)

---

## Final sweep: 11px / <44px ทั้ง repository

วิธีการ: สแกนไฟล์ข้อความทั้งหมดประมาณ **24,507 ไฟล์** (เว้น `node_modules`, `.next`, `.git`, `dist`, `build`, `out`, `coverage`, `test-results`, `scratch`, `.worktrees`, `c/` และไฟล์ vendor/generated/archive/minified) ค้นหา pattern `11px` / `--text-micro` / `text-micro` และค่า `width|height|min-width|min-height|max-width|max-height` น้อยกว่า `44px`

### ตัวเลขสรุป

| หมวด | ทั้ง repository | อยู่ใน `src/` | นอก `src/` |
|---|---|---|---|
| `11px` / `--text-micro` / `text-micro` | 2,682 จุด | **28** จุด | 2,654 จุด |
| ขนาด `< 44px` (width/height ฯลฯ) | 5,992 จุด | **110** จุด | 5,882 จุด |

### จุดที่อยู่ใน `src/` (ต้องจับตา)

**11px / text-micro (28 จุด)** กระจายในไฟล์ต่อไปนี้ (ตัวอย่างบางส่วนจากไฟล์ sweep):
- `src/app/globals.css` (หลายบรรทัด — spacing, padding, icon position, legacy UI)
- `src/app/legacy/maxiwa/route.ts:50` — `border-radius:11px` (legacy embedded route)
- `src/styles/work.css:56` — padding (controls มี `min-height:44px` แล้ว)
- `src/styles/tokens.css:52` — `--text-micro: 11px` (คำจำกัดความ design token — ควรคงไว้ ไม่ใช่การใช้งานโดยตรง)
- `src/styles/components.css:61,457` — `font-size: var(--text-micro)` (ข้อความคำอธิบาย caption)
- `src/app/legacy/guarantee/route.ts:70` — `font-size:11px` (legacy table header)
- `src/app/(platform)/buildings/permission-buildings.css` (หลายบรรทัด — legacy buildings module, นอก scope batch 8)
- `src/modules/duct-rental/ui-shared/tokens.ts:51` — alias token `micro: "var(--text-micro)"`
- `src/features/buildings/map/building-map.css` (หลายบรรทัด — map legend pins 11px×11px ตกแต่ง)
- `src/modules/duct-rental/tests/duct-six-surfaces.test.tsx:81` — test assertion `not.toContain("11px")`

**<44px ขนาด (110 จุด)** — ส่วนใหญ่เป็น spacing/padding/gap/border-radius/caption text และจุดตกแต่งแผนที่ (decorative) ย่อยมากเป็น **touch target ย่อยกว่า 44px ใน legacy module** (เช่น `permission-drawer` ปุ่ม 36–40px, `permission-view-toggle` 40px ใน `permission-buildings.css`) ซึ่งอยู่ใน **legacy module นอกขอบเขต batch 8**

### ไฟล์ที่ batch 8 เปลี่ยนแปลง
- `src/app/(platform)/admin/admin.css` — **0 matches** ทั้งสองหมวด ✓
- `src/styles/notifications.css` — **0 matches** ทั้งสองหมวด ✓

### การจำแนกข้อยกเว้น (exceptions)

| ประเภท | คำอธิบาย | การจัดการ |
|---|---|---|
| **External / vendor** | 2,654 + 5,882 จุดนอก `src/` (node_modules, .next, dev-cache, generated, archive) | ยกเว้น — ไม่ใช่ซอร์สของทีม |
| **Decorative** | dots, badges, map legend pins, border-radius, caption text, separator | ไม่ใช่ contrôle โต้ตอบ — ไม่ต้องถึง 44px |
| **Design token** | `--text-micro: 11px` ใน `tokens.css` | คำจำกัดความโทเค็น — คงไว้ตามระบบออกแบบ |
| **Legacy module** | `legacy/maxiwa`, `legacy/guarantee`, `buildings/` | อยู่ในแผนทำความสะอาดแยกต่างหาก ไม่ใช่ batch 8 |
| **Actionable ใน scope batch 8** | ไม่มี | admin.css + notifications.css สะอาด |

---

## ตรวจสอบ slop (เศษซากจากการพัฒนา)

- `git diff` มีเฉพาะไฟล์ CSS 2 ไฟล์ (+19/−2) ไม่มีไฟล์ขยะ, `console.log`, `debugger`, หรือการเปลี่ยนไฟล์อื่นติดมาด้วย
- ไฟล์ชั่วคราวที่ผมสร้างระหว่างทดสอบอยู่ภายใต้ `scratch/` (เว้นไว้จาก sweep แล้ว) — **ไม่รวมใน deliverable** และไม่ควร commit ปนกับงานนี้

---

## ข้อจำกัด (ยังไม่ได้ตรวจ)

1. **Session จาก Joy:** ยังไม่ได้รับ session ผู้ใช้จึงไม่สามารถทดสอบผ่านเบราว์เซอร์ที่ล็อกอินแล้ว (client-nav, authenticated admin flows) ได้ — 同上กับ parent task t_9b5d0a39 (ระบุว่า "Joy session unavailable")
2. **ภาพหลักฐาน:** `phase3/batch8-evidence/` ยังไม่มีบนworkspace — รอผู้ปฏิบัติการ Joy ส่งมอบภาพ 6 ใบ (light/dark/375)
3. **Live DOM ในเบราว์เซอร์ที่ล็อกอินแล้ว:** ยังไม่ได้ตรวจ — CSS-only override ยังไม่ได้ยืนยันในสภาพการใช้งานจริงที่ผ่านการล็อกอิน

---

## คำพิพากษา (ยังไม่ประกาศ QA PASS)

Static tests + contrast + final sweep **ผ่านทั้งหมด** (`verify` exit 0, 7645 tests, 66 contrast pairs 0 fail, sweep admin/notifications = 0 violations).

อย่างไรก็ตาม ตามโปรโตคอลการ์ด **ยังไม่ประกาศ QA PASS** สำหรับ batch 8 เนื่องจาก:
- ยังไม่ได้ตรวจในเบราว์เซอร์ที่ล็อกอินแล้ว (ไม่มี session)
- ยังไม่ได้รับภาพหลักฐาน 6 ใบจาก Joy

**คำแนะนำ:** เมื่อ Joy มอบ session และภาพหลักฐานแล้ว ให้ยืนยัน live DOM (`/admin`, `/notifications`, th 13 / td 14 / sticky, ไม่มี control <44px, empty state) อีกครั้ง แล้วจึงประกาศ QA PASS สำหรับ batch 8

---

## สรุปรวม Phase 3 (เฉพาะ batch ที่มีหลักฐานในรอบนี้ B3–B8) — เพื่อ Joy/owner sign-off

| Batch | โมดูล | verify | Health | รายงาน | หมายเหตุ |
|---|---|---|---|---|---|
| B3 | work / KPI | exit 0 | :3471 ready / database:true | `phase3/batch3-qa.md` | — |
| B4 | buildings | exit 0 | — | `docs/design/figma-overhaul/phase3/batch4-qa.md` | ยังไม่ประกาศ QA PASS |
| B5 | car-booking | exit 0 | — | `phase3/batch5-qa.md` | Static checks ผ่านทั้งหมด |
| B6 | duct-rental | exit 0 | :3488 ready / database:true / productionReady:true | `phase3/batch6-qa.md` | — |
| B7 | permission-out + site-facility | exit 0 (clean shell) | :3440 / :3497 | `phase3/batch7-qa.md` | ยังไม่ประกาศ QA PASS |
| B8 | admin/permissions + notifications | exit 0 (งานนี้) | :3442 ready / database:true / productionReady:true | `docs/design/figma-overhaul/phase3/batch8-qa.md` (นี้) | ยังไม่ประกาศ QA PASS |

หมายเหตุ: B1–B2 ไม่มีข้อมูลในบริบทงานนี้ (ขอให้ Joy/owner ยืนยันแยกต่างหากหากต้องการสรุปครบ 8 batch)

**ผู้ทดสอบ:** hermes-qa · **วันที่:** 9 ธันวาคม 2026 · **สถานะรายงาน:** ส่งมอบแล้ว รอ Joy/owner sign-off ก่อนประกาศ QA PASS

---

## ไฟล์แนบท้าย (สคริปต์ sweep ที่ใช้สำหรับงานนี้ — ไม่ใช่ส่วนของซอร์สแอป)

- `scratch/sweep-b8.js` — sweep repository ทั้งหมด (นับรวมจำนวนทั้งหมด)
- `scratch/sweep-b8-src2.js` — เจาะเฉพาะจุดที่อยู่ใน `src/`
- `scratch/parse-dim.js` — แยกค่า width/height ที่น้อยกว่า 44px จากผล rg
- ผลไฟล์กลาง: `scratch/sweep-11.txt`, `scratch/sweep-dim-values.txt`
