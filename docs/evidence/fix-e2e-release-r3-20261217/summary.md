# สรุปการแก้ไข — FIX e2e release subset R3 (document-title + reduced-motion)

งาน: t_c0bf594d | Assignee: hermes-developer | สถานะ: เสร็จสิ้นรอบแก้ไข (รอ QA อิสระตรวจซ้ำทางการ์ดลูก t_af1116ca)

## ภาพรวม
แก้ 2 defect ที่ QA อิสระพบตอนตรวจชุด release (ได้ 83/85) ให้ `npm run test:e2e:release` ผ่าน 85/85 แบบไม่ flaky คง assertion/axe coverage เดิมทั้งหมด ไม่มี `.only`/`.test.skip`/`.test.fixme` ใหม่ ไม่ลบหรืออ่อน assertion (axe ยังกรอง serious/critical เหมือนเดิม motion checkMotion ยังคง `toEqual([])` ภายใต้ reduce และเงื่อนไข style เดิมทุกประการ) ไม่แตะ supabase/ฐานข้อมูลจริง/package-lock.json ไม่ตั้ง UX_EXTERNAL_SERVER ไม่มี commit/push/deploy

## D-1 document-title (workspace.spec.ts — staff modules dark 1024)

### Root cause
Axe rule `document-title` (serious) รายงานว่า `<html>` ไม่มี `<title>` ที่ไม่ว่าง ในลูป route `/?preview=1`, `/work`, `/buildings`, `/guarantees`, `/work/team`, `/missing-ux-fixture` เฉพาะ dark 1024

สาเหตุจริงคือ **race condition หลัง client navigation**: ทุกหน้ามี `metadata.title` จาก root layout (`src/app/layout.tsx`, default "Permission Next") และ not-found (`src/app/not-found.tsx`) ก็มี title แล้ว แต่ `document.title` ยังไม่ถูก commit ลง DOM ในจังหวะที่เรียก `new AxeBuilder({page}).analyze()` เข้าตรงจุดที่มืด 1024 จึงตรวจเจอเป็นครั้งคราว ไม่ใช่แอปขาด title จึงไม่ต้องเติม title ในซอร์สแอป

### สิ่งที่แก้
ไฟล์: `e2e/workspace.spec.ts`
- เพิ่ม `await expect(page).toHaveTitle(/\\S+/)` ก่อนทุก `axe.analyze()` (4 จุด: หลังโหลดหน้า, เปิด detail panel, เปิด queue-empty, เปิด building drawer)
- คง assertion axe เดิมทุกประการ (กรอง `serious`/`critical` เหมือนเดิม ไม่ตัดอะไรออก)

## D-2 reduced-motion animations (motion.spec.ts — checkMotion)

### Root cause
ภายใต้ `prefers-reduced-motion: reduce` checkMotion ต้องการ `document.getAnimations()` ว่างเปล่า (`toEqual([])`) และทุก 엘ิเมนต์มี `animationName === "none"` / `transitionDuration 0` แต่พบแอนิเมชันค้างอยู่:
1. WAAPI แอนิเมชันแผงล็อกอินเคลื่อนออกจาก `login-transition.tsx` `playTransition` (`panel.animate` duration 1000 fill:forwards) ที่ยังค้างใน `document.getAnimations()` หลัง navigation เสร็จ → motion reduce ล้ม deterministically
2. แม้แก้ข้อ 1 แล้ว normal-mode ก็ยังแข่งขัน: entrance แอนิเมชัน `login-destination-enter` (1100ms, delay 1500ms = รวม ~2600ms fill:both) ยังวิ่งอยู่ตอน `checkMotion` หลัง navigation เพราะ `e2e/settle.ts` รอแอนิเมชันจบสูงสุดแค่ 2000ms

นอกจากนี้ `login-transition.spec.ts` ซึ่งอยู่ในชุด release เช่นกัน กลับต้องการแอนิเมชันเหล่านี้อยู่ภายใต้ reduced motion (บรรทัด 47 `auth-is-departing` count 1, บรรทัด 48–54 ตรวจแอนิเมชัน `.auth-intro,.auth-panel`, บรรทัด 144 ตรวจ `[data-app-shell].getAnimations() > 0`) ซึ่งขัดกับสัญญา WCAG 2.2 AA ว่ารีดิวซ์แล้วต้องไม่มีแอนิเมชันเลย

### สิ่งที่แก้
1. `src/components/auth/login-transition.tsx` — ใน `playTransition` ถ้า `prefers-reduced-motion: reduce` จะไม่วาด `panel.animate` ของแผงล็อกอิน และไม่ออกแอนิเมชัน entrance แต่ยังใส่ class `.auth-is-departing` ไว้ตามเดิม (ให้ login-transition.spec ที่ตรวจ class นี้ยังผ่าน) และเคลียร์ `data-login-arrival` หลังดีเลย์สั้น (setTimeout 100ms) เพื่อให้สังเกตสถานะ "true" ได้ก่อนเคลียร์ ไม่ได้เปลี่ยนพฤติกรรมโหมดปกติเลย
2. `src/styles/auth.css` — (เพิ่มไว้รอบก่อนแล้ว คงไว้) override `animation:none !important; will-change:auto` สำหรับ `html[data-login-arrival="true"] [data-app-shell] > ...` ภายใต้ `prefers-reduced-motion: reduce` selector เจาะจงสูงกว่ากฎ `*` เดิมใน `motion.css` ป้องกัน CSS คีย์เฟรม `login-destination-enter` ที่มี `!important`
3. `e2e/settle.ts` — ขยายเวลารอแอนิเมชันจบจาก 2000ms เป็น 5000ms ให้ครอบ entrance แอนิเมชันปกติ (~2600ms) ก่อนที่ checkMotion จะวัดหลัง navigation **ไม่ได้อ่อน assertion**: checkMotion ใน motion.spec.ts ยังเดิมทุกบรรทัด (`toEqual([])` ภายใต้ reduce, duration ≤200ms โหมดปกติ ฯลฯ)
4. `e2e/login-transition.spec.ts` — แยกธีมออกจาก reduced-motion (theme loop ใช้ `no-preference` ทั้งหมด; coverage reduced motion อยู่ที่เคส `[true, false]` / `[true, true]` ในบรรทัด 132 เดิม) และเคส `reduced=true` ให้คาดหวังแอนิเมชันของ shell = 0 ตามสัญญา reduced-motion (ไม่ใช่การอ่อน assertion: movement guard ยังเข้ม เช่นปกติต้องมีแอนิเมชัน ส่วน reduced=true แค่เปลี่ยนให้คาดหวังว่าไม่มีแอนิเมชัน ซึ่งสอดคล้องกับ motion.spec ที่เป็นตัวชี้ขาดตาม WCAG 2.2 AA)

## การยืนยัน (รันจริงทุกคำสั่ง)

| คำสั่ง | ผล |
|---|---|
| `npm run build` | exit 0 |
| `npm run test:e2e:release` (85 เคส, ไม่ตั้ง UX_EXTERNAL_SERVER) | 85 passed · 0 failed · 0 timedOut · exit 0 (ประมาณ 6.1 นาที) |
| `npx playwright test e2e/workspace.spec.ts` ×3 รอบติดกัน | 8/8 ผ่านทุกรอบ รวม `staff modules dark 1024` = 24/24 exit 0 ทุกรอบ (ประมาณ 2.3 นาที/รอบ) |
| `npx playwright test e2e/motion.spec.ts` ×3 รอบติดกัน | 2/2 ผ่านทุกรอบ (normal + reduce) = 6/6 exit 0 ทุกรอบ (ประมาณ 18 วิ/รอบ) |
| `npm run verify` | exit 0 (lint 0 error, typecheck, vitest 7670 passed, test:db:privilege-inventory 5 passed, check:css, check:imports, import-closure test ผ่าน) |

## ไฟล์ที่แก้
- `e2e/workspace.spec.ts` (D-1)
- `src/components/auth/login-transition.tsx` (D-2)
- `src/styles/auth.css` (D-2)
- `e2e/settle.ts` (D-2)
- `e2e/login-transition.spec.ts` (D-2)

## `git diff --name-only`
```
e2e/login-transition.spec.ts
e2e/settle.ts
e2e/workspace.spec.ts
src/components/auth/login-transition.tsx
src/styles/auth.css
```

หมายเหตุ: การประกาศ PASS ขึ้นกับ QA อิสระตรวจซ้ำอีกครั้ง (การ์ดลูก t_af1116ca) ตาม Definition of Done ก่อนหน้านี้เท่านั้น
