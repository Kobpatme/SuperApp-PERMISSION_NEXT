# W1a — Next.js 16.4.6 + Zod 4.6.7 dependency upgrade

วันที่ตรวจ: 2026-12-01
HEAD ก่อนงาน: `7dee961 feat(ops): read-only preflight for car booking acceptance grants`

## สรุปการเปลี่ยนแปลง

- อัปเกรด `next` `16.3.8` → `16.4.6` แบบ exact version
- อัปเกรด `eslint-config-next` `16.3.8` → `16.4.6`
- อัปเกรด `zod` `^3.25.67` → `4.6.7` แบบ exact version
- อัปเดต `package-lock.json` ให้สอดคล้อง และติดตั้ง dependency จริงใน `node_modules`
- แก้ Zod 4 breaking API โดยคงความเข้มของ validation เดิม: `z.record(keySchema, valueSchema)`, `error` แทน `errorMap`/`required_error`, enum tuple ที่ Zod 4 รับได้, และแทน `innerType()` ด้วย base object schema ที่แยกไว้ก่อน `superRefine`
- แก้ type narrowing ของ `ZodError.flatten().fieldErrors` และผลลัพธ์ record ที่กลายเป็น `unknown`/`{}` ใน Zod 4

ไฟล์ source ที่แก้เพื่อรองรับ Zod 4:

- `src/lib/car-booking-input.ts`
- `src/app/(platform)/work/actions.ts`
- `src/modules/duct-rental/domain/import-planner.ts`
- `src/modules/duct-rental/schemas/design.ts`
- `src/modules/duct-rental/server/api.ts`
- `src/modules/permission-out/domain.ts`

## Next 16.4 behavior / compatibility notes

- ตรวจคู่มือใน `node_modules/next/dist/docs/` ก่อนแก้ โดยเฉพาะ upgrading, image, caching, route handlers และ proxy
- ไม่พบจุดที่ต้องเปลี่ยน image/SVG configuration หรือ server-action cache behavior จากการอัปเกรดครั้งนี้
- Build บน Next 16.4.6 ผ่านจริง และยังใช้ `src/proxy.ts` ตามโครงสร้างปัจจุบัน
- Build แสดง warning เดิม/เชิงปฏิบัติการ 3 รายการเกี่ยวกับ dynamic filesystem access ใน `src/lib/guarantee-storage.ts` (`readFile`/`realpath`) ซึ่งอาจทำให้ tracing กว้างขึ้น; ไม่ใช่ error และอยู่นอก scope dependency upgrade
- ห้าม start/stop/restart dev server และไม่ได้แก้ `.env.local`

## คำสั่งและผลจริง

| คำสั่ง | Exit | ผล |
|---|---:|---|
| `npm install next@16.4.6 eslint-config-next@16.4.6 zod@4.6.7 --save-exact --package-lock-only` | 0 | lockfile อัปเดต; npm รายงาน audit รวมของ dependency อื่นในตอนนั้น |
| `npm install` | 0 | npm ทำงานสำเร็จ แต่ยังพบ package runtime เก่าจาก node_modules ที่ถูกใช้งานอยู่ |
| `npm ci` | 127 | ล้มเหลวด้วย Windows `EPERM` unlink native `.node` ที่ถูก process อื่นใช้งาน; ไม่หยุด process ตามกติกา |
| `npm install --force --ignore-scripts` | 0 | ติดตั้ง package runtime ใหม่สำเร็จ; มี cleanup warning ของ native files ที่ถูกล็อก แต่ตรวจยืนยัน version แล้ว |
| `npm exec -- next --version` | 0 | `Next.js v16.4.6` |
| `npm run typecheck` | 0 | `tsc --noEmit` ผ่าน |
| `npm run verify` (final) | 0 | lint 0 errors (3 pre-existing warnings), typecheck ผ่าน, 230 test files / 7519 tests passed / 1 skipped, CSS ผ่าน, import closure ผ่าน |
| `npm run build` (final) | 0 | `Next.js 16.4.6 (Turbopack)`, compile/typecheck/static generation ผ่าน |
| `npm audit --omit=dev` | 0 | `found 0 vulnerabilities`; ไม่มี critical/high จาก next หรือ zod |

## Last 20 lines — `npm run verify` (final)

```text
541 files checked; 0 CSS quality violations; development-only legacy routes excluded (production 404)

> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 729 files checked
✔ healthy committed imports exit zero (1701.076ms)
✔ an imported file left untracked is reported with importer and target (1512.0239ms)
✔ a deleted before the check is reported (1504.635ms)
✔ alias and relative specifiers resolve while bare packages are ignored (1708.7088ms)
✔ generated JSON and Next dev type imports are ignored (1639.2025ms)
✔ --json emits the same violations as the text report (1975.601ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10191.6342
```

## Last 20 lines — `npm run build` (final)

```text
├ ƒ /po-tracking/stock
├ ƒ /po-tracking/stock/[material]
├ ○ /robots.txt
├ ƒ /site-facility/[[...view]]
├ ƒ /work
├ ƒ /work/assign
├ ƒ /work/kpi
├ ƒ /work/mine
├ ƒ /work/new
├ ƒ /work/people
├ ƒ /work/reports
├ ƒ /work/team
└ ƒ /work/tracker


ƒ Proxy (Middleware)

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```

## Last 20 lines — `npm audit --omit=dev`

```text
found 0 vulnerabilities
```

## Last 20 lines — `npm run typecheck`

```text

> permission-next-super-app@0.1.0 pretypecheck
> node scripts/write-build-info.mjs --ensure


> permission-next-super-app@0.1.0 typecheck
> tsc --noEmit
```

## Working-tree note

ก่อนเริ่มงาน tree มีการแก้ไขและไฟล์ untracked จำนวนมากจากงานก่อนหน้าอยู่แล้ว รวมถึง `src/app/(platform)/work/actions.ts` และไฟล์อื่นที่แก้ในงานนี้ จึงไม่สามารถทำให้ `git status` เหลือเฉพาะ dependency diff ได้โดยไม่ลบ/ย้อนงานที่มีอยู่ก่อน ซึ่งอยู่นอก scope และห้ามทำลายงานเดิม งานนี้ stage และ commit เฉพาะไฟล์ dependency, รายงาน และ source files ที่จำเป็นต่อ Zod 4 เท่านั้น

## ความเสี่ยงที่เหลือ

1. Build tracing warning ใน `guarantee-storage.ts` ควรแยกเป็นงานปรับปรุง deployment bundle ต่อไป
2. มี lint warning 3 รายการเรื่อง eslint-disable ที่ไม่ได้ใช้ใน `src/components/admin-user-list.tsx`; เป็นงานก่อนหน้าและไม่บล็อก gate (0 errors)
3. `npm ci` ไม่สามารถทำ clean reinstall ได้ใน tree ที่มี native binary ถูก process อื่นล็อก แต่ `npm install --force --ignore-scripts` และ `npm exec -- next --version` ยืนยัน runtime version 16.4.6 แล้ว
