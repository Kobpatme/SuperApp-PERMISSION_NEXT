# QW‑1 — บันทึกตรวจส่งมอบ

**สถานะ:** เอกสารและภาพครบ; gate ของ checkout นี้ยังไม่ผ่าน (exit 2 จากไฟล์เดิมนอกขอบเขต). ไม่ใช่ QA verdict. ตรวจเมื่อ 8 ธ.ค. 2026 (+07:00), HEAD `65ffd1b9394172e1fb88affd6d68d2d66e23f2c7`. เขียนเฉพาะ `docs/design/quickwin-consistency/`; ไม่ stage/commit/push/deploy.

## หลักฐาน

| URL | 1440×900 | 375×812 |
|---|---|---|
| `/` | [dashboard](dashboard-1440x900.png) | [dashboard](dashboard-375x812.png) |
| `/work/mine` | [งานของฉัน](work-mine-1440x900.png) | [งานของฉัน](work-mine-375x812.png) |
| `/po-tracking` | [ติดตามใบสั่งซื้อ](po-tracking-1440x900.png) | [ติดตามใบสั่งซื้อ](po-tracking-375x812.png) |
| `/buildings` | [ข้อมูลอาคาร](buildings-1440x900.png) | [ข้อมูลอาคาร](buildings-375x812.png) |

ตรวจขนาด PNG ทั้ง 8 ไฟล์ด้วย Pillow และ parse [measurements.json](measurements.json) ได้. ใช้หน้าจริงหลังเข้าใช้ด้วย Browser Vault; [probe.js](probe.js) เก็บ CSS px ก่อนทำ privacy mask. ตำแหน่งภาพอยู่บนสุดของหน้า; บนมือถือบางตารางอยู่ต่ำกว่า viewport. ภาพแผนที่ไม่ได้ใช้ยืนยันตำแหน่งหรือความพร้อมของ tile. ไม่ใช้ fixture สังเคราะห์แทน record จริง.

**สิ่งที่ต่างจากการสรุป baseline:** บัญชีนี้เห็นปุ่มแถว Work 5/2/2/2 ตาม `.work-action-row` บนมือถือ; ไม่มีหลักฐานว่านิยามการนับของ Joy เหมือนกัน. Work desktop วัด 116.453125–116.953125px, mobile card 381.875–433.875px; อย่านำ mobile card ไปเทียบกับช่วง desktop. Dashboard/PO มี computed sticky บน `th` แต่ scrollport ไม่ได้เลื่อนแนวตั้งที่ baseline (`clientHeight === scrollHeight` สำหรับตัวอย่างทั้งสองขนาด); ยังไม่ใช่ sticky ที่พิสูจน์ด้วยการเลื่อนจริง. ตัวอย่าง `/buildings` พบ 8px ลูกศร, 10px มาตราส่วน, 11px controls/ป้ายของ SDK ตาม state. ไม่พบ 12.5px ใน sample default รอบนี้; ยังเก็บค่า 12.5px เป็น Joy baseline เท่านั้น.

## คำสั่งและผล

- ตรวจ checkout ด้วย `git rev-parse --short HEAD`, `git rev-parse HEAD`, `git diff --name-only`, `git status --short`, `git status --short --untracked-files=all`. อ่านเฉพาะด้วย `git ls-files`, `git grep`, `read_file`, `search_files` และเช็กเวลา `date '+%Y-%m-%dT%H:%M:%S%z'`.
- ตรวจไฟล์เดิมด้วย `sha256sum scratch/setup-f06-db.mjs scratch/verify-f06-final.mjs src/__security_evidence__/f06-audit-evidence.test.ts` ก่อนและหลัง: hash ตรงกันทุกไฟล์. `git diff --name-only` ไม่มี tracked changes; `git status --short` มีโฟลเดอร์เอกสารใหม่และไฟล์ untracked เดิมเท่านั้น.
- `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/login` แสดง 200 แต่ curl บน Windows คืน exit 23 เมื่อใช้ `/dev/null`; ยืนยันซ้ำด้วย `curl -sS -o NUL -w '%{http_code} %{content_type} %{redirect_url}\n'` สำหรับ `/login`, `/`, `/work/mine`, `/po-tracking`, `/buildings`: exit 0, login 200 และ 4 protected routes 307 ไป `/login?next=…` เมื่อไม่มี session. ไม่สตาร์ต server ใหม่.
- Browser CDP: `Page.bringToFront`, `Emulation.setDeviceMetricsOverride`, `Emulation.setEmulatedMedia`, `Runtime.evaluate`, `Page.captureScreenshot`. รอบแรกอ่าน DOM ที่ยัง hidden จาก React streaming และ capture timeout; ไม่นำตัวอย่างรอบนั้นมาใช้. รอบที่ใช้ผลรอ `main h1` แสดงจริงและ probe รอ fonts. วิเคราะห์ contrast ด้วยสูตร sRGB บนค่าที่อ่านจาก `tokens.css` โดยตรง.
- `cd "$HERMES_KANBAN_WORKSPACE" && npm run verify` ด้วย timeout ที่ขอ 900 วินาที (tool promote เป็น tracked background); ผลจาก `process_manage poll` = **exit 2**. ไม่แก้/ซ่อนไฟล์ protected เพื่อ rerun ให้ผ่าน. `test:db:privilege-inventory` ในสคริปต์จริงเป็นคำสั่ง `node --test` ที่ระบุใน `package.json`; ลำดับนี้ไม่ถูกเรียกเพราะหยุดที่ typecheck. ไม่รัน DB/integration/E2E.
- `node --check docs/design/quickwin-consistency/evidence/probe.js && npm run check:css && npm run check:imports && node --test scripts/check-import-closure.test.mjs`: **exit 0**. ผลนี้ไม่แทน `verify`.

### ท้าย output จริง — `npm run verify` (ทั้งหมดไม่เกิน 20 บรรทัดข้อความ)

```text
> permission-next-super-app@0.1.0 verify
> npm run lint && npm run typecheck && npm test -- --exclude "**/*.integration.test.ts" && npm run test:db:privilege-inventory && npm run check:css && npm run check:imports && node --test scripts/check-import-closure.test.mjs

> permission-next-super-app@0.1.0 lint
> eslint .

> permission-next-super-app@0.1.0 pretypecheck
> node scripts/write-build-info.mjs --ensure

> permission-next-super-app@0.1.0 typecheck
> tsc --noEmit

src/__security_evidence__/f06-audit-evidence.test.ts(56,38): error TS2344: Type '{ id: string; email: string; display_name: string; employee_code: string; status: string; }[]' does not satisfy the constraint 'Record<string, unknown>'.
  Index signature for type 'string' is missing in type '{ id: string; email: string; display_name: string; employee_code: string; status: string; }[]'.
```

### ท้าย output จริง — ตรวจ CSS/import แยก

```text
> permission-next-super-app@0.1.0 check:css
> node scripts/check-css-quality.mjs

553 files checked; 0 CSS quality violations; development-only legacy routes excluded (production 404)

> permission-next-super-app@0.1.0 check:imports
> node scripts/check-import-closure.mjs

import closure OK: 783 files checked
✔ healthy committed imports exit zero (1774.755ms)
✔ an imported file left untracked is reported with importer and target (1402.1045ms)
✔ an imported file deleted before the check is reported (1364.3892ms)
✔ alias and relative specifiers resolve while bare packages are ignored (1454.3329ms)
✔ generated JSON and Next dev type imports are ignored (1480.1366ms)
✔ --json emits the same violations as the text report (1690.6665ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9305.4023
```
