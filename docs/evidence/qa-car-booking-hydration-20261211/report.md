# ตรวจ React hydration ที่ `/car-booking` (อ่านอย่างเดียว)

## ผลการทำซ้ำ

ตรวจด้วย Chromium headless 151.0.7922.34 ผ่าน Playwright ต่อ dev server ที่ `http://127.0.0.1:3000` (HTTP 200 หลังใส่ session ของบัญชี QA ใน local DB `permission_superapp_staging_20261104_1157`). ใช้ browser 1 instance, 1 context/page ต่อ viewport, เปิดหน้าแอปครั้งละ 1 tab; ภายในหน้าแอปพบ `role=tab` 10 ตัว. ปิด browser cache ผ่าน CDP, รอบแรก navigate และรอบ 2–6 ใช้ `page.reload()`, header `Cache-Control: no-cache`; ทุกครั้งรอ initial hydrate 1.5 วินาที → กดแท็บ `mine` → `return` → `book` (เว้น 250 ms) → scroll จนสุดหน้า (รอ 700 ms). ดัก `page.on('console')` **ทุก level** และ `page.on('pageerror')` ก่อนโหลดหน้าแต่ละรอบ.

| Viewport | รอบสมบูรณ์ | รอบที่พบ hydration warning/error | Scroll ถึงท้าย | HTTP 200 | ค่า input SSR ตรงกับ DOM หลัง hydrate |
|---|---:|---:|---:|---:|---:|
| 1440×900 | 6 | 0/6 | 6/6 | 6/6 | 6/6 |
| 390×844 | 6 | 0/6 | 6/6 | 6/6 | 6/6 |

**reproduce ไม่ได้** ใน 12 รอบที่ตรวจครั้งสุดท้าย; ไม่สรุปว่าเป็นบั๊กของแอปหรือ noise ของ dev mode และไม่เดา root cause. Probe ก่อนหน้าที่ใช้ fresh navigation พร้อม no-cache header (ยังไม่ใช่ `page.reload()` ตรง ๆ) อีก 12 รอบก็ได้ hydration 0/12 แต่ไม่นับรวมกับตารางข้างบน. ระหว่างชุดสุดท้ายมี Fast Refresh rebuilding/done ที่ desktop; อาจเป็นตัวแปรรบกวนของ dev server.

## Console และ phase

ไม่มีข้อความ React hydration warning/error ในชุดสุดท้าย จึงไม่มีข้อความเต็ม/React component stack/console level ของ **hydration** ที่ยืนยันจากการทดลองนี้ และไม่สามารถระบุ phase ของเหตุการณ์ที่ไม่เกิดได้. พบ console level `warning` **อื่น** บน desktop 6 ครั้ง (mobile 0):

> Image with src "/logo.png" has either width or height modified, but not the other. If you use CSS to change the size of your image, also include the styles 'width: "auto"' or 'height: "auto"' to maintain the aspect ratio.

ข้อความนี้ไม่ใช่ hydration warning. Console รวม: desktop `info=6, log=8, warning=6, error=0, pageerror=0`; mobile `info=6, log=6, warning=0, error=0, pageerror=0`. ข้อมูลเดิม `docs/evidence/qa-car-booking-tab-gap-20261211/*measurements.json` ระบุเพียง `summary: hydration error`, `phase: initial navigation`, `resource: /_next/static/chunks/*` แต่ไม่ได้เก็บข้อความเต็มหรือ stack จึงไม่พอจำแนก component/phase อย่างแน่นอน.

`rounds.json` เก็บค่า `input[type=month|datetime-local]` ที่สกัดจาก HTML response ของ server เทียบกับ DOM หลัง 1.5 วินาที: ตรงกันทั้ง 12 รอบ (ตัวอย่าง desktop รอบ 1: server และ DOM ต่างเป็น `2026-12`, `2026-12-11T01:09`, `2026-12-11T02:09`). นี่เป็นเพียง partial SSR-vs-DOM snapshot ของ input ที่เกี่ยวกับเวลา **ไม่ใช่การพิสูจน์ว่า HTML ทั้งหน้าเท่ากัน** และไม่ยืนยันว่าไม่มี mismatch แบบชั่วขณะระหว่าง hydration. ไม่เก็บ HTML เต็มเพราะอาจมีข้อมูลบัญชี/ข้อมูลส่วนบุคคล. ไม่มี screenshot ของเหตุการณ์ hydration เพราะไม่พบเหตุการณ์; ไฟล์ probe จะถ่าย screenshot อัตโนมัติเฉพาะรอบที่ตรวจพบ hydration message.

## ขอบเขตและความสะอาดของ worktree

หลักฐาน: `docs/evidence/qa-car-booking-hydration-20261211/rounds.json`; probe ชั่วคราว `.data/hydration-probe.mjs`, `.data/hydration-summary.mjs` (gitignored). ไม่แก้ `src/**`, ไม่กดคำสั่งแก้/ลบข้อมูลในหน้า, ไม่รัน `npm run verify` ตาม gate. Mint session ชั่วคราวด้วย `node .data/mint-qa-session.mjs --out .data/qa-token-hydration.txt --minutes 45` (session local เท่านั้น; token ไม่ลงหลักฐาน).

**AC5 แบบ literal ยังไม่ผ่านจาก baseline ที่มีอยู่ก่อนเริ่มงาน**: `git diff --name-only` ก่อนเริ่มแสดง `src/app/(platform)/buildings/page.tsx`, `src/app/(platform)/buildings/permission-buildings.css`, `src/app/(platform)/guarantees/deposit.css`, `src/features/car-booking/car-booking.css`, `src/lib/building-query.test.ts`, `src/lib/building-query.ts`, `src/styles/app-shell.module.css`. เป็นการเปลี่ยนแปลงที่มีอยู่ก่อน probe; ไม่ย้อน/ลบงานของผู้อื่น. ผล `git diff --name-only` ท้ายงานบันทึกใน handoff; หลักฐานใหม่อยู่ใน path ที่อนุญาตเท่านั้น.

## ข้อจำกัดส่งต่อจอย

ถ้าต้องการ full warning/stack และ phase จำเพาะ จะต้องจับรอบที่เกิดจริงอีกครั้ง (รวม timing และ server/DOM snapshot แบบ redact), ไม่ควรเปิดการ์ดแก้จากข้อความย่อเดิมเพียงอย่างเดียว. ข้อความ image aspect-ratio เป็น warning อีกประเภทที่พบ แต่ไม่ได้สืบสวนโค้ดเพราะอยู่นอกเป้าหมาย. ไม่มีการตัดสิน QA pass/fail ของหน้า.
