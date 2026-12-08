# FG‑1 · หลักฐานการตรวจ Figma แบบอ่านอย่างเดียว

วันที่ 8 ธ.ค. 2569. File key `VXZx2mWUSIDUyUkW7XEJnq`; [exact URL](https://www.figma.com/design/VXZx2mWUSIDUyUkW7XEJnq/User-Management-reports-%7C-Multi-theme---Dark-mode-%7C-Complex-Application--Community-?node-id=10-25746&p=f).

## การเปิดและตรวจ

1. Browser `fg1-reference`: exact URL ตอบ CloudFront 403 ครั้งแรก. Official embed `https://embed.figma.com/design/VXZx2mWUSIDUyUkW7XEJnq/?node-id=10-25746&embed-host=share` พากลับ URL ต้นทาง; หลังโหลด `document.title` เป็นชื่อไฟล์ Figma และ `document.querySelectorAll('canvas').length` เป็น 1. ตรวจภาพ Cover ที่ zoom 17%; ไม่ใช้ cover เป็นเกณฑ์ layout. เปิด viewer สำหรับ `2-36709` และ `0-1` แยก: canvas Light Large Desktop ที่ 13%, Screens ที่ 3% เห็นป้าย Light Mode และ Dark Mode. Browser มี “Sign up to comment, edit, inspect and more”; ไม่ลงชื่อเข้าใช้และไม่ทำ mutation ในไฟล์.
2. Figma MCP `get_metadata` exact node: `canvas 10:25746 Cover` และ `frame 12:39` 1920×1080. Top-level pages: `10:25746 Cover`, `0:1 Screens`, `14:68 Supports`. `get_design_context` ที่ Cover/Screens page ไม่คืนค่า layer (nothing selected); สำหรับ `2:36709` คืน node map. ใช้ `get_metadata` `0:1` เพื่ออ่าน XML geometry; ผลตอบขนาดใหญ่ สิ้นสุดระหว่างหน้า Light จึงไม่นำ IDs/ขนาดฝั่ง Dark จากผลนี้.
3. Figma MCP `get_screenshot` `0:1`: render 1900×1287, natural 10374×7022; เห็นสี่แนวสีและสี่ขนาดใน Light และ Dark; ใช้ยืนยันการมีอยู่เท่านั้น. `2:36917`: native render 1440×1324; ตรวจรายการ, breadcrumb, header/toolbar, rail, pagination; ไม่เห็น form/drawer เปิด/dashboard KPI ในหน้าที่ตรวจ. ดาวน์โหลดเฉพาะ render เพื่ออ่านในเครื่อง, ไม่เก็บ PNG ใน repo หรือแจกต่อ; ใช้ node links และค่าที่สังเกตแทน URL ชั่วคราว.

| Node | XML field ที่คัดเฉพาะข้อเท็จจริงเพื่อทำซ้ำ |
|---|---|
| `2:36709` | frame 1800×1324; `6:108820` w324; `2:36711` x324 w1476; `6:114895` h92; `6:114955` y92 h84 |
| `7:23944`, `6:113286` | Search w320 h44; Filter[Horizontal] x32 y16 w1412 h44 |
| `6:130564`, `6:130572`, `6:130554` | header cell h32; dense cells h48 (y32,80 ในคอลัมน์เดียวกัน) |
| `6:115428` | pagination w1476 h80 |
| `2:36917` | frame 1440×1324; `6:108667` w88; `2:36919` x88 w1352; `6:114470` h92; `6:114530` h84; `6:115400` h80 |
| `7:54033` | frame 900×1168; `7:54034` w84; `7:55169` h72 |
| `7:55207` | frame 390×1312; `7:55208` x0 w390; `7:55243` y68 h52 |
| `10:10371`, `7:59154`, `7:60328` | ตำแหน่งแถว Light ที่สอง: frame 1800×1324 / 900×1168 / 390×1312; sidebar/rail 324/84 สำหรับสองขนาดแรก. ชื่อ Blue มาจากสีที่เห็นใน render ไม่ใช่ variable name |

## สิทธิ์และ verification

- [Figma Community listing](https://www.figma.com/es-la/comunidad/file/1465610713808334322/user-management-reports-multi-theme-dark-mode-complex-application): ข้อความ “Made with BrixUI Design System” และ “Con licencia CC BY 4.0”. [BrixUI terms](https://www.brixui.com/license) ระบุปรับปรุง 15 เม.ย. 2025, ระบุเจ้าของและเงื่อนไข kit/assets/library ต่อผู้ซื้อ รวมข้อจำกัดแชร์กับทีมและแจกจ่าย. ไม่ยืนยันสิทธิ์ราย asset/สิทธิ์ทีม จึง reference only; ไม่ใช้ screenshot, component หรือ source จากไฟล์เป็น app asset.
- `contrast.tsv`: ค่าเป้าหมายจาก `tokens.css` เท่านั้น. แปลงช่อง sRGB ด้วยจุดตัด 0.04045; relative luminance น้ำหนัก 0.2126/0.7152/0.0722; ratio `(Lmax+.05)/(Lmin+.05)`. ตัดสินก่อนปัดเศษ; เป็นการคำนวณสีทึบ ไม่ใช่ runtime accessibility audit.
- Shell commands: `cd "$HERMES_KANBAN_WORKSPACE"`; `git rev-parse HEAD`; `git diff --name-only`; `git status --short` และ `git status --short --untracked-files=all`; `git diff --stat -- next-env.d.ts`; `git diff --ignore-space-at-eol -- next-env.d.ts`; `command -v browse` (ไม่พบ; ใช้ managed browser), `command -v timeout`; `timeout 900s npm run verify` (redirect ลง log แล้วจัดเข้า `evidence/phase1/verify.txt` ด้วย `mkdir -p`/`mv`); `curl -fsSL --max-time 30 -o <scratch PNG> <official short-lived MCP render>`; `cygpath -am`/`stat` แก้ตำแหน่ง scratch สำหรับ Windows; คำนวณ contrast ด้วย Python ใน browser tool หลัง shell inline script ถูกระบบปฏิเสธ. ไม่มี DB-backed/browser app test, commit, push, reset หรือแก้ source.
- Snapshot HEAD `96483d7835903f26f5f859cf063ee5433ee9a63c`; `npm run verify` process exit **0**. [Raw log และ 20 บรรทัดท้าย](verify.txt#L58). ไม่ตีความผลนี้เป็น visual sign-off. Working tree เดิมมี Phase 0, quick-win evidence และ untracked ที่ task ระบุ; `next-env.d.ts` ปรากฏระหว่างรอบ (Next generated import paths เปลี่ยนเป็น `.next/dev/types`), ไม่ทราบผู้เขียนจาก `git diff`; ไม่แก้หรือย้อนเอง.
