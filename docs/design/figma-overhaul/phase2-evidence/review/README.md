# FG‑2b · หลักฐานรอบแรก (ประวัติ)

**ผลรีวิวฉบับปัจจุบัน: [FINAL.md](FINAL.md)** — รอบนี้เป็นหลักฐานก่อนเข้าถึง authenticated pilot เท่านั้น ไม่ใช่ verdict ล่าสุด.

**สถานะ: รอ session QA (`needs_input`) — งด sign-off, ยังไม่ออก PASS / PASS-WITH-NOTES / FAIL ทางภาพ.** ผู้ใช้เป้าหมายคือพนักงานที่ต้องสแกนรายการ เปิดรายละเอียด และสร้างงานได้โดยไม่เสียบริบท. หลักฐานที่มีไม่พอพิสูจน์ flow เหล่านั้น และพบความเสี่ยงจาก source ที่ต้องวัดบนหน้าจริงก่อนสรุป.

- Candidate: `wt/t_28b631ac`, `HEAD 96483d7835903f26f5f859cf063ee5433ee9a63c` + CSS ที่ parent ยังไม่ commit (ไม่ใช่ HEAD อย่างเดียว).
- Target: `docs/design/figma-overhaul/phase1-target.md` อ่านจาก checkout หลักแบบ read-only เพราะไม่มีไฟล์ใน worktree. Joy รับ baseline พร้อม D1–D4 ใน comment parent อ้างถึง FG‑1 comment #254; สถานะ “ยังไม่อนุมัติ” ในเนื้อเอกสารคือ snapshot ก่อนมติ. การรับ target ไม่ใช่การรับ candidate.
- Runtime: ตรวจ listener เดิมที่ :3401; `/api/health` ยืนยัน build จาก branch `wt/t_28b631ac` `96483d783590`, HTTP 503 ด้วย `guarantee_storage_not_configured`; DB reachable. ใช้ instance ของ parent ซึ่งมีอยู่แล้ว ไม่เปิด dev server ซ้อน/ฆ่า process/แก้ env/เปิด bridge เพิ่ม (มติ parent ใช้ build+start, NAS ไม่จำเป็นสำหรับ pilot). `/work/mine` และ `/work/new` เปลี่ยนเส้นทาง HTTP 307 ไป `/login` พร้อม `next` ตรง route. Parent รายงาน session เก่าถูก supersede; รอบนี้ไม่ได้ replay session นั้น ไม่กรอกฟอร์ม และไม่ใช้ credential ข้าม origin. ภาพ [auth-gate.png](auth-gate.png) เป็นหลักฐานการติด auth เท่านั้น ไม่ใช่ภาพ pilot.

## ตารางผล / หลักฐาน

| ข้อ | ผล ณ รอบนี้ | หลักฐานและขอบเขต |
|---|---|---|
| 1. Side-by-side, 375/768/1024/1440/1920 + 320 ทั้ง Light/Dark | **รอ auth / ยังไม่เทียบ** | ตรวจ [Figma Light 1440](https://www.figma.com/design/VXZx2mWUSIDUyUkW7XEJnq/?node-id=2-36917) render 1440×1324 และ [Screens](https://www.figma.com/design/VXZx2mWUSIDUyUkW7XEJnq/?node-id=0-1) render 1900×1287 (natural 10374×7022) ด้วยภาพจริงแล้ว. เห็น rail → breadcrumb → หัวข้อและค้นในหน้า → filter/actions → ตาราง → pagination; Screens มี 4 families ต่อ mode และ 4 accent rows. ตาม D1/D4 ไม่มี native refs ตรง 320/375/768/1024/1920; วัดกับ product target ที่ widths เหล่านี้ ไม่ scale ภาพแล้วเรียกว่า same-size. Dark เทียบ hierarchy; ไม่อ้าง exact values. ไม่เก็บ/แจก render ของ Figma ใน repo ตามข้อจำกัดสิทธิ์. |
| 2. List / form / detail-drawer / dashboard | **รอ auth / พบ mismatch ใน source** | List เทียบโครงจาก Figma; form/detail เทียบ SuperApp target. Dashboard เป็น **นอก pilot ตาม target §3/§6**; ไม่ให้ผ่านโดยปริยายและไม่ใช้ breadcrumb ‘Dashboard’ เป็นหลักฐาน. ไม่เรียก full-page detail หรือ confirm dialog ว่า drawer; ตรวจพื้นผิวที่มีอยู่ตาม D4. ดู R2/R3 ด้านล่าง. |
| 3. Default / hover / focus / disabled / empty / error | **รอ auth** | เห็น affordance บางส่วนใน source (`src/components/work-create-form.tsx:38–45`, `src/styles/work.css:109–113`); ไม่ยืนยันภาพ, focus/error behavior หรือสัญญาณ empty vs filtered vs unavailable. |
| 4. Keyboard, focus และ Thai/extreme | **รอ auth** | มี skip link และ dialog wiring ที่ `src/components/app-shell.tsx:37–65`; ไม่ยืนยัน trap/restore, focus ไม่ถูกบัง, text clipping หรือ overflow จาก code. |
| 5. Sidebar / row / font size จริง | **ไม่มี measurement หลังแก้** | Parent `../measurements.json` เป็น baseline ก่อนแก้. CSS ประกาศ 248/80 และตาราง 13/14px บาง selector เท่านั้น ไม่ใช่ computed values. Desktop Work rows 64–96, mobile cards 224–320, header ≥44, และค่าคงที่ทดสอบ ±1px (ไม่ผ่อนขั้นต่ำ hit area). ที่ 320 ตรวจ root overflow และให้ตารางเลื่อนใน scrollport ตาม target. |
| 6. Slop ≤2/10 | **ยังไม่ให้คะแนน** | พบ rubric `references/surface-and-slop.md` แบบ read-only ใน skill ของ Joy ไม่ได้แก้ skill. Work list = Operate, form = Configure, detail/confirm = Command/Inspect; dashboard = Monitor (นอก pilot). 10 tells ต้องดูภาพจริง: gradient, hue, feature tiles, accent rail, blur, monument stat, icon topper, centering, type, wrong surface. ภาพ login, Figma หรือหลักฐาน source ใช้เป็นคะแนน pilot ไม่ได้. |

## Gap จัดตามผลต่อ sign-off

| ID | ระดับ / ความมั่นใจ | ข้อค้นพบ → สิ่งที่ต้องทำ |
|---|---|---|
| R1 | สูง · ยืนยัน access blocker | ไม่มี session ที่ใช้ตรวจภาพจริง จึงปิดทั้ง matrix, keyboard, metrics และ slop ไม่ได้. Joy จัด session QA ใหม่กับชุดข้อมูลสังเคราะห์ พร้อมช่วงเวลาที่ไม่ถูก supersede; ส่งผ่านช่องทางเก็บความลับ ไม่แปะ cookie ในการ์ด. |
| R2 | สูง · ยืนยัน mismatch ใน source; ยังไม่วัด runtime | `/work/new`: `work-create-form.tsx:42–43` ใช้ `FormGrid` และ `work.css:175–188` กำหนด 3 คอลัมน์บน desktop, 2 ตาม **viewport** ≤1024, 1 ที่ ≤600. Target `T.formSplit` วัด **กรอบ form 900px**, ใช้ไม่เกิน 2 เฉพาะ fields ที่จับคู่ และข้อความหลักเต็มแถว. ให้ผู้รับผิดชอบพิสูจน์ grid track ที่ 768/1024/1440 และกรอบ 899/900px; ปรับให้ตรง target หรือขอ exception ที่บันทึกไว้. |
| R3 | กลาง · ยืนยัน mismatch ใน source; ยังไม่วัด runtime | Nav drawer ที่ `app-shell.module.css:29–38` ใช้ `min(320px,100vw − 32px)` และที่ ≤360 ใช้ `100vw − 16px`, เทียบกับ `min(320px,100vw)`; breakpoint mobile ใช้ `max-width:900px` แม้ target ให้ rail ที่ 900px. นอกจากนี้ `shell.css:418–421` override ความกว้าง/ซ่อน label แต่ AppShell ส่ง `collapsed` ตาม preference เดิมและใช้ class CSS Module (`app-shell.tsx:37,53–60`); ตรวจความสอดคล้องของ accessible names, `aria-expanded`, tooltip และ width จริงที่ 900/1024 ก่อนยอมรับ. |
| R4 | กลาง · ข้อจำกัด reference ที่รับไว้แล้ว | ให้แนบ app screenshots ครบทุกขนาด/โหมด แต่ side-by-side แบบ exact เฉพาะ native frame ที่ยืนยันได้ ใช้ลิงก์ Figma ไม่ export ลง repo; 1920 cover ไม่ใช่ working screen. Target ไม่บังคับ dashboard ใน pilot. |

## ข้อสังเกตนอก scope

- Runtime health 503 (`guarantee_storage_not_configured`) — นอกขอบเขต Work UI; ไม่แก้ config.
- เกต first run หยุดที่ unit test Admin F1: timeout 5000ms และ mock query `select #2: scripted roles but queried positions`; focused rerun ไฟล์เดียวผ่าน 61/61. ยังไม่ฟันธง root cause หรือถือว่า focused rerun แทน full gate ได้. ไม่แก้ Admin/tests.
- Tracked diff เดิมของ parent คือ `src/styles/shell.css` และ `src/styles/work.css`; `git diff --name-only` แบบไม่ scope จึงไม่ควรว่าง และไม่เห็นไฟล์ review ที่ untracked. ใช้ hash ก่อน/หลังร่วมกับ `git status --short --untracked-files=all` แยก attribution. ไม่ stage/commit/push/reset และไม่แก้ tracked source/checkout หลัก.

## การตรวจที่ใช้

- จาก worktree: `git branch --show-current`, `git rev-parse HEAD`, `git status --short`, `git status --short --untracked-files=all`, `git ls-files -m`, `git ls-files -o --exclude-standard docs/design/figma-overhaul`, `git diff --name-only`, `git diff -- src/styles/shell.css src/styles/work.css`, `git diff --check`, `sha256sum src/styles/shell.css src/styles/work.css`, `test -d node_modules` (พบแล้ว ไม่ลง `npm ci`), `netstat -ano -p TCP` (ตรวจ listeners), `tasklist.exe /FI 'PID eq 19936'`. `tasklist` ตัวเลือกแบบ `//FI` ถูกปฏิเสธก่อนรันแบบถูกต้อง.
- HTTP GET :3401 `/api/health`, `/work/mine`, `/work/new` เพื่อตรวจสถานะ/redirect และเปิด `/work/mine` ด้วย browser เพื่ออ่าน URL/ฟอร์มว่างและเก็บ PNG; screenshot attempt แรก timeout จึงเก็บใหม่ใน isolated browser session. ตรวจ vault แบบ list เท่านั้น ไม่มีรายการตรง origin; ไม่ทดลอง sign in. Figma MCP `get_screenshot` `2:36917` และ `0:1`, ตรวจภาพจริงแบบ read-only. `jq` ไม่ติดตั้งและ inline Python ใน terminal ถูก policy ปฏิเสธ จึงอ่าน parent handoff แบบกรองผ่าน browser helper (ไม่แสดง credential).
- Shell gate: `npm run verify` (tool timeout 900s; exit 1), `npm test -- 'src/app/(platform)/admin/actions.security.test.ts'` (exit 0), `set -o pipefail && timeout 900s npm run verify 2>&1 | tee docs/design/figma-overhaul/phase2-evidence/review/verify-retry.txt` (**exit 0**). ไม่มี integration/browser suite หรือ production build ใหม่ใน ship gate; `verify` ไม่ใช่ `next build` และไม่แทน visual acceptance.

## ผลเกตและหลักฐานท้ายคำสั่ง

Full gate รอบยืนยันผ่าน: 246 files, 7,628 passed / 1 skipped; DB privilege fixture 5 ผ่าน, CSS 553 ไฟล์ / 0 violations, import closure 783 ไฟล์ และ fixture 6 ผ่าน. [Raw log](verify-retry.txt) · [20 บรรทัดท้ายจริง](verify-retry.txt#L59-L78). รอบแรก exit 1, targeted exit 0 และรอบเต็มครั้งถัดมา exit 0; บันทึกความไม่คงที่ของชุดทดสอบไว้โดยไม่เปลี่ยนโค้ดหรือตัวตั้งค่า.

ตรวจ Git หลังเกต: staged diff ว่าง; `git diff --name-only` แสดงเพียงสองไฟล์ CSS เดิม ซึ่ง SHA‑256 ตรงก่อนเริ่มทั้งคู่. Reviewer เพิ่มเฉพาะ `review/README.md`, `review/auth-gate.png`, `review/verify-retry.txt` (untracked). `git diff --check` exit 0.
