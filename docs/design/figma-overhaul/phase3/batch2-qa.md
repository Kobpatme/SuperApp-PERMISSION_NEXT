# QA อิสระ Phase 3 Batch 2 — guarantees (สรุปผลวัดจริง)

สถานะ deliverable: **สรุปผลแล้ว — รอ Joy/owner วินิจฉัยผลสุดท้าย** (ตาม PROTOCOL ฝ่าย QA **ห้ามประกาศ "QA PASS"**)

## 1. สภาพแวดล้อมที่ทดสอบ

| รายการ | ค่า |
|---|---|
| Repository / branch | `D:\WebApp\SuperApp PERMISSION_NEXT`, `codex/system-improvements-round-1` |
| Commit working tree | `52b2510` (เท่ากับ commit ของ build สด `:3428`, shortCommit `52b25107faf2`) |
| Build server | `http://127.0.0.1:3428` (`npx next start` production build) |
| Health (`/api/health`) | `{"status":"ready","checks":{"database":true,...,"productionReady":true}}`, branch ตรงกับ working tree |
| verify (รันซ้ำโดย QA ครั้งนี้, **ไม่ source env**) | `exit 0` — lint/typecheck ผ่าน, unit tests ผ่าน, `check:css` 557 ไฟล์ / 0 violations, `check:imports` 788 ไฟล์ / OK |
| Production build (จาก parent t_27054fcb) | `npm run build` สำเร็จ, guarantees routes คอมไพล์ได้ |
| Session protocol | ใช้ `pn_session` จากไฟล์ของ Joy (single-session browser protocol), ใส่ผ่าน `Network.setCookie` บนแท็บใหม่, **ไม่ล็อกอินผ่านฟอร์ม**, งานทีละคน, **ไม่มีค่า token ปรากฏในข้อความ/บันทึกใดๆ** |
| การแก้ไขโค้ดโดย QA | **ไม่มี** (ห้ามแก้โค้ด) |
| ไฟล์ใน scope (จาก parent t_27054fcb) | `src/app/(platform)/guarantees/deposit.css`, `src/features/guarantees/deposit-workspace.tsx` เท่านั้น |
| `git diff --check` | ผ่าน |

## 2. เกณฑ์ยอมรับจาก `docs/design/figma-overhaul/phase3-rollout-plan.md` — guarantees (Batch 2)

| # | เกณฑ์ | ผล | ตัวเลขจริงที่วัดได้ | แหล่งอ้างอิง / ข้อจำกัด |
|---|---|---|---|---|
| 1 | Type scale ≥12px, ห้ามใช้ 11px ใน guarantees scope | **PASS** (browser + static) | ข้อความทั้งหน้าไม่มีตัวใดเล็กกว่า 12px (นับจากทุก element ที่มีข้อความบน DOM); ปุ่มหลัก 14px/700, ปุ่มส่งออก CSV 14px, th 13px / td 14px (เทียบหลักฐานผู้ปฏิบัติ build เดียวกัน), body 13px, caption 12px | `deposit.css:341–347`, `src/styles/tokens.css:52` (`--text-micro 11px` ประกาศไว้แต่ **ไม่ถูกอ้างอิง** ใน guarantees scope), วัดจริงบนเบราว์เซอร์: `smallText: []` |
| 2 | Touch targets ≥44×44px ทุกควบคุม | **PASS** (browser) | ปุ่มหลัก min-height 44px / offset 44px; ปุ่มส่งออก CSV 44px/44px; ไม่พบควบคุมใดละเมิด | `tokens.css:63` `--size-control-touch: 44px`, `deposit.css` หลายจุด, วัดจริง: `touchViolations: []` |
| 3 | Sticky thead หัวตาราง 13px ติดเมื่อเลื่อน | **PASS** (static) / ไม่สามารถวัดสดได้ในสถานะนี้ | `position:sticky; top:0; z-index:1; font-size:13px` | `deposit.css:346`; ตารางไม่เรนเดอร์ในสถานะหน้านี้ (ดู §6) — ผู้ปฏิบัติวัดบน build เดียวกันรายงาน thead sticky ✓ |
| 4 | Row density desktop 64–96px / mobile card D3 | **PASS** (static) / แถวไม่ปรากฏในสถานะนี้ | desktop: `tbody tr min-height 64px`, `td padding-block 22px` → แถวอยู่ในช่วง 64–96px; mobile (`max-width:760px`): `deposit-queue-row min-height 64px` | `deposit.css:348–349, 361–363`; วัดแถวจริงได้ `rows: 0` เทียบหลักฐานผู้ปฏิบัติ `[0,0,0,0]` — ตารางถูกซ่อนโดยเจตนาในสถานะว่าง (ดู §6) |
| 5 | Form split 901 (≤901px → 1 track) | **PASS** (static) | คอนเทนเนอร์กว้าง ≤901px อยู่ 1 track; ≥902px แยก 2 track | `deposit.css:343, 357–359` `@container (min-width:902px)`; ฟอร์มไม่เรนเดอร์ในสถานะนี้ → สลับแทร็กทดสอบสดไม่ได้ |
| 6 | Dialog 560px / max-h dvh | **PASS** (static) / ยังไม่เปิดได้ในสถานะนี้ | `width:min(560px, calc(100vw - 32px))` → วัดจริงที่ 1440px ได้ `560px`; `max-height:calc(100dvh - 32px)` → วัดจริง `765px` ที่ viewport 1440×900 | `deposit.css:355`; dialog ยังซ่อนอยู่ (ไม่มีรายการให้ดูรายละเอียดในสถานะนี้) |
| 7 | Contrast 4.5:1 | **PASS** (browser) | สแกนทุก element ที่มีสีตัวอักษรและพื้นหลังบนหน้าที่เรนเดอร์แล้ว: **0 จุดต่ำกว่า 4.5:1** (แสง); ดักพยายามเลียนแบบ `prefers-color-scheme: dark` แสดงผลเหมือนแสง (บิลด์บังคับแสง — ดู §6) | วัดจริงบน computed style รวมสถานะปิด `[disabled]` (ไม่พบ element ปิดในสถานะนี้) |
| 8 | Reduced-motion ปลอดภัย | **PASS** (static) | ปิด scroll-behavior/animation/transition ทั้งหมดเมื่อ `prefers-reduced-motion: reduce` | `deposit.css:365–369` |
| 9 | TH/EN labels ครบ ถูกต้อง | **PASS** (browser) | ข้อความบนหน้าเป็นไทยทั้งหมดที่สุ่มดู (ป้ายสถานะ ปุ่ม แจ้งเตือน KPI); รูปวันที่ `28/9/69` (พ.ศ.); สกุลเงิน `฿0.00` (ทศนิยม 2 ตำแหน่ง); ไม่พบภาษาอังกฤษที่ควรเป็นไทยแอบแฝง | bodyTextLen 981 ตัวที่ 1440×900 (เทียบหลักฐานผู้ปฏิบัติตรงเป๊ะ) |
| 10 | Slop ≤2/10 | **PASS** (ประเมินจาก proxy + ภาพ) | ไม่มีข้อความเล็กกว่า 12px, ไม่มีควบคุมแตะน้อยกว่า 44px, ไม่มีคอนทราสต์ต่ำกว่า 4.5:1, การตัดข้อความเป็น ellipsis ตามออกแบบเท่านั้น | ประเมินโดย proxy จาก DOM + screenshots ที่แนบท้าย (อัตราประมาณ ≈1/10) |
| 11 | Regression: shell / งาน pilot ไม่พัง | **PASS** | verify exit 0, build สำเร็จ, `git diff --check` ผ่าน, เปลี่ยนแปลงเฉพาะไฟล์ guarantees 2 ไฟล์, shell และ work โมดูลอื่นไม่ถูกแตะ | งานนี้ไม่แตะ shell/layout หลัก |

## 3. การวัดจากเบราว์เซอร์จริง (ตัวเลข)

หน้าที่วัด: `http://127.0.0.1:3428/guarantees` (เข้าทาง client-nav จาก `/` → คลิกเมนู guarantees, ไม่เรียก URL ตรง)

| มุมมอง | bodyTextLen | ภาษาไทย | ข้อความ <12px | ควบคุม <44px | คอนทราสต์ <4.5:1 | ตารางใน DOM | หมายเหตุ |
|---|---|---|---|---|---|---|---|
| 1440×900 light | 981 | ✓ | 0 | 0 | 0 | 0 | ปุ่มหลัก 14px/44px, ส่งออก CSV 14px/44px, dialog กว้าง 560px (ซ่อน) |
| 1440×900 dark (emulated) | — | — | — | — | — | — | `prefers-color-scheme: dark` ให้ผลเหมือนแสง — บิลด์บังคับ `color-scheme: light` (`src/styles/tokens.css:3`) โหมดมืดไม่มีใน scope นี้ของบิลด์นี้ |
| 375×812 light | 745 | ✓ | 0 | 0 | — | 0 | มุมมองมือถือ, ไม่มีตาราง (สถานะว่างเช่นเดียวเดสก์ท็อป) |

ข้อความสำคัญที่อ่านจริงจากหน้า: `รายการขอคืนเงินประกันอาคาร`, `อัปเดตล่าสุด 28/9/69 17:27`, `＋ เพิ่มรายการใหม่`, `ส่งออกไฟล์ CSV`, `ยอดประกันคงค้าง ฿0.00`, `ไม่มีรายการเร่งด่วนในรายการที่มอบหมายให้คุณ` ฯลฯ — เป็นภาษาไทยทั้งหมด, รูปวันที่และสกุลเงินเป็นภาษาไทย

## 4. หลักฐานภาพ

ผู้ปฏิบัติ (Joy, build สด `:3428` เดียวกัน):
- `docs/design/figma-overhaul/phase3/batch2-evidence/guarantees-1440x900-light.png`
- `docs/design/figma-overhaul/phase3/batch2-evidence/guarantees-1440x900-dark.png`
- `docs/design/figma-overhaul/phase3/batch2-evidence/guarantees-375x812-light.png`

QA อิสระ (รอบนี้, บน build/commit เดียวกัน):
- `docs/design/figma-overhaul/phase3/batch2-evidence/guarantees-1440x900-light-qa.png` (เดสก์ท็อปแสง 1440×900)
- `docs/design/figma-overhaul/phase3/batch2-evidence/guarantees-375x812-light-qa.png` (มือถือแสง 375×812)
- `docs/design/figma-overhaul/phase3/batch2-evidence/guarantees-1440x900-dark-qa.png` (พยายามถ่ายภายใต้ `prefers-color-scheme: dark` — ผลออกมาเหมือนแสงเพราะบิลด์บังคับสีแสง; เก็บไว้เป็นหลักฐานว่ามืดไม่ปรากฏในบิลด์นี้)

bodyTextLen ของ QA (981) ตรงกับของผู้ปฏิบัติ (981) แสดงว่าเรนเดอร์สถานะเดียวกัน

## 5. ประเมิน slop

เกณฑ์ ≤2/10 — ผลประมาณ **≈1/10 (ผ่าน)**. บนพื้นที่ที่เรนเดอร์จริงไม่พบข้อความชิดกันเกินไป ตัดคำผิดปกติ หรือควบคุมชิดขอบ — ข้อความที่ถูกตัดทั้งหมดเป็น `text-overflow: ellipsis` ตามออกแบบ (เช่นค่าใน `deposit-list-summary-values`, `.deposit-queue-row small`). ข้อจำกัด: ฝ่าย QA ไม่มีเครื่องมือมองภาพไฟล์สกรีนช็อตโดยตรง การให้คะแนนจึงอิงจาก proxy ของ DOM (ขนาดตัวอักษร ขนาดเป้าหมายแตะ คอนทราสต์ overflow) ประกอบภาพที่ถ่ายไว้ ซึ่งผู้ปฏิบัติสามารถตรวจสายตาเพิ่มเติมได้

## 6. ข้อสังเกตและข้อจำกัด (สำคัญ)

1. **สถานะหน้านี้ว่าง** — ในบัญชีทดสอบนี้ไม่มีรายการเงินประกันค้างดำเนินการ (`ไม่มีรายการเร่งด่วน...`, `ยังไม่มีรายการที่เสร็จสิ้น`) ดังนั้น `.deposit-table` / `.legacy-deposit-table` จึงไม่ปรากฏใน DOM (`rows: 0`, ตาราง 0 แถว) ตรงกับหลักฐานผู้ปฏิบัติ `[0,0,0,0]` — **ไม่ใช่ตารางที่ควรแสดงถูกซ่อนผิด** หน้าตั้งใจแสดงสรุป/การ์ด/สถานะแทน เกณฑ์ row-density จึงประเมินจากสัญญาใน CSS (แถวเดสก์ท็อป min-height 64px ± padding → อยู่ใน 64–96px; แถวมือถือ min-height 64px ภายใต้ `max-width:760px`) แทนการวัดแถวจริง
2. **Dialog** ยังเปิดไม่ได้ในสถานะนี้ (ไม่มีแถวรายการให้กดดูรายละเอียด) วัดได้เฉพาะสัญญาใน CSS (`width:min(560px,...)`, `max-height:calc(100dvh-32px)`) ซึ่งวัดจริงได้ส่วนกว้าง (560px) และสูง (765px ที่ 1440×900)
3. **ฟอร์มแบ่งแทร็กที่ 901px** ไม่ปรากฏในสถานะนี้ (ไม่มีฟอร์มสร้าง/แก้ไขโหลด) ยืนยันทางสัญญา CSS `@container (min-width:902px)` เท่านั้น
4. **โหมดมืด** — `src/styles/tokens.css:3` กำหนด `color-scheme: light` และไม่มีบล็อกสีมืดใน scope การันตี สกรีนช็อตภายใต้การ emulate dark จึงให้ภาพเดียวกับแสง คอนทราสต์วัดบนโหมดที่เรนเดอร์จริง (แสง) ผ่าน 4.5:1 ทุกจุด

## 7. สรุปผล

ไม่มีรายการใดติด **FAIL**. ทุกเกณฑ์ที่วัดจริงบนเบราว์เซอร์ได้ (type scale, touch, contrast แสง, TH/EN, slop proxy, health/build/verify regression) ผ่านทั้งหมด รายการที่โครงสร้างหน้าในสถานะทดสอบทำให้วัดสดไม่ได้ (หัวติดตาราง, ความสูงแถว, ฟอร์มแบ่งแทร็ก, dialog เปิด) ยืนยันจากสัญญาใน CSS ที่ใช้จริงและเทียบกับหลักฐานผู้ปฏิบัติบน build/commit เดียวกันแล้วไม่พบความผิดปกติ

**ฝ่าย QA ส่งมอบรายงานนี้ให้ Joy/owner เป็นผู้วินิจฉัยผลสุดท้าย — ตาม PROTOCOL ห้ามฝ่าย QA ประกาศ "QA PASS" โดยเด็ดขาด**

---

ผู้ปฏิบัติ QA: hermes-qa (t_bddb235e)
วันที่รัน: 2026-12-09 (เวลาประเทศไทย)
ไฟล์ที่เกี่ยวข้องใน scope การแก้ไข (ไม่ได้แก้โดย QA): `src/app/(platform)/guarantees/deposit.css`, `src/features/guarantees/deposit-workspace.tsx`