# Reproduce: unlock-user-lockout test failures

**การ์ด:** t_bfe24f88 (auto-decomposer) — จอยรันเอง 2026-12-11 10:58 (worker spawn ไม่ได้เพราะ gateway admission)
**HEAD ที่ทดสอบ:** `78a263f` (ตรงตามที่การ์ดกำหนด)
**คำสั่ง (รันเดี่ยว ไม่ขนาน):**
```
npx vitest run "src/app/(platform)/admin/unlock-user-lockout-action.test.ts"
```

## ผลจริง
```
RUN  v5.0.0 D:/WebApp/SuperApp PERMISSION_NEXT
Test Files  1 passed (1)
     Tests  4 passed (4)
  Duration  3.75s
EXIT=0
```
raw output: `vitest-run.log`

## เทียบกับ baseline ที่การ์ดอ้าง (gates.json)
`docs/evidence/fix-map-control-touch-target-20261211/gates.json` บันทึกอาการเดิม:
- self-unlock timed out (5s)
- เคสถัดไป (TEAM→ALL rejection) เห็น `SELF_UNLOCK_FORBIDDEN` audit item แปลกปลอมใน array ก่อน error ที่คาด
- stack: `unlock-user-lockout-action.test.ts:152:26`

## สรุป
- **reproduce ไม่ได้ที่ HEAD 78a263f** — เทสต์ทั้ง 4 เคสผ่านใน 3.75 วิ ไม่มี timeout และไม่มี audit mismatch
- อาการ "timeout แล้ว state รั่วไปเคสถัดไป" ตรงกับ root cause ที่แก้ไปแล้วในงาน t_1a5d102d (commit `fd7e332`: เปลี่ยน dynamic import ในเทสต์เป็น static import เพื่อไม่ให้ promise ค้างเขียน shared mock หลัง beforeEach)
- ไฟล์เทสต์นี้ไม่ได้ถูกแก้ในรอบนั้น (commit ล่าสุดของไฟล์คือ `cb485c5`/`bbd99bc`) → เป็นการหายไปของอาการจากฝั่ง shared-mock/dynamic-import ไม่ใช่การแก้ที่ตัวเทสต์
- ไม่มีการแก้ไฟล์ใด ๆ ในการรันรอบนี้ (มีแค่ `docs/evidence/unlock-lockout-repro-20261211/`)

**ข้อสรุปสำหรับบอร์ด:** การ์ดนี้เป็นโมต — ปิดได้ ไม่ต้องมี worker รันซ้ำ; ถ้าต้องการกันอาการกลับมา ให้เพิ่มเคสนี้เข้า gate ปกติ (`npm run verify` รันอยู่แล้วและเขียว)
