# FG-2b-R2 · ผลรีวิว G1–G3

**Visual acceptance: FAIL สำหรับสิ่งที่ `:3406` เสิร์ฟ — ยังไม่แนะนำให้ Joy sign-off.** พนักงานยังต้องเลื่อนมากกว่าที่ตั้งเป้าไว้เพื่อสแกนงาน, พื้นที่กดเลือกงานเล็กเกินไป และจำนวนคอลัมน์ไม่ย่อตามกรอบฟอร์ม. พบความต่างระหว่าง CSS ใน worktree กับ CSS ที่ browser โหลดจริง จึง **ยังไม่ยืนยันผลของ FG‑2a‑FIX เมื่อ build จาก source ชุดนั้นครบ**. ผลนี้ไม่ใช่ QA PASS, Thai sign-off หรือคำตัดสิน release.

## ผลวัดจากหน้าเว็บจริง

หน่วย CSS px ที่ zoom 100%. ใช้เลข G1–G3 ตามการ์ดรอบนี้ และเกณฑ์ [FG‑1 §2–3, §5 D3](../../../../../../../docs/design/figma-overhaul/phase1-target.md). [ตัวเลข DOM/หลักฐาน CSSOM](measurements.json) · [ผลคำสั่งจริง](capture-output.txt).

| เกณฑ์ | ผลบน `:3406` | หลักฐาน และความหมายต่อการใช้งาน |
|---|---|---|
| **G1 · ความสูงแถว** (สูง) — เดสก์ท็อป 64–96; การ์ดที่ ≤650 เป้า 224–320 | **FAIL** | ที่ 1440×1324 ทั้ง Light/Dark แถว **108.95 / 108.95 / 108.95 / 107.95**; หัวตาราง **44** ผ่านเฉพาะหัวตาราง. Scroll wrapper **1102×480.81**, table **1280×478.81**. การ์ดทั้งสี่ที่ 375 สูง **447.47** และที่ 320 สูง **485.84**. [1440 Light](mine-1440-light.png) · [1440 Dark](mine-1440-dark.png) · [375 ตำแหน่งการ์ดแรก](mine-375-row.png). |
| **G2 · พื้นที่กด checkbox และ rail** (สูง) — อย่างน้อย 44×44 ทั้งสองแกน | **FAIL** | Desktop: select-all มี `<th>` **51.19×44**; checkbox แถวมี `<td>` **51.19×107.95–108.95**. ทั้งคู่ไม่มี wrapping label หรือ associated label; hit-test ที่ขอบด้านในของ cell ตกที่ `TH/TD` ส่วนจุดใน input ตกที่ `INPUT` และ source ผูกการเลือกกับ input ไม่ใช่ cell. พื้นที่กดที่ตรวจได้จึง **13×13** ไม่ใช่ขนาด cell. ที่ 375 cell แถว **301×31**, input **270×13**; ที่ 320 **246×31**, input **215×13**, ไม่มี label ขยายเช่นกัน. ที่ 901/1024 sidebar ยัง **248px** แทน rail **80px** และตัวควบคุมใน sidebar มีสูงต่ำสุด **40px**; ที่ 900 ไม่มี rail, ปุ่มเปิด drawer **44×44** (ผ่านเฉพาะปุ่มนั้น). [Checkbox 1440](mine-1440-light.png) · [Sidebar ที่ 1024](mine-1024-rail.png) · [375](mine-375-row.png). |
| **G3 · คอลัมน์ตามกรอบฟอร์ม** (สูง) — cap 960; ตั้งแต่ 900 ใช้ 2 เฉพาะช่องที่เป็นคู่; ต่ำกว่า 900 ใช้ 1; รายละเอียดงานเต็มแถว | **FAIL** | วัด `.work-create-page-form` โดยปรับ viewport จนได้ **กรอบนอก 960 / 900 / 640 จริง**: สอง `.ui-form-grid` ได้ **3 / 3 / 2 tracks** ตามลำดับ แทน **2 / 2 / 1**. ที่ 1440 กรอบกว้าง **1104** เกิน cap; ที่ 375 กรอบ **335** เป็น 1 track (ผ่านเฉพาะกรณีนี้). ที่กรอบ 900 ช่องรายละเอียดงานวางเคียงหมายเหตุแทนที่จะกินเต็มแถว. [960](form-target-960.png) · [900](form-target-900.png) · [640](form-target-640.png) · [375](form-375-natural.png). |

### G1 · ไม่เข้าข้อยกเว้นข้อความยาว (§5 D3)

ตัวอย่างแถว 1–3 ที่สูง 108.95px มีหัวข้องานหนึ่งบรรทัด **22.39px**, รหัส/อัปเดตสองบรรทัด **38.38px**, โน้ตหนึ่งบรรทัด **19.19px** และช่องว่างตาม layout. แม้แต่แถวที่หัวข้องานยาวเพียง 9 ตัวอักษรก็สูงเท่ากัน. การขึ้นบรรทัดที่สองของข้อมูลกำกับและพื้นที่เหนือ–ใต้เป็นรูปแบบที่เกิดซ้ำ ไม่ใช่กรณีข้อมูลยาวเฉพาะรายการหรือ text resize; จึงไม่ควรยกเว้นให้แถวปกติทั้งชุด. ให้รักษาภาษาไทยที่อ่านได้และรายละเอียดฉบับเต็มผ่านลิงก์เดิม โดยจัดชื่อ–รหัส/วัน–สรุปใหม่ให้หนาแน่นขึ้นก่อนพิจารณาข้อยกเว้นเฉพาะแถว.

### G3 · แยกกรอบนอกจาก content box

| Viewport | กรอบนอก / content box | Tracks ที่เห็น (ข้อมูลทีม/KPI และรายละเอียดงาน) | เป้าตามกรอบนอก |
|---:|---:|---:|---:|
| 1440 | 1104 / 1062 | 3 / 3 | cap 960 แล้ว 2 เฉพาะคู่ |
| 1296 | 960 / 918 | 3 / 3 | 2 |
| 1237 | 901 / 859 | 3 / 3 | 2 |
| 1236 | 900 / 858 | 3 / 3 | 2 |
| 1235 | 899 / 857 | 3 / 3 | 1 |
| 976 | 640 / 598 | 2 / 2 | 1 |
| 375 | 335 / 301 | 1 / 1 | 1 |

ค่าตารางเป็นการย่อ viewport จริง **ไม่แตะ inline style**. ทำ probe เสริมแยกต่างหากใน browser: ตรึง viewport 1440 แล้วเปลี่ยนเฉพาะความกว้างชั่วคราวให้ content box เป็น 960/900/640; ทั้งสอง grid ยัง 3 tracks ทุกขนาด และ computed `container-type: normal`. Probe นี้ใช้แยกพฤติกรรมกรอบจาก viewport ไม่ใช้เป็นภาพตัดสิน และคืนค่า inline หลังวัดแล้ว. ในรอบแก้ให้ทดสอบ 899/900/901 ที่กรอบนอกจริงด้วย เพราะ container query อ่าน content box ไม่ใช่กรอบนอกรวม padding/border.

## ความน่าเชื่อถือของ build และขอบเขต

- Browser เปิด `/po-tracking` ก่อน แล้วคลิกเมนูจริงไป `/work/mine` หรือ `/work/new`; ที่ 320/375 เปิด drawer ก่อน. รอ shell hydration, หน้าปลายทางและฟอนต์. สี่ navigation ตรวจว่าอยู่ document เดิม; main-frame document requests เป็น `/po-tracking` ทั้งสี่ครั้ง. ไม่ทดสอบ direct SSR anomaly `t_85c50ea4` และไม่นำมาคิดผล. ไม่มี login form, submit, preview action, แก้ข้อมูลหรือเปลี่ยน grants. ภาพปกปิดบัญชีและรายละเอียดงานบางส่วน; blur ที่ใช้ปิดข้อมูลไม่ใช่เอฟเฟกต์ของ UI.
- `/api/health` รายงาน `productionReady=true`, `shortCommit=96483d783590`, `branch=codex/system-improvements-round-1`, `builtAt=2026-12-08T07:29:38.056Z`; worktree คือ `wt/t_28b631ac` HEAD เดียวกันแต่มี diff FG‑2a‑FIX ที่ยังไม่ commit 4 ไฟล์. Branch string และ health อย่างเดียวบอกไม่ได้ว่า build มี uncommitted CSS ชุดไหน. บนทั้งสองหน้าอ่าน CSSOM ได้ 5 sheets; ไม่พบ marker ของ checkbox 44px, sidebar min-touch, form 960/inline-size หรือ form `@container` 900 ที่อยู่ใน source worktree. ตัวเลข runtime ยืนยันว่ากฎเหล่านั้นไม่ได้ให้ผลที่ต้องการ. ไม่ฟันธงว่าเกิดจาก build เก่า, chunk คนละชุด หรือกลไกอื่นก่อน operator ยืนยัน build inputs และ assets ที่เสิร์ฟ.
- [หลักฐาน Joy](../fix-round/measurements.json) วัดแถวได้ 108–109, header 44, input 13×13 ซึ่งทวนได้; รอบนี้เพิ่ม wrapper, label, hit-test และฟอร์มที่ render จริง. การทวนนี้ให้ verdict เฉพาะ instance ที่ได้รับ ไม่ตัดสิน source โดยนำตัวเลขจาก build คนละชุดไปสวม.
- **Slop 1/10** (เกณฑ์ ≤2): นับข้อ #10 จากหน้า Operate บนมือถือ—รายการแรกเริ่มต่ำ และการ์ดกินพื้นที่หน้าจอจนสแกนเทียบงานถัดไปยาก. Form ยังอ่านเป็นหน้า Configure; ไม่พบข้อ #1–9 ในภาพที่ตรวจ. เงาด้าน shell หนักกว่าเป้า flat แต่ไม่ใช่ glass; ไม่นำคะแนน slop มาแทน G1–G3.

## ข้อเสนอให้ Joy / เจ้าของ

1. **ยังไม่ sign-off และไม่ขยาย pilot.** ให้ operator ยืนยัน build ที่รวม FG‑2a‑FIX ทั้งสี่ไฟล์ด้วย fingerprint ของ source และ CSS ที่ browser ได้รับก่อน แล้ววัดซ้ำผ่าน client navigation. อย่าเริ่มแก้ซ้ำจากตัวเลขของ `:3406` จนยืนยันว่าเทียบกับ candidate ที่ถูกต้อง.
2. ถ้าบน candidate ที่ยืนยันแล้วผลยังไม่ผ่าน ให้ส่งกลับเฉพาะสามจุด: จัดแถวปกติ/การ์ดให้เข้าเกณฑ์โดยไม่ตัดไทยและจดข้อยกเว้นรายกรณี; ทำ input หรือ label ที่กดได้จริง ≥44×44 พร้อม rail ที่ 900–1439; ใช้กรอบฟอร์มเป็นเกณฑ์ที่ 640/899/900/901/960 และให้ช่องยาวเต็มแถว. เก็บภาพ Light/Dark และวัด wrapper/track ซ้ำก่อนเสนอเจ้าของตัดสิน.

## คำสั่งและผลจริง

รันจาก worktree: authenticated `curl` GET `/po-tracking` คืน HTTP 200 แต่ `-o /dev/null` จบด้วย curl 23 บน Windows; browser ยืนยันเส้นทางและเนื้อหาจริงแยกต่างหาก. `curl -fsS …/api/health` exit 0; `npm ls playwright @playwright/test --depth=1` พบ Playwright 1.62.1; `npm exec --no -- playwright install --dry-run chromium` แสดงแผนติดตั้งเท่านั้น (ไม่ได้ติดตั้ง); ตรวจพบ Chrome ที่ติดตั้งอยู่และใช้ channel `chrome`. `node --check …/capture.cjs` และ `node …/capture.cjs` exit 0 ทั้งสองรอบ; [stdout จริง (รวม 20 บรรทัดท้าย)](capture-output.txt). `git rev-parse --short HEAD`, `git rev-parse HEAD`, `git branch --show-current`, `git status --short --untracked-files=normal`, `git diff --stat`, `git diff --cached --name-only`, `git diff … | git hash-object --stdin`, `git hash-object --no-filters` ทั้งสี่ไฟล์ก่อน–หลัง และ `git diff --check` ใช้ยืนยันขอบเขต; hash ทั้งสี่ตรงกัน, ไม่มี staged diff และ diff check exit 0 (มีคำเตือน LF/CRLF เดิม). คำสั่ง discovery ที่รวม `node -p` และ Python `execute_code` ถูก policy ปฏิเสธก่อนรัน; ใช้ `npm ls` และอ่าน JSON ด้วย file tools แทน. **ไม่ได้รัน `npm run verify` ซ้ำ**; อ้างผล upstream `t_4c1b416e`: exit 0 + Work tests 8 ผ่าน. เขียนเฉพาะ `phase2-evidence/review-round2/`; ไม่แก้ app code, commit, push หรือ grants. `hermes profile list` ยืนยันโปรไฟล์ operator ก่อนเปิดงานตามต่อ `t_f5f21148`; `test -f` ยืนยันเอกสาร FG‑1 และ JSON ของ Joy ตาม relative links (ครั้งแรก path FG‑1 สั้นไปหนึ่งขั้น จึงแก้ลิงก์และทดสอบผ่าน). `tar -czf …` / `tar -tzf …` สร้างและตรวจรายการไฟล์ในชุดส่งมอบ: รายงาน, JSON, สคริปต์, stdout และ PNG 14 ใบ.
