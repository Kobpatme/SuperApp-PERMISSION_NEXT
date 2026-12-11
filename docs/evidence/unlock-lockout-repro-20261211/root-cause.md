# Root cause: unlock-user-lockout test failures (self-unlock 5s timeout + TEAM→ALL audit mismatch)

**การ์ด:** t_2b13b24a (จอยวิเคราะห์เอง 2026-12-11 11:05 — worker spawn ไม่ได้เพราะ gateway STANDALONE)
**Baseline ที่มีอาการ:** ก่อน commit `fd7e332` (บันทึกใน `docs/evidence/fix-map-control-touch-target-20261211/gates.json`)
**สถานะปัจจุบัน:** อาการหายแล้ว — รันเดี่ยวได้ 4/4 passed ใน 3.75 วิ (`docs/evidence/unlock-lockout-repro-20261211/vitest-run.log`)

## 1. ข้อเท็จจริงที่ยืนยันแล้ว

- บรรทัดที่พังใน baseline: `src/app/(platform)/admin/unlock-user-lockout-action.test.ts:152:26` (assertion ของเคส TEAM→ALL)
- commit `fd7e332` "test(admin): import lockout action outside timed test cases" แก้ **ไฟล์เทสต์ไฟล์เดียว**: `+1/-5` — ย้าย `const { unlockUserLockoutAction } = await import("./actions")` จากในตัวเทสต์ 3 เคส ขึ้นเป็น static import บรรทัดบนสุด
- ไม่มีการแก้ไฟล์ production ใด ๆ ในคอมมิตนี้ (ไม่มี `src/app/(platform)/admin/actions.ts` ใน diff) และ `npm run verify` เขียว (7649 passed / 5 skipped)

## 2. กลไกที่ทำให้เกิดอาการทั้งสอง (single root cause)

1. แต่ละเคสทำ `await import("./actions")` **ภายใน** ตัวเทสต์ — เป็น dynamic import ที่ต้องคอมไพล์/โหลด module graph ครั้งแรก และถูกนับอยู่ใน timeout 5 วินาทีของเคส
2. ในรอบที่เครื่องหนัก/คอมไพล์ช้า (เช่นตอน `npm run verify` รันขนานกับชุดอื่น) import ไม่ทัน 5 วิ → เคส self-unlock **timeout**
3. promise ของ `import()` ยังค้างอยู่และ resolve ต่อ **หลังจาก** เคสนั้นจบแล้ว (หลัง `beforeEach` ของเคสถัดไปรีเซ็ต `state` ไปแล้ว) → โค้ดที่รออยู่เรียก `unlockUserLockoutAction(...)` แล้ว append audit row `user.lockout.unlock.rejected / SELF_UNLOCK_FORBIDDEN` ลง shared mock `state`
4. เคสถัดไป (TEAM→ALL) ตรวจ `state.audits` แบบ exact array → เห็น audit item แปลกปลอมที่รั่วมาจากเคสก่อน → assertion mismatch ที่บรรทัด 152

หลักฐานเชิงตรรกะ: อาการทั้งสอง**ต้องเกิดคู่กันเสมอ** (timeout มาก่อน แล้วค่อย mismatch) ซึ่งตรงกับบันทึกใน gates.json และการแก้ด้วย static import ตัดทั้งสองอาการพร้อมกัน เพราะไม่มี pending promise ที่มีชีวิตข้ามเคสอีก

## 3. คำตัดสิน: test-harness defect ไม่ใช่ authorization defect

- ตรรกะสิทธิ์ (`refuse self-unlock`, `TEAM-scoped actor → ALL-scoped target`) ไม่ถูกแตะและไม่ได้ผิด — เทสต์ยืนยันว่ายังปฏิเสธถูกต้อง (ผลลัพธ์ `ok:false` + audit `user.lockout.unlock.rejected`)
- ไม่มีสัญญาณว่า action ตรวจจับ scope ผิด: เคส TEAM→ALL ผ่านเมื่อไม่มี state รั่ว
- ความเสี่ยงต่อ authorization = **ศูนย์** เพราะเปลี่ยนเฉพาะวิธี import ในไฟล์เทสต์ ไม่แตะโค้ดที่ใช้จริง

## 4. Minimal safe change set (มีผลแล้วใน fd7e332)

```
src/app/(platform)/admin/unlock-user-lockout-action.test.ts
+ import { unlockUserLockoutAction } from "./actions";     // hoist ขึ้นบนสุด
- const { unlockUserLockoutAction } = await import("./actions");   // ลบ 3 จุดในตัวเทสต์
```
ไม่มีไฟล์อื่น, ไม่มี `vi.useFakeTimers` ที่ต้องปรับ, ไม่ต้องเพิ่ม timeout

## 5. ข้อเสนอเชิงป้องกัน (ไม่บังคับ)

- หลีกเลี่ยง `await import()` ภายในเคสที่มี timeout สั้น (< 10 วิ) ในโปรเจกต์นี้ — hoist เป็น static import เสมอ (บทเรียนเดียวกับ P61 ของ ferin-shop)
- เคสที่ตรวจ audit array ควร assert แบบ "contains" หรือกรองตาม `targetId` ของเคสตัวเอง แทน exact-array เพื่อกัน state รั่วจากเคสอื่นรายงานผิดเคส

## 6. ไม่แตะอะไรเลยในงานนี้

ไฟล์ที่สร้าง: `docs/evidence/unlock-lockout-repro-20261211/root-cause.md` (ไฟล์นี้) เท่านั้น — ไม่แก้ `src/**`, ไม่แตะ MapLibre CSS หรือไฟล์ dirty ของงานอื่น
