# FG‑2b‑R3 · ทวน G1–G3 บน build ของ FG‑2a‑FIX‑R3

**แนะนำให้ Joy ชะลอ sign-off:** ยืนยัน build และ asset ที่วัดได้ แต่ **G1 การ์ดมือถือเกินเป้า, G2 พื้นที่กดจริงของ select-all และลิงก์ย่อยใน rail ต่ำกว่าเป้า, G3 ฟอร์มสลับคอลัมน์ช้ากว่าเกณฑ์ 900px**. นี่คือผล UX review เฉพาะจุด **ไม่ใช่ owner sign-off หรือ QA PASS**.

## 1 · Provenance ก่อนวัด

- **`http://127.0.0.1:3419`**, branch **`wt/t_28b631ac`**, short commit `96483d783590`, build **`2026-12-08T09:58:47.670Z`**. Health เข้าถึง DB ได้; `degraded` เพราะ `guarantee_storage_not_configured` ไม่ใช่ผลตรวจ production readiness. ไม่ใช้ `:3400` หรือ `:3406` ตัดสิน.
- `.next/BUILD_ID` **`iv8Y6UB3sXU4CACV_2qmm`** ตรงกับ [FG‑2a‑FIX‑R3](../fix-round3/IMPLEMENTATION.md#verification-performed) (SHA ของบรรทัดถัดไปติดกับ ID ที่ไม่มี newline ใน handoff). Build ใหม่กว่าไฟล์ fix ทั้งสี่: `work-create-form.tsx` `07:49:59.171Z`, `work-list.module.css` `09:32:45.643Z`, `shell.css` `08:16:07.668Z`, `work.css` `09:44:23.028Z`. Fingerprint ทั้งสี่และ ID ไม่เปลี่ยนระหว่างตรวจ; รายละเอียดอยู่ใน [JSON](live-measurements.json).
- Session จากไฟล์เดิมได้ `307 reason=superseded`; session สำรองที่ Joy อนุญาตเข้าจุดเริ่มต้นได้ และ GET HTML ของ Work ทั้งสองเป็น `200` ไม่ตาม redirect. HTML อ้าง 4 chunks ต่อหน้า; CSSOM หลัง client navigation มี 5 chunks ต่อหน้า (รวม CSS จากหน้าเริ่มต้น). HTTP SHA-256 ตรงกับ disk ทุกไฟล์:

| Asset ใต้ `/_next/static/chunks/` | SHA-256 |
|---|---|
| `01ymu9381fko3.css` | `3cd766586e10897a18b0390b5bae7b584ee5b84d83490de6f2c8de460b49b318` |
| `01alcqzwu-0b3.css` | `b320ae8e0719beb844e56788a902dab2cd781e98d1b3d94a8cbd75d6ee3a63f1` |
| `12vd9tsi80xz-.css` | `17d983c6cd276701de1445897cfc42d025167e183be900fe4a9e95e827c1773e` |
| `1ty-2srz3c60i.css` | `5a7801005b076a54d32363022b474051e8f8d70260f050f6352261848aff53b3` |
| `3vly9kyiwfku-.css` | `76d9eda92e7c4725762e5ecf6e656fd4bc0ca499d21b63d77c77bfeb4a74c5e8` |

| Marker ใน CSSOM (normalize whitespace/quote) | สิ่งที่พบจริง |
|---|---|
| Checkbox 44 | Work scope ทั้ง checkbox แถวและ select-all ตั้ง `44px` สองแกน |
| Sidebar minimum touch | `[data-shell-sidebar] :is(a,button)` มี min-width/min-height จาก `--size-control-touch:44px` |
| Rail 900–1439 | พบ media rule `900–1439`; drawer override ทำงานจริงที่ 900 |
| Form cap 960 + inline-size + query 900 | พบ cap และ `container-type:inline-size`; กฎจริงที่ผูก `.ui-form-grid` คือ **`@container (max-width: 901px)` ไม่ใช่ literal 900**. Marker ตามสเปกจึงไม่ครบ 4/4 แม้เอกลักษณ์ build/asset ยืนยันได้. ผลวัดด้านล่างชี้ defect ของ build นี้ ไม่ใช่การรับรอง gate |

## 2 · ผล G1–G3

หน่วย CSS px, zoom 100%, local Chrome. แต่ละเส้นทางเริ่มใหม่ที่ `/po-tracking` แล้วคลิกลิงก์; `window.__fgReviewSameDocument === true` ทั้ง 16 ปลายทางใน matrix. เปิด drawer ก่อนที่ 320/375. วัดเมื่อแท็บ visible และโหลดฟอนต์แล้ว. ตัวเลขเหมือนกันทั้ง Light/Dark; root horizontal overflow 0px ทุกคู่.

| Viewport | G1 แถว/การ์ด | G2 checkbox แถว / shell | G3 outer/content; tracks |
|---|---|---|---|
| 1440×1100 | 93.47, 93.47, 93.47, 92.47 | 44×44; sidebar 248px | 960/918; 2/2 |
| 1024×1100 | 93.47, 93.47, 93.47, 92.47 | 44×44; rail 80px | 856/814; 1/1 |
| 375×812 | 389.91 ทั้ง 4 การ์ด | 44×44; drawer | 335/301; 1/1 |
| 320×812 | 424.69 ทั้ง 4 การ์ด | 44×44; drawer | 280/246; 1/1 |

**G1 · เดสก์ท็อปผ่าน 64–96px; การ์ดมือถือไม่ผ่าน 224–320px.** ทั้งสี่ใบเกิน 320 ที่ทั้ง 375/320 ไม่ใช่เฉพาะกรณีที่พิสูจน์แล้วว่าเป็นข้อความยาวหรือ text resize. ไม่แนะนำให้ใช้ D3 เป็นข้อยกเว้นทั้งชุด. ลด label/ช่องว่าง/การจัดกลุ่มซ้ำโดยรักษาสถานะ กำหนดส่ง คำสั่งและทางเปิดรายละเอียด แล้วทวนชุดข้อความปกติแยกจาก long-content/text-resize. ไม่บังคับ fixed height เพื่อซ่อนข้อมูล.

**G2 · ไม่ผ่านพื้นที่กดจริง.** Checkbox แถวกล่อง 44×44 และ hit-test 20/20 จุดหลัง scroll ทั้ง 8 คู่. แต่ select-all กล่อง 44×44 เหลือ **38×44** ที่ 900/901/1024/1439/1440 (ด้านขวาตกที่ `TH`; 1024/1440 พบจุดหลุดขวาทั้งสองธีม). มือถือซ่อน select-all. Rail กว้าง 80px ที่ 901/1024/1439 และกล่องขั้นต่ำ 44×44 แต่ `.sidebar-child-link` กล่อง 44×44 เหลือ **33×44** (ด้านขวาตกที่ `ASIDE`). ที่ 900/375/320 ไม่มี sidebar และปุ่ม drawer กดได้ตามแกน **44×44**. วัดด้วย `elementFromPoint` ทุก 1px บนแกนที่ผ่านจุดกึ่งกลางหลัง scroll และตรวจมุม inset แยก ไม่ตัดสินจากมุมโค้ง. แก้พื้นที่จัดวาง/การตัดขอบ ไม่ใช่เพิ่ม `min-width` ซ้ำ.

**G3 · ไม่ผ่านจุดสลับ 900; cap และช่องรายละเอียดเต็มแถวผ่าน.** วัด outer จริงโดยเปลี่ยน viewport เท่านั้น ไม่ override CSS:

| Viewport | Outer | Content | Tracks สอง grids | ช่อง Job / grid |
|---|---:|---:|---|---|
| 1067 | 899 | 857 | 1/1 | 831/831 |
| 1068 | 900 | 858 | **1/1** | 832/832 |
| 1069 | 901 | 859 | **1/1** | 833/833 |
| 1109 | 941 | 899 | 1/1 | 873/873 |
| 1110 | 942 | 900 | **1/1** | 874/874 |
| 1111 | 943 | 901 | **1/1** | 875/875 |
| 1112 | 944 | 902 | 2/2 | 876/876 |
| 1200 | 960 | 918 | 2/2 | 892/892 |

แม้ตีความ 900 เป็น CSS content box ก็ยังไม่ตรง: content 900/901 ยัง 1 track. จุดสลับจริง **outer 944 / content 902**. ที่ 1440 กรอบ cap 960 และช่อง Job เต็ม grid 892px; ช่อง Job เต็มแถวทุกคู่ matrix และจุดขอบที่ทดสอบ. ให้ query วัดกรอบตามสเปก (เช่น wrapper ที่ไม่รวม padding ของฟอร์ม), ใช้ 1 track เมื่อ **ต่ำกว่า 900** แล้วทวน outer 899/900/901/960. ความมั่นใจสูงทุกข้อสำหรับสถานะ/ชุดข้อมูลที่วัด ไม่ครอบคลุม QA หรือ a11y ทั้งระบบ.

## 3 · ภาพและหลักฐาน

ภาพ mask ข้อมูลบัญชี/ข้อความรายการและค่าใน select; วัด geometry ก่อน mask. ภาพ `card` เลื่อนมาที่การ์ดแรก. ไม่ให้คะแนน slop เพราะรอบนี้ตรวจเฉพาะ acceptance สามข้อ.

| Viewport | Work Light | Work Dark | Form Light | Form Dark | การ์ดแรก |
|---|---|---|---|---|---|
| 1440 | [ภาพ](mine-1440-light.png) | [ภาพ](mine-1440-dark.png) | [ภาพ](new-1440-light.png) | [ภาพ](new-1440-dark.png) | — |
| 1024 | [ภาพ](mine-1024-light.png) | [ภาพ](mine-1024-dark.png) | [ภาพ](new-1024-light.png) | [ภาพ](new-1024-dark.png) | — |
| 375 | [ภาพ](mine-375-light.png) | [ภาพ](mine-375-dark.png) | [ภาพ](new-375-light.png) | [ภาพ](new-375-dark.png) | [Light](card-375-light.png) / [Dark](card-375-dark.png) |
| 320 | [ภาพ](mine-320-light.png) | [ภาพ](mine-320-dark.png) | [ภาพ](new-320-light.png) | [ภาพ](new-320-dark.png) | [Light](card-320-light.png) / [Dark](card-320-dark.png) |

[JSON หลักฐาน](live-measurements.json) · [สคริปต์ capture](capture-r3.cjs) · [ตัวตรวจหลักฐาน](verify-r3.cjs) · [20 บรรทัดท้ายจาก verifier](verify-output.txt).

## 4 · คำสั่งและขอบเขต

จาก root worktree: `git status --short`, `git rev-parse HEAD`, `git diff --check`, `TZ=UTC stat -c '%y %n' <4 fix files>`, `sha256sum` ของไฟล์ fix ทั้งสี่/`.next/BUILD_ID`/CSS ห้าไฟล์; `curl -sS --max-time 8 http://127.0.0.1:3419/api/health`; `curl` แบบไม่ตาม redirect ไป `/po-tracking` พร้อม session จากไฟล์เดิม (307); `curl -fsS <3vly9kyiwfku-.css> | sha256sum` ตรง disk. `node --check <capture-r3.cjs>` และ `FG_TOKEN=<ไม่แสดง> node <capture-r3.cjs>` รันสามครั้งเพื่อเพิ่ม coverage; `node <verify-r3.cjs>` ตรวจ 20 PNG, same-document, hash equality และ boundary (exit 0 ของสคริปต์ตรวจหลักฐาน ไม่ใช่ผล acceptance). ทางลัด `node -p` ถูก policy ปฏิเสธก่อนรัน จึงใช้ verifier file. `git diff --check` exit 0 มีคำเตือน LF→CRLF เดิม. ไม่รัน ship gate: ไม่มีการแก้ app และนี่เป็น UX review เฉพาะจุดบน loopback ที่จัดไว้.

รวบรวมไฟล์ด้วย `python3 -m zipfile -c FG-2b-R3-evidence.zip …` และ `python3 -m zipfile -t FG-2b-R3-evidence.zip` (`Done testing`); ตรวจจำนวนบรรทัดและขนาดด้วย `wc -l verify-output.txt` และ `du -h FG-2b-R3-evidence.zip`.

เขียนเฉพาะ `review-round3/`. ไม่ login ผ่านฟอร์ม/submit/แก้รายการ/สั่งเขียน DB โดยตรง (อนุญาตเฉพาะ `lastSeenAt` ตามปกติของ authenticated GET), ไม่แก้ app หรือหลักฐาน read-only และไม่ commit/push/deploy.

<details>
<summary>ประวัติ attempt 1 — blocker เดิมที่แก้แล้ว; ไม่ใช้ตัดสินรอบปัจจุบัน</summary>

### FG‑2b‑R3 · Attempt 1 — ติด blocker ก่อนวัด

**ยังไม่ออก verdict G1/G2/G3 และไม่ใช่ owner sign-off หรือ QA PASS.** ยืนยัน branch, เวลา build, BUILD_ID บนดิสก์ และ hash ของ public CSS ได้ แต่ session ที่ระบุในโจทย์ถูกแทนที่ ทำให้ยืนยัน CSS จาก HTML/CSSOM ของหน้า Work จริงไม่ได้ ไม่ใช้ตัวเลขหรือภาพจากรอบอื่นแทนการวัดรอบนี้

## 1. Provenance ที่ยืนยันได้บน `http://127.0.0.1:3419`

`/api/health`: `build.branch=wt/t_28b631ac`, `build.shortCommit=96483d783590`, `build.builtAt=2026-12-08T09:58:47.670Z`, `database=true`. Health เป็น `degraded` เพราะ `guarantee_storage_not_configured`; ไม่ใช่เหตุของ auth redirect ที่พบ

| ไฟล์ fix | mtime (UTC) |
|---|---|
| `src/components/work-create-form.tsx` | `2026-12-08T07:49:59.171141100Z` |
| `src/features/work/screens/work-list.module.css` | `2026-12-08T09:32:45.642545000Z` |
| `src/styles/shell.css` | `2026-12-08T08:16:07.667638700Z` |
| `src/styles/work.css` | `2026-12-08T09:44:23.028226300Z` |

เวลา build ใหม่กว่าทั้งสี่ไฟล์. Worktree `.next/BUILD_ID` คือ **`iv8Y6UB3sXU4CACV_2qmm`** ตรงกับ [FG‑2a‑FIX‑R3](../fix-round3/IMPLEMENTATION.md#verification-performed): บรรทัดนั้นติดกับผล `sha256sum` เพราะไฟล์ไม่มี newline; ค่าต่อท้าย `0ba707a27dd3285f3835c4fa79262c815809dde96f90b8565582831919a53778` ตรงกับ SHA-256 ของ `0_7rmydtxvrgd.css` ไม่ใช่ส่วนหนึ่งของ BUILD_ID

| Public asset ที่ตรวจที่ `/_next/static/chunks/` | SHA-256 ตรงกันระหว่าง HTTP 200 กับ `.next/static/chunks/` |
|---|---|
| `1ty-2srz3c60i.css` | `5a7801005b076a54d32363022b474051e8f8d70260f050f6352261848aff53b3` |
| `01alcqzwu-0b3.css` | `b320ae8e0719beb844e56788a902dab2cd781e98d1b3d94a8cbd75d6ee3a63f1` |
| `01ymu9381fko3.css` | `3cd766586e10897a18b0390b5bae7b584ee5b84d83490de6f2c8de460b49b318` |

[JSON หลักฐาน](public-css-probe.json) · [สคริปต์](probe-public-css.cjs). Chrome parse กฎจาก CSS ที่โหลดด้วยเอกสารทดสอบแยกโดยไม่ใช้ session; **ไม่ใช่ CSSOM ของ `/work/mine` หรือ `/work/new`**. ตัด whitespace และ quote ก่อนเทียบ แล้วเก็บ `cssText` ต้นฉบับไว้ใน JSON:

| Marker | สิ่งที่พบใน CSSOM ของเอกสารทดสอบ |
|---|---|
| Checkbox 44 px | กฎ scope Work workspace กำหนด `width/min-width/height/min-height:44px` ทั้ง checkbox แถวและหัวตาราง |
| Sidebar min-touch 44 | `[data-shell-sidebar] :is(a, button)` ตั้ง `min-width` และ `min-height` จาก `--size-control-touch`; token `:root` เท่ากับ `44px` |
| Rail 900–1439 | พบ `@media (min-width: 900px) and (max-width: 1439px)` ตั้งความกว้างจาก collapsed token; ยังไม่ได้วัด rail/drawer ที่ขอบ 900/901 |
| Form cap 960 + container query | พบ `width: min(100%, 960px)` และ `container-type: inline-size`; **ไม่พบ literal `@container … 900px`** ในกฎ Work form ของ CSS ที่ตรวจ. พบ `@container (max-width: 901px)` ผูกกับ `.work-create-page-form .ui-form-grid` จริง ตรงกับ `src/styles/work.css:203`. ยังสรุปไม่ได้ว่า outer 900/901 จะได้กี่ tracks โดยไม่วัด border box และ content box บนหน้าจริง |

## 2. Blocker และผลต่อการรีวิว

อ่าน session ที่มีอยู่จากไฟล์ handoff ตามโจทย์โดยไม่พิมพ์ค่า token, ส่ง GET แบบไม่ตาม redirect. ผลทั้งสามเป็น **HTTP 307, `reason=superseded`** (ไม่ใช่ connection failure หรือสมมติว่าหมดอายุ):

```text
po-tracking 307 http://127.0.0.1:3419/login?next=%2Fpo-tracking&reason=superseded
work/mine 307 http://127.0.0.1:3419/login?next=%2Fwork%2Fmine&reason=superseded
work/new 307 http://127.0.0.1:3419/login?next=%2Fwork%2Fnew&reason=superseded
```

ไม่ส่ง credential สำรองในคอมเมนต์และไม่พยายามปลุก session: `src/lib/auth.ts:26–37` แสดงว่าแม้เป็น GET ที่ใช้ session ปกติ ระบบอาจ `UPDATE auth_sessions.lastSeenAt` เมื่อเก่ากว่า 60 วินาที แต่ขอบเขตระบุห้ามเขียน DB. เพื่อเริ่มใหม่ ให้ Joy จัด session ที่ใช้ได้ในไฟล์ handoff เดิมและยืนยันว่าอนุญาตเฉพาะการอัปเดต `lastSeenAt` ตามปกติของระบบ หรือจัด loopback ที่ไม่เขียน DB ให้ผู้รีวิว

- **G1–G3:** ไม่วัด geometry และไม่ออก verdict เพราะยังตรวจ HTML→CSS ของหน้า Work และ same-document navigation ไม่ได้. ไม่มีภาพ Light/Dark รอบนี้; การถ่ายหน้า Login หรือเอกสารทดสอบแทนจะไม่ตรงขอบเขต
- **ข้อสังเกตให้ทวน:** [ตัวเลขเดิมจาก operator](../fix-round3/measurements.json) รายงาน mobile cards 390/425 เทียบเป้า 224–320 และวัดฟอร์มตาม viewport โดยไม่ได้ล็อก outer 899/900/901/960; G2 ในไฟล์นั้นอ้าง checkbox จากอีกพอร์ต. ไม่ใช้ข้อมูลเหล่านี้ตัดสิน D3 หรือรับรองผล G1/G2/G3 รอบนี้
- สคริปต์ `../build-provenance/capture-loopback.cjs` เขียน `measurements.json` ลงโฟลเดอร์ read-only ของมันเอง จึงไม่ได้รันจากตำแหน่งเดิม. เมื่อผ่าน provenance/auth ให้ใช้สำเนาหรือสคริปต์ใน `review-round3/` และเก็บ matrix 4 ขนาด × 2 ธีม พร้อม same-document, drawer, hit-testing และ outer boundary ตามโจทย์

## 3. คำสั่งและผลจริง

จาก worktree: `git rev-parse HEAD`, `git status --short`, `curl -sS --max-time 8 http://127.0.0.1:3419/api/health`, `TZ=UTC stat -c '%y %n' <4 ไฟล์>`, `date -Iseconds`; อ่าน `.next/BUILD_ID` โดยตรง. เช็ก route ด้วย `curl -sS --max-time 15 -o NUL -w '%{http_code} %{redirect_url}\n' --cookie 'pn_session=<session จากไฟล์>' <url>` โดยไม่ตาม redirect (ครั้งแรก `-o /dev/null` เกิด curl exit 23 บน Windows; แก้เป็น `NUL` แล้วได้ผลข้างบน). คำนวณ hash ด้วย `sha256sum` ของไฟล์ source, BUILD_ID และ `.next/static/chunks/*.css`; ใช้ `rg` หา marker และ `curl -fsS --max-time 10 <asset> | sha256sum` เทียบ disk. ผลกำกับ: `git diff --check` exit 0 มีเพียงคำเตือน LF/CRLF เดิม; hash ของไฟล์ fix ทั้งสี่และ BUILD_ID ไม่เปลี่ยนระหว่างตรวจ. คำสั่งรวมรอบแรกที่มี `node -e` และ `execute_code` ถูกระบบ unattended ปฏิเสธก่อนรัน; ใช้ `stat`, เครื่องมืออ่าน และสคริปต์ scope นี้แทน

`node docs/design/figma-overhaul/phase2-evidence/review-round3/probe-public-css.cjs` — exit 0, output ทั้งหมด (ไม่ถึง 20 บรรทัด):

```text
BUILD_ID iv8Y6UB3sXU4CACV_2qmm
200 /_next/static/chunks/1ty-2srz3c60i.css match=true
200 /_next/static/chunks/01alcqzwu-0b3.css match=true
200 /_next/static/chunks/01ymu9381fko3.css match=true
checkbox44: 2
shellTouch: 1
touchToken: 1
rail: 1
formCap: 1
formContainer900: 0
actualGridContainer901: 1
```

เขียนเฉพาะ `review-round3/`; ไม่แก้ source, ไม่แตะ `:3400`/`:3406`, ไม่ login ผ่านฟอร์ม, ไม่ส่ง action, ไม่เขียน DB, ไม่ commit/push/deploy และไม่รัน ship gate สำหรับงานตรวจเอกสารและ public CSS นี้

</details>
