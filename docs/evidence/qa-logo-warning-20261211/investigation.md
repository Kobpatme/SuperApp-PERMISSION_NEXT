# Logo warning investigation — 2026-12-11

## Root cause and bounded change
- `src/components/app-shell.tsx:56` renders `/logo.png` at 204×68 (the native image is 2172×724, aspect ratio 3:1).
- `src/styles/app-shell.module.css:22` caps the image at `max-height:56px` and sets `height:auto`, without reducing the width from 204px. Thus the height alone changes (68→56), triggering the Next Image warning; the prior rendered box is potentially distorted (204:56 instead of 3:1).
- Changed only the expanded `/logo.png` dimensions to 168×56 at `app-shell.tsx:56`; CSS cap remains 56px and collapsed `/icon.png` remains 40×40. The declared dimensions now retain the image's native 3:1 ratio and fit the cap without a one-sided adjustment.
- Source inspection + regression test establish declared geometry, NOT actual authenticated DOM geometry.

## Executed checks
- `file public/logo.png`: PNG image data, 2172 x 724.
- `node --test docs/evidence/qa-logo-warning-20261211/logo-regression.test.mjs`: RED 0 pass / 1 fail (old 204×68), then GREEN 1 pass / 0 fail (168×56).
- `npm run verify`: exit 0. Lint emitted 2 pre-existing warnings in `src/lib/auth-session-rls.integration.test.ts`; typecheck passed; 249 unit files passed / 1 skipped, 7650 tests passed / 5 skipped; DB privilege inventory 5 passed; CSS quality 559 files / 0 violations; import closure 783 files OK; closure fixtures 6 passed.
- `curl -I http://127.0.0.1:3000/car-booking`: HTTP 307, Location `/login?next=%2Fcar-booking`.
- Browser navigation `http://127.0.0.1:3000/work`: redirected to `/login?next=%2Fwork`; screenshot `login-redirect-work.png` (login state, NOT desktop shell QA).
- `browser_vault(action=list)`: no saved logins. `browser_vault(action=save_login)` returned `prompt_unavailable` in headless task. Hermes Control `tab_list` returned `no_browser`. No credentials were entered or guessed.

## Unverified acceptance criteria — cannot claim 0/6
- AC2: hard reloads of authenticated `/car-booking` and `/work` at 1440×900 **0/6 executed on each**, not 0 warnings in 6 rounds. An authenticated browser is needed.
- AC3: actual `naturalWidth/naturalHeight` and `clientWidth/clientHeight` of the rendered sidebar image unavailable. File intrinsic 2172×724 and JSX declared 168×56 are both 3:1, but these are not measured browser client dimensions.
- AC4: `offsetHeight` before/after reload and bounds within sidebar header unavailable.
- AC5: while the task was running, another worker committed shared working-tree changes in `78a263f`, including this one-line fix and test together with unrelated drawer evidence. `git diff --name-only` relative to new HEAD now shows other workers' ongoing `qa-admin-notifications` and `qa-site-facility` edits (the component change has already landed in HEAD); `git diff 03e55e0 78a263f --name-only` includes unrelated drawer evidence. Do not revert other worker's commit to manufacture a clean diff.

## Required continuation
Provision a saved login for `http://127.0.0.1:3000` via `hermes vault add` or Desktop Settings → Passwords & Logins, then rerun authenticated browser QA: hard reload 6× on each route at 1440×900 while capturing console warnings; record each round, rendered image native/client dimensions, offsetHeight and bounding rectangles; save screenshot/log here. Alternatively provide an attached authenticated browser tab if the browser-control session supports it. Joy makes the final verdict.
