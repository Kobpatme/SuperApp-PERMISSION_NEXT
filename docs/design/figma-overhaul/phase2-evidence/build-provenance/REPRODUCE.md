# REPRODUCE — serve / auth / measure the FG‑2a‑FIX candidate

ทำตามลำดับนี้จาก worktree `D:/WebApp/SuperApp PERMISSION_NEXT/.worktrees/t_28b631ac` (หรือ worktree ที่มี fix)
**ห้าม** copy `.env.local` เข้า worktree และห้าม login ซ้ำด้วยฟอร์ม (session เป็น single-active; การ login ใหม่จะ supersede ของเดิม)

## 0) ตรวจก่อนว่า build ตรงกับ source

```bash
cat .next/BUILD_ID
ls -la --time-style=full-iso .next/BUILD_ID .next/trace-build
ls -la --time-style=full-iso src/components/work-create-form.tsx src/features/work/screens/work-list.module.css src/styles/shell.css src/styles/work.css
```
`trace-build`/`BUILD_ID` ต้องใหม่กว่า mtime ของไฟล์ CSS/TSX ทั้งสี่. **worktree นี้ถูกใช้ร่วมกัน** — ถ้ามี process อื่น `npm run build` อยู่ ให้รอจบก่อน ไม่งั้น `.next` จะถูกสลับกลางทาง (เคยเกิด: build 16:21:51 ทับชุดที่วัดไว้ 15:34)

## 1) เสิร์ฟ build แบบ loopback (ไม่ deploy)

ใช้ launcher ที่โหลด env จาก main checkout แบบอ่านอย่างเดียว (`@next/env`) ไม่แตะไฟล์ใน repo:

```
C:/Users/kobpat_m/AppData/Local/hermes/profiles/hermes-joy/cache/scratch/fg2a-serve.cjs
```
```bash
# terminal(background=true, persist_on_release=true)
cd "D:/WebApp/SuperApp PERMISSION_NEXT/.worktrees/t_28b631ac"
FG_PORT=3414 node "C:/Users/kobpat_m/AppData/Local/hermes/profiles/hermes-joy/cache/scratch/fg2a-serve.cjs"
```
ตรวจ:
```bash
curl -sS http://127.0.0.1:3414/api/health        # status=ready, build.branch=wt/..., build.builtAt = เวลา build
curl -sS -o /dev/null -w 'login=%{http_code}\n' http://127.0.0.1:3414/login
```
หมายเหตุ: build ตั้ง `output: standalone` → `next start` เตือน แต่ทำงานได้; ถ้าต้องตรง production ให้ `node .next/standalone/server.js` (ต้อง copy static เข้า standalone ด้วย)

เลือกพอร์ตว่างจริงจาก `netstat -ano | grep LISTENING` (3000/3400/3406 ถูกใช้โดย main checkout; worktree มี 3402–3405 จากงานอื่น)

## 2) Provision auth โดยไม่พิมพ์รหัสผ่าน

session ถูก mint ตรงใน DB staging แล้วเขียนลงไฟล์ที่ gitignore (`.data/`) — ไม่มี token ในบอร์ด/แชท:

```bash
bash "C:/Users/kobpat_m/AppData/Local/hermes/profiles/hermes-joy/cache/scratch/fg2a/mint-session.sh"
# => token_length=43 … file=D:/WebApp/SuperApp PERMISSION_NEXT/.data/fg2a-loopback/fg-token.env
```
สคริปต์ทำ: สร้าง token 32 random bytes (base64url) → sha256 → `insert into auth_sessions(user_id,token_hash,expires_at,…) values('29203304-…','<hash>', now()+8h)`
→ เขียน `FG_TOKEN=…`, `FG_ORIGIN=…`, `FG_BUILD_ID=…` ลงไฟล์ (umask 077)
ก่อน insert จะ `delete from auth_sessions where user_agent='fg2a-provenance-loopback'` (ลบเฉพาะแถวที่สคริปต์นี้สร้าง)
ถ้าต้อง revoke: `delete from auth_sessions where user_agent='fg2a-provenance-loopback'`
cookie เป็น host-scoped (`127.0.0.1`, ไม่ผูก port) → token เดียวใช้ได้ทุกพอร์ตของ loopback

## 3) ตรวจว่า asset ที่ Chrome เห็นคือ build นี้

```bash
# ดึงรายชื่อ CSS จาก HTML ของ route แล้ว hash เทียบกับไฟล์บนดิสก์
curl -sS -H "Cookie: pn_session=$FG_TOKEN" "$FG_ORIGIN/work/mine" | grep -oE '/_next/static/chunks/[^"]+\.css' | sort -u
for a in <chunk> …; do curl -sS -o net-$a.css "$FG_ORIGIN/_next/static/chunks/$a"; sha256sum net-$a.css .next/static/chunks/$a; done
```
hash ต้องเท่ากันทุกไฟล์ และ sha256 ของ asset ต้องตรงกับที่บันทึกใน `provenance.json`

## 4) Capture (read-only, ไม่มี submit)

```bash
cd docs/design/figma-overhaul/phase2-evidence/build-provenance
set -a; . "D:/WebApp/SuperApp PERMISSION_NEXT/.data/fg2a-loopback/fg-token.env"; set +a
FG_ORIGIN=$FG_ORIGIN FG_TOKEN=$FG_TOKEN node capture-loopback.cjs
```
สคริปต์: `/api/health` → client navigation `/po-tracking` → `/work/mine` (และ `/work/new`) ตรวจ same-document,
อ่าน `document.styleSheets` หา marker, sweep viewport 320–1440, เขียน `measurements.json`

## 5) กับดักที่เจอจริง

- **CSSOM re-serialization**: `cssRules[].cssText` เติมช่องว่าง, ใส่ quote `input[type="checkbox"]`, แปลง `0`→`0px` → ต้อง `replace(/\s+/g,'')` ก่อนเทียบ substring ไม่งั้นจะสรุปผิดว่า "ไม่มี marker"
- **cookie jar ว่างเมื่อสลับ origin/พอร์ต**: ตั้ง `pn_session` ใหม่ทุกครั้งก่อน navigate (สคริปต์ทำใน `context.addCookies`)
- **ห้าม login ผ่านฟอร์ม**: supersede session เดิม; ใช้ token จากไฟล์เท่านั้น
- **tab hidden**: ถ้า `document.visibilityState !== 'visible'` geometry จะเป็น 0 ทั้งหมด — `Page.bringToFront` ก่อนวัด
- **`.next` ถูกทับ**: หลัง build ใหม่ พอร์ตที่รันอยู่จะเสิร์ฟไฟล์ชุดใหม่พร้อม metadata เก่า → ปิดแล้วเปิดใหม่ + ตรวจ `BUILD_ID`
- **path**: native tools ต้องได้ `D:/WebApp/...` (ไม่ใช่ `/d/...`); อย่าให้ curl เขียนลง `$TMPDIR` เพราะในเชลล์นี้เป็น `/tmp` ที่ไม่มีจริง (curl exit 23)
