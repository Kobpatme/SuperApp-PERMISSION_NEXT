# GL-DEV-FIXESC — self-check (ส่ง QA ตรวจซ้ำ)

## สาเหตุที่พิสูจน์ได้
บน `:3000` ที่เปิด User Menu ด้วยคลิกจริง `dialog.open=true`, `:modal=true`, `aria-expanded=true` และโฟกัสอยู่ที่ปุ่มปิด. CDP `Input.dispatchKeyEvent` แบบ `key='Escape', code='Escape'` แต่ไม่ระบุ `windowsVirtualKeyCode` ส่ง `keydown` ถึง dialog จริง (`key='Escape', keyCode=0`) **ไม่ส่ง native `cancel`**; หลัง keyDown+keyUp dialog ยัง `open=true`, trigger ยัง expanded. เมื่อส่ง `windowsVirtualKeyCode=27` เดิม `cancel` ทำงานและปิดพร้อมคืนโฟกัส. ดังนั้น caller ทั้งสองส่ง state ถูก (`onOpenChange={setOpen}` / `setFiltersOpen`) และ `showModal()` ถูกเรียก; ไม่ใช่ busy/closeRequest guard ตัดทิ้ง แต่ native cancel ไม่เกิดสำหรับ event ของ QA. แก้ shared `onKeyDown` ให้ Escape เรียก `requestClose('escape')` เดิมและ preventDefault ป้องกัน native cancel ซ้ำ. `onCancel` เดิมยังเป็น fallback. ไม่แตะ Tab trap/contrast.

## ไฟล์และขอบเขต
แก้ในรอบนี้เฉพาะ `src/components/ui/dialog.tsx` (เพิ่ม 1 บรรทัด) และหลักฐาน `docs/evidence/gl-fixesc/`. `account-control.tsx` กับ `buildings-workspace.tsx` เป็น dirty จาก FOCUSFIX เดิม ไม่ได้แก้ในรอบนี้. `git diff --name-only` รวม dirty เดิม: `docs/operations/release-checklist.md`, `src/app/(platform)/buildings/buildings-workspace.render.test.tsx`, `src/app/(platform)/buildings/buildings-workspace.tsx`, `src/components/account-control.tsx`, `src/components/ui/dialog.tsx`, `src/presentation-width.regression.test.tsx`, `src/styles/shell.css`. ไฟล์นอก scope เหล่านี้คงสภาพเดิม; `git status --porcelain` ก่อน/หลังต่างกันแค่ `?? docs/evidence/gl-fixesc/` และบรรทัดใน dialog ที่แก้ (สถานะ M เดิม). `git diff --check` exit 0.

## Browser self-check (session `pn-dev-fixesc2`; cookie Joy, ไม่ login/mint; CDP keyDown+keyUp ไม่ระบุ VK)
| Viewport | จุด | ก่อน | หลัง Escape | Focus |
|---|---|---|---|---|
| 1440×900 | User Menu | open=true, :modal=true, expanded=true | 3/3 closed, expanded=false | `.account-trigger` |
| 1440×900 | Filter Panel | open=true, :modal=true, expanded=true | 3/3 closed, expanded=false | `.permission-filter-toggle` |
| 390×844 | User Menu | open=true, expanded=true | 3/3 closed, expanded=false | `.account-trigger` |
| 390×844 | Filter Panel | open=true, expanded=true | 3/3 closed, expanded=false | `.permission-filter-toggle` |
| 1440×900 | Admin user management dialog | open=true | closed | ปุ่มจัดการสิทธิ์ |
| 1440×900 | Car-booking เพิ่มรถ dialog | open=true | closed | ปุ่มเพิ่มรถ |
| 1440×900 | Car-booking ทิ้งการแก้ไขชั้นจอด ConfirmDialog | open=true | closed | ปุ่มทิ้งการแก้ไขชั้นจอด |
| 1440×900 | Buildings permission detail drawer | open=true | closed | `.permission-overview-card-main` |
| 1440×900 | Notification dialog | open=true | closed | `.notification-trigger` |

ทดสอบ Escape พร้อม `windowsVirtualKeyCode=27` หลังแก้แล้ว User Menu ปิดและคืนโฟกัสเช่นกัน. ทุก dialog เปิดด้วยคลิกที่พิกัดจริง; ไม่ submit ฟอร์ม. Guarantees delete confirm **ยังไม่ได้เปิดทดสอบ**: QA รอบก่อนระบุ `/guarantees` N=0; ให้ QA re-verify หาก staging data เปิดได้. Mobile ใช้ viewport 390×844 (CDP metrics `mobile=false` เพื่อรักษาหน้า Chromium desktop-responsive; `innerWidth=390`).

ภาพ: `user-mobile-open.png`, `user-mobile-closed.png`, `filter-mobile-open.png`, `filter-mobile-closed.png` (ก่อน/หลังพร้อม focus ring บน trigger).

## Gates (repo root, ไม่ source `.env.local`)
| Command | exit | หลักฐาน |
|---|---:|---|
| `npx tsc --noEmit` | 0 | `tsc.log` (stdout ว่าง) |
| `npm run check:css` | 0 | `css.log` — 559 files, 0 violations |
| `npx vitest run --exclude "**/*.integration.test.ts" --maxWorkers=2` | 0 | `vitest.log` — 249 passed/1 skipped files; 7649 passed/5 skipped tests |
| `npm run verify` (timeout 900s) | 0 | `verify.log` — lint/typecheck/unit/CSS/import closure ผ่าน |

ไม่ได้รัน DB-backed/browser e2e gate และไม่ได้ประกาศ QA PASS. ส่ง Joy/QA re-verify ตาม child task `t_dc64fe0f`.
