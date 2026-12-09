# FG-2b-R2 follow-up · Build provenance ของ FG‑2a‑FIX

**สรุปสั้น:** พิสูจน์ได้ว่า build ที่ FG‑2b‑R2 วัดบน `:3406` **ไม่มี FG‑2a‑FIX อยู่เลย** — เป็น production build ของ main checkout ที่ build เสร็จ 14:38 ขณะที่ไฟล์ fix ทั้ง 4 ถูกเขียน 14:49–15:16 และไฟล์เหล่านั้นไม่มีอยู่ใน tree ของ main checkout. ดังนั้นผล FAIL ของ G1–G3 รอบนั้นเป็นผลของ build เก่า ไม่ใช่ผลของ fix.
loopback ที่ยืนยัน provenance พร้อมให้ทวนแล้วที่ **`http://127.0.0.1:3414`** (BUILD_ID `9tkuIbUH-TJVTVQM07diS`). บน build ที่มี fix: G1 เดสก์ท็อปผ่าน, G2 ผ่าน, form cap 960 ผ่าน — แต่ **G3 (จำนวน tracks) และความสูงการ์ดมือถือยังไม่ผ่าน** โดยมี root cause อยู่ใน source (ข้อ 6). **ยังไม่ sign-off / ไม่ release / ไม่มี Thai sign-off ใด ๆ จากเอกสารนี้.**

## 1. ทำไม `:3406` จึงไม่ใช่ candidate ของ FG‑2a‑FIX

| หลักฐาน | ค่าที่ตรวจได้ |
|---|---|
| process เจ้าของพอร์ต | PID 8808 `next start` (parent PID 21384 `node scripts/run-with-nas.cjs start`) ใช้ `D:\WebApp\SuperApp PERMISSION_NEXT\node_modules\next` — cwd คือ **main checkout** ไม่ใช่ worktree |
| `/api/health` ของ `:3406` | `shortCommit=96483d783590`, `branch=codex/system-improvements-round-1`, `builtAt=2026-12-08T07:29:38.056Z` |
| `.next` ที่ใช้เสิร์ฟ | main checkout `.next/BUILD_ID = mwujxOoI7ONEurrWVEztp`, ไฟล์ build mtime **14:37–14:38** |
| ไฟล์ fix ทั้ง 4 เขียนเมื่อ | 14:49:59 (form.tsx), 14:50:19 (work.css), 15:04:51 (work-list.module.css), 15:16:07 (shell.css) → **หลัง build 11–38 นาที** |
| main checkout มีไฟล์ fix ไหม | `git status` ของ main checkout **ไม่มี** 4 ไฟล์นี้ในรายการ modified (มีเฉพาะ layout.tsx, work/new/page.tsx, audit-chain ฯลฯ) → build 14:38 สร้างจาก source ที่ไม่มี fix |
| CSS ที่ Chrome โหลดจาก `:3406` | `/_next/static/chunks/0-ikb8hlo1yxg.css` sha256 `c45cd13b…fdc0c`, `42rcy4zs3ykjl.css` sha256 `6ffe27bf…dc5aa` — hash ตรงกับ chunk ใน main checkout `.next` เป๊ะ และ **ไม่มี** marker ของ fix (ตารางข้อ 3) |

สรุป: `:3406` = main checkout build 14:38 ที่ไม่มี fix; ตัวเลข 108.95 / 13×13 / 3 tracks / 447–485 ของ FG‑2b‑R2 ถูกต้อง **สำหรับ build นั้น** แต่ไม่ใช่คำตัดสินของ FG‑2a‑FIX.

## 2. Source fingerprint

Worktree `wt/t_28b631ac` HEAD `96483d7835903f26f5f859cf063ee5433ee9a63c` (ยังไม่ commit fix)

| ไฟล์ | git blob | sha256 | bytes | mtime |
|---|---|---|---|---|
| `src/components/work-create-form.tsx` | `db7a7f95eab32f63394d08b20740a4b2d3b26ee3` | `fd7e54a5…b6791b` | 7277 | 14:49:59 |
| `src/features/work/screens/work-list.module.css` | `61d10fee6949df20519c6db7b6c55b5dc2f88a57` | (คำนวณตอนนั้นไม่ได้) | 12179 | 15:04:51 |
| `src/styles/shell.css` | `ec7cfca5b56a0f53477449230aecdeee24cf79bf` | `0ab5db21…0a6413` | 11935 | 15:16:07 |
| `src/styles/work.css` | `f86108296575e6ebd1fc0a876cddefff935bd56a` | `3e2cadba…a24246` | 27779 | 14:50:19 |

หมายเหตุสำคัญ: **worktree ถูกแก้ต่อระหว่างงานนี้** — `work-list.module.css` เปลี่ยนที่ **16:20:42** เป็น blob `5d56fccc1a20e7ab243ac7149daf0bfd938552e9` (12410 B, sha256 `0217c835…35b757c`) โดยเปลี่ยน selector เป็น `[data-work-mine-prototype][data-work-appearance="workspace"]` เพื่อ outrank กฎตารางกลาง. และ build ใน worktree ถูกสร้างใหม่ที่ 16:21:51 (`9tkuIbUH-TJVTVQM07diS`). ตัวเลขในข้อ 5 วัดจาก build ที่ตรงกับ source ปัจจุบัน (ข้อ 2 นี้ใช้ยืนยันคู่ build↔source).

## 3. CSS ที่ Chrome โหลดจริง (fingerprint + marker)

marker ที่ใช้: ① checkbox 44px ของ My Tasks ② sidebar control ≥44px + rail 900–1439 ③ form cap 960 + `container-type` ④ `@container` 900/480

| origin / build | asset ที่โหลด | sha256 | marker |
|---|---|---|---|
| `:3406` `mwujxOoI…` (main, ไม่มี fix) | `0-ikb8hlo1yxg.css`, `42rcy4zs3ykjl.css` | `c45cd13b…`, `6ffe27bf…` | **0/4** — ไม่พบกฎ fix; `width:44px;height:44px` ที่พบเป็นกฎอื่นอยู่ก่อนแล้ว (checkbox จริงวัดได้ 13×13) |
| `:3412` `kST0cxXI-gV9n2KM_EH8l` (fix rev. 14:49–15:16) | `01ymu9381fko3.css`, `2p3--0-83kmn1.css`, `37wyqwncryvly.css`, `12vd9tsi80xz-.css`, `3vly9kyiwfku-.css` | `3cd76658…`, `03fff6e4…`, `5ab9541b…`, `17d983c6…`, `76d9eda9…` | **4/4** |
| `:3414` `9tkuIbUH-TJVTVQM07diS` (source ปัจจุบัน) | `01ymu9381fko3.css`, `2p3--0-83kmn1.css`, `0y7w6omrd1hr0.css`, `12vd9tsi80xz-.css` | `3cd76658…`, `03fff6e4…`, `f202dba9…`, `17d983c6…` | **4/4** |

CSSOM ของ `:3412`/`:3414` (อ่านจาก `document.styleSheets`, 5 sheets, 1,740 rules, อ่านได้หมด) ยืนยันกฎที่โหลดจริง:

```
[data-work-mine-prototype] .lhJ7hG_table td:first-child input[type="checkbox"], … th input[…] { box-sizing:border-box; width:44px; height:44px; margin:0; padding:12px }
[data-shell-sidebar] :is(a,button) { box-sizing:border-box; min-width:var(--size-control-touch); min-height:var(--size-control-touch) }
@media (min-width:900px) and (max-width:1439px) { [data-app-shell]:not(.collapsed){ --app-sidebar-width:var(--size-shell-sidebar-collapsed) } … }
.work-create-page-form { width:min(100%,960px); margin-inline:auto; container-type:inline-size }
@container (max-width:900px) { .work-create-page-form .work-create-col-2, … .work-create-details-grid { grid-template-columns:minmax(0,1fr) } }
@container (max-width:480px) { … }
```

ข้อควรระวังในการตรวจซ้ำ: `cssRules[].cssText` serialize ใหม่ (เติมช่องว่าง, ใส่ quote ใน `[type="checkbox"]`, `0` → `0px`) — ต้อง normalize whitespace ก่อนเทียบ substring ไม่งั้นจะรายงาน "ไม่พบ marker" ทั้งที่กฎอยู่ (ผมเจอกับดักนี้ในรอบแรกของการตรวจ).

## 4. Loopback ที่พร้อมให้ UX ทวน

| รายการ | ค่า |
|---|---|
| origin | `http://127.0.0.1:3414` (เปลี่ยนจาก `:3412` ซึ่ง `.next` ถูก build ทับระหว่างงาน — ดูข้อ 7) |
| build | `BUILD_ID=9tkuIbUH-TJVTVQM07diS`, `builtAt=2026-12-08T08:20:59.492Z` (health), branch `wt/t_28b631ac`, commit `96483d783590` |
| ฐานข้อมูล | staging `permission_superapp_staging_20261104_1157` (`databaseReachable=true`, `productionReady=true`) |
| auth | session ของ `admin101@uih.co.th` อยู่ในไฟล์ `D:/WebApp/SuperApp PERMISSION_NEXT/.data/fg2a-loopback/fg-token.env` (`.data/` ถูก gitignore, ไม่มี token ในบอร์ด/แชท) รูปแบบ `FG_TOKEN=…` ใส่เป็น cookie `pn_session` (httpOnly, host `127.0.0.1` — ใช้ได้ทุกพอร์ตของ host นี้) อายุถึง **2026-12-09 00:20 +07** |
| capture | `docs/design/figma-overhaul/phase2-evidence/build-provenance/capture-loopback.cjs` (`FG_ORIGIN=… FG_TOKEN=$(...) node capture-loopback.cjs`) |
| เส้นทาง | `/po-tracking` → คลิกเมนู Work → `/work/mine` / `/work/new`; ตรวจ same-document ด้วย `window.__fgReviewSameDocument` (มีในสคริปต์) |

Capture readiness ที่ทดสอบแล้ว: client navigation `/po-tracking → /work/mine` และ `→ /work/new` ทำงานบน document เดิม (`same-doc: true`), ตาราง 4 แถว, ฟอร์ม render, viewport sweep 320–1440 ทำงาน. ภาพ: `loopback-3412-work-new-1440.png`, `loopback-3412-work-new-375.png` (จาก build `kST0…`; build `9tku…` ให้ตัวเลขเดียวกัน).

## 5. ตัวเลขบน build ที่มี fix (ไม่ใช่ sign-off)

หน่วย CSS px, zoom 100%, วัดจาก `/po-tracking` → client nav

| เกณฑ์ | build มี fix | เป้า | ผล |
|---|---|---|---|
| G1 แถวเดสก์ท็อป 1440×1324 | **93.47 / 93.47 / 93.47 / 92.47** (thead 67.8, table 1280×440.67, wrapper 1102×457.67) | 64–96 | **ผ่าน** (เดิม 108.95 บน `:3406`) |
| G1 การ์ด ≤650 | 375 → **389.91**, 320 → **424.69** | 224–320 | **ไม่ผ่าน** (เดิม 447.47 / 485.84 — ดีขึ้น ~58 แต่ยังเกิน) |
| G2 checkbox | input **44×44** ทุก breakpoint (1440/375/320), cell 51.19/286/231×44, select-all 44×44 | ≥44×44 | **ผ่าน** (เดิม 13×13) |
| G2 rail 900–1439 | 1024 → sidebar **80px**, control min 44×44 (40 ตัว); 901 → 80px, min 44; 900 → ไม่มี sidebar, ปุ่มเปิด drawer **44×44** | rail 80 + ≥44 | **ผ่าน** (เดิม 248px / 40px) |
| G3 form cap | outer **960** ที่ viewport ≥1235, 793 @976, 320 @375, 265 @320; `container-type:inline-size` | cap 960 | **ผ่าน** (เดิม 1104) |
| G3 tracks | `.ui-form-grid` (2 ตัว) = **3 / 3** tracks ที่ container 960 (viewport 1440 และ 1235); **2** ที่ outer 793 (kST0) / 808 (9tku) ซึ่งควรเป็น 1; **2** ที่ outer 600 (viewport 640) ซึ่งควรเป็น 1; **1** ที่ 375/320 | 2 ที่คู่, 1 ที่ container <900 | **ไม่ผ่าน** |

## 6. Defect ที่เหลือ + root cause (อยู่ใน source ไม่ใช่ build)

1. **G3 — กฎของ fix ไม่มีปลายทางใน DOM.** กฎ `@container` ของ fix ชี้ `.work-create-page-form .work-create-col-2` และ `.work-create-page-form .work-create-details-grid` แต่บนหน้า `/work/new` จริง **ไม่มี element ที่มีสองคลาสนี้เลย** (วัดได้ `col2=[]`, `details=[]`); grid ที่ใช้จริงคือ `.ui-form-grid` 2 ตัว ซึ่งถูกคุมด้วย
   - `01ymu9381fko3.css` index 605 `.ui-form-grid{grid-template-columns:repeat(3,…)}`, 615 `@media(max-width:1024px){repeat(2)}`, 616 `@media(max-width:600px){1fr}`
   - `2p3--0-83kmn1.css` index **1375** `.work-create-form .ui-form-grid, .work-create-form .work-create-details-grid { repeat(3) }` และ 1382/1383 media 1024/600
   กฎ 1375 มาหลังและ specificity เท่ากัน/สูงกว่า → ชนะ; และเพราะเป็น viewport media ไม่ใช่ container query คอลัมน์จึงไม่ย่อตามกรอบฟอร์ม (กรอบ 960 บน viewport 1440 ยังได้ 3 tracks). ต้องแก้ selector ให้ตรง element จริง (`.ui-form-grid`) และย้าย/เพิ่ม specificity ให้กฎ 2-col/1-col ของ fix ชนะ 1375/1382 หรือลบกฎคู่ขนานเดิม
2. **G1 การ์ดมือถือ** 390/425 ยังเกิน 224–320 แม้ตัด `.meta/.note` และลด gap แล้ว — ต้องลด padding/track ซ้ำอีก (การ์ดยังกิน ~390px ที่ 375)
3. หมายเหตุ: ระหว่างงานมีผู้แก้ `work-list.module.css` ต่อที่ 16:20:42 (blob `5d56fccc…`, scoped `[data-work-appearance="workspace"]`) และ build ใหม่ 16:21:51 — ตัวเลขข้างบนวัดซ้ำบน build ใหม่แล้ว **ได้ผลเท่ากัน** จึงไม่ใช่ผลจาก build เก่า

## 7. สิ่งที่ทำ / ไม่ได้ทำ

- ไม่แก้ app code, ไม่แก้ grants/RLS, ไม่ commit, ไม่ push, ไม่ deploy; `git diff --check` exit 0 (คำเตือน LF/CRLF เดิมของ repo)
- ไฟล์ที่เขียนเพิ่มมีเฉพาะ `docs/design/figma-overhaul/phase2-evidence/build-provenance/`
- เขียน DB 1 แถว: `auth_sessions` ของ `admin101@uih.co.th` tag `fg2a-provenance-loopback` (สำหรับ session ของ reviewer; ลบได้ด้วย `delete from auth_sessions where user_agent='fg2a-provenance-loopback'`) — ไม่แตะข้อมูลธุรกิจ
- ไม่ได้รัน `npm run verify` (สืบทอดผล upstream `t_4c1b416e` exit 0 ตามรายงาน FG‑2b‑R2)
- **`next start` บน build ที่มี `output: standalone` มี warning** — ยังทำงาน (`/api/health` ready, `/login` 200) แต่ควรใช้ `node .next/standalone/server.js` ในรอบถัดไปถ้าต้องการความตรงกับ production
- ระหว่างงาน `.next` ใน worktree ถูก build ทับ (16:21:51) ทำให้ `:3412` เสิร์ฟไฟล์ชุดใหม่พร้อม metadata เก่า → ปิด `:3412` และเปิด `:3414` ใหม่ให้ build/metadata ตรงกัน; artifact ของ build `kST0…` ถูก snapshot ไว้ในโฟลเดอร์นี้แล้ว

## 8. คำสั่งที่รันจริง (exit 0 ทั้งหมด เว้นที่ระบุ)

```
netstat -ano | grep LISTENING            # พบ 3406/3400/3000/5432/8766
wmic process where "ProcessId=8808" get CommandLine   # next start (main checkout)
curl -sS http://127.0.0.1:3406/api/health             # 200, builtAt 07:29:38Z
curl -sS http://127.0.0.1:3412/api/health             # 200, branch wt/t_28b631ac, builtAt 08:34:17Z
curl -sS http://127.0.0.1:3414/api/health             # 200, builtAt 09:20:59Z, prodReady true
curl -H "Cookie: pn_session=$FG_TOKEN" …/work/mine    # 200 (146,444 B) ทั้ง 3412 และ 3414
sha256sum .next/static/chunks/*.css | diff กับ net-*.css   # ตรงกันทุกไฟล์ (3412)
git hash-object --no-filters <4 ไฟล์>; git diff --check    # exit 0
bash mint-session.sh                                   # rows_tagged=1 expires 2026-12-09 00:20:22+07
node capture (browser_exec/CDP)                        # exit 0, same-doc true, 8 viewport sweep
```
