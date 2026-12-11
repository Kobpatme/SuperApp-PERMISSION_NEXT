# t_00a57efc — หลักฐานแก้ระยะห่างปุ่ม

วัดบน dev server เดิมที่ `127.0.0.1:3000` ด้วย Chromium/Playwright และ `getBoundingClientRect()` ก่อนและหลังแก้จาก baseline HEAD `549a54efab758b4871e48565e358ec571282a46c` ตัวเลขในตารางเป็น CSS px จาก JSON ไม่ได้ปัดเศษ

| รายการ | ก่อน | หลัง |
|---|---:|---:|
| Nav 1440×900 คู่ 1–2: right / left | 390.140625 / 394.140625 → **4** | 390.140625 / 398.140625 → **8** |
| Nav 390×844 คู่ 1–2: right / left | 118.140625 / 122.140625 → **4** | 118.140625 / 126.140625 → **8** |
| Header 390×844 คู่แจ้งเตือน→ธีม: right / left | 277 / 281 → **4** | 269 / 277 → **8** |
| Header 1440×900 ทั้ง 3 หน้า: ทุกคู่ใน `.actions` | **8** | **8** |
| 390×844 `/guarantees`: root scrollWidth − clientWidth | **0** | **0** |

- Nav ทั้ง 5 แท็บ: ช่องว่างหลังแก้ 8px ทั้ง 4 คู่; มือถือยังเลื่อนแนวนอนเฉพาะในกรอบ nav เดิม (scrollWidth/clientWidth = 738/372px หลังแก้)
- `.actions` มีปุ่มที่มองเห็น 3 ปุ่ม (แจ้งเตือน, ธีม, บัญชี) และแผงแจ้งเตือนที่ซ่อนอยู่ 1 node; ปุ่มค้นหาอยู่ข้าง `.actions` เป็นปุ่มที่ 4 ที่วัดเพิ่ม ทั้งสี่ปุ่มมีขนาด 44×44px อยู่ใน viewport รับ pointer และ Playwright trial click ได้โดยไม่สั่งงานจริง
- Header desktop บน `/guarantees`, `/buildings`, `/work`: control ทั้ง 4 สูง 44px; console/page errors 0 ทั้งก่อนและหลังในช่วงโหลดหน้าและวัด
- `before-*.png` และ `after-*.png`: ภาพครอป 4 มุมต่อรอบ (nav และ actions ที่ 1440px/390px); ปิดชื่อบัญชีในภาพ desktop
- `before-joy.txt`, `after-joy.txt`: ผลสคริปต์ของจอย (ปัดพิกัดเป็นจำนวนเต็ม); `before.json`, `after.json`: พิกัดแบบไม่ปัดเศษ, มิติ, gaps, hit tests, trial clicks, overflow และ console/page errors

## คำสั่งยืนยันหลักที่รันจริง

```bash
curl -sS --max-time 20 -I http://127.0.0.1:3000/guarantees
node .data/mint-qa-session.mjs --out .data/qa-token-gapfix.txt --minutes 45
TOKEN_FILE=.data/qa-token-gapfix.txt node docs/evidence/qa-guarantees-20261210/joy-gap-pinpoint.mjs # ก่อนและหลัง
TOKEN_FILE=.data/qa-token-gapfix.txt node docs/evidence/qa-gap-fix-20261210/measure.mjs before
TOKEN_FILE=.data/qa-token-gapfix.txt node docs/evidence/qa-gap-fix-20261210/measure.mjs after
node --check docs/evidence/qa-gap-fix-20261210/measure.mjs
node docs/evidence/qa-gap-fix-20261210/check-evidence.mjs
git diff --name-only
git diff --check -- 'src/app/(platform)/guarantees/deposit.css' src/styles/app-shell.module.css
sha256sum 'src/app/(platform)/buildings/permission-buildings.css'
npm run verify
```

`curl -I` ได้ HTTP 307 ไปหน้า login ตามคาด; Playwright ยืนยัน HTTP 200 และ URL ที่ถูกต้องด้วย QA session. การเก็บภาพรอบแรก error `mask.map is not a function` (exit 1) แล้วแก้ argument ของ Playwright เป็น array และรันก่อนแก้อีกครั้ง (exit 0) รอบหลังแก้และสคริปต์ตรวจหลักฐาน exit 0

AC5: `git diff --name-only` ทั้ง workspace มีไฟล์ `src/app/(platform)/buildings/permission-buildings.css` ที่แก้ค้างก่อนเริ่มด้วย (SHA-256 ตรงกันก่อน/หลัง) จึงไม่ตรงเงื่อนไขรายการทั้ง workspace แบบตรงตัว; งานนี้ไม่แตะไฟล์นั้น ไม่ stage หลักฐาน และตรวจไฟล์หลักฐานแยกด้วย `git ls-files --others --exclude-standard -- docs/evidence/qa-gap-fix-20261210` เพราะ `git diff --name-only` ไม่แสดง untracked files

`npm run verify` รันเบื้องหลัง (timeout 1,200 วินาที) จบ exit 0: lint 0 errors และ 2 warnings ในไฟล์ integration test ที่ไม่ได้แก้; typecheck จบ; Vitest 7,649 ผ่าน / 5 ข้าม; privilege-inventory fixtures 5 ผ่าน (ไม่ต่อฐานข้อมูล); CSS quality 559 ไฟล์ 0 violations; import closure ตรวจ committed HEAD 783 ไฟล์และ fixture tests 6 ผ่าน. ผลดิบอยู่ใน `verify-output.txt`.

ผลนี้เป็นการตรวจของผู้แก้ ไม่ใช่ผล QA อิสระ
