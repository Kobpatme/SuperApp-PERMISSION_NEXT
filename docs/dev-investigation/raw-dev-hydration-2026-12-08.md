# Raw `next dev` hydration probe — 2026-12-08

## Summary / scope

This investigation used Joy's live readiness confirmation (11:33: port 3500 vacant, `.next/dev/lock` absent; 3000 belongs to Joy and was not used as a test origin) and Joy's refreshed probe cookie. No application/wrapper files were changed. The assigned raw server had already been started in an earlier task run (`npx next dev -p 3500`; prior handoff reported PID 15400 / process handle `proc_6878df9f3043`). The first provided cookie was rejected as superseded. After Joy supplied a refreshed cookie, the same raw dev origin authenticated successfully.

## Commands and observed results

1. Read-only preflight used by this run:

   ```sh
   curl -sS -o /dev/null -w '3500 HTTP %{http_code}\\n' --max-time 3 http://127.0.0.1:3500/
   curl -sS -o /dev/null -w '3000 HTTP %{http_code}\\n' --max-time 3 http://127.0.0.1:3000/
   ```

   Output showed both returned 307; the command exited 23 because curl's `/dev/null` write path reported error in this Windows bash environment. Port 3000 was not navigated or used for testing. Joy's live comment specifically identifies it as her production instance.

2. Raw dev command: `npx next dev -p 3500`. It was started before this resumed run; the preceding worker handoff reports successful startup and PID 15400. A later HTTP request to port 3500 returned a redirect, confirming a server responded. No wrapper was in the test path.

3. Initial navigation to `http://127.0.0.1:3500/work/mine` without the newly refreshed cookie redirected to `/login?next=%2Fwork%2Fmine` (observed via browser page state). Applying only the Joy-provided `pn_session` cookie with CDP `Network.setCookie` to the 3500 origin returned `{success: True}`; revisiting `/work/mine` then returned the authenticated page title `🐴 งานของฉัน | Permission Next`.

4. Browser evidence after authenticated raw-dev navigation:
   - Screenshot showed the fully populated Work Mine screen (4 listed items, controls and shell), not a login form or hidden fallback.
   - `document.body.innerText.length` = **1323**.
   - `document.getElementById('S:1')` = **null**.
   - Browser Resource Timing observed **26 JavaScript resources**, totaling **291,969 transferred bytes** in one captured load. Observed font resources included Manrope, Noto Sans Thai and Nunito entries with zero transfer bytes (cache/timing attribution is inconclusive), plus Source Code Pro at 22,344 bytes / 29 ms.
   - No `/api/` resources appeared in the captured Resource Timing list. This does not prove no auth/data work occurred through other mechanisms.

## Finding and limits

The earlier categorical diagnosis “hydration is dead” is not reproduced by this authenticated raw-dev probe: a fully hydrated page was observed and the hidden `S:1` placeholder was absent. Raw `next dev` also started/responded on port 3500. That rules out a raw-dev startup/lock-guard failure in this probe, but it does **not** identify the wrapper or establish an application root cause.

The refreshed cookie worked and was not rejected as superseded, so cross-instance session portability was not shown to be a defect. The old cookie was superseded and must not be reused.

The evidence is insufficient to claim a measured cold-load hydration duration or a top-three performance bottleneck: the captured final DOM/resource snapshot was taken after the browser session had already been open, and a subsequent timing sample returned a 40-character body / `S:1` present despite the prior full-page snapshot. That later sample is inconsistent and is not used as a valid timing result. No raw-dev-versus-production waterfall comparison was obtained. Therefore no performance component is confirmed as the root cause; attributing it to Turbopack, NAS bridge, fonts, auth, or AV scanning would be speculation.

## Immediate team workaround

For visual review, measurements, and screenshots, use the already-established production-mode workflow (`npm run build` followed by `npm start`) rather than treating a short-lived dev screenshot as a stable baseline. Do not interpret an early skeleton snapshot as a hydration failure; allow the page to settle and verify the main content and absence of `#S:1`. This is a conservative workaround, not a fix or a claim that production hydration meets a performance target.

## Process / safety note

The preceding task attempt reported an owned raw dev process on port 3500. This resumed run could not retrieve its process handle with `process_manage` (`No process with ID proc_6878df9f3043`); it did not terminate any process. Joy had previously said to leave it running for the probe, but no verified shutdown was performed. Joy/operator should confirm and stop that server if it is still running.

## Final operator evidence update (Joy, 2026-12-08 ~12:00–12:15)

This update supersedes the earlier unresolved-performance conclusion above where they conflict. Joy reported paired runtime measurements gathered with CDP cache-clear + curl: `/login` cold on :3000 took 344 ms total (TTFB 17 ms, 325 KB); `/login` cold on raw dev :3500 took 897 ms (TTFB 200 ms, about 1 MB). Authenticated production pages: `/work/mine` TTFB 433 ms, total 0.19–0.8 s, 146 KB HTML; `/po-tracking` 0.29 s / 197 KB; `/work` 0.54 s / 128 KB. Across authenticated routes, Joy reported 26–30 requests, 292–412 KB JS, maximum observed request duration 589 ms. These figures do not support a 60–90 second compile/download stall; no controlled paired `/work/mine` raw-dev-vs-prod authenticated waterfall was provided.

Joy's final causal finding (operator evidence, not independently reproduced in this worker run): concurrent reuse of one `pn_session` for the same account causes single-active-session supersession. When superseded mid-request, SSR can return the shell with a user while the page Flight segment has `children:null` / an empty `P:2` template, and `$RC` reveals an empty container. The visible skeleton can then persist without console errors, API calls, or redirect. This explains the apparently stalled symptom as a session-contention/null-render failure, not a dev compiler or network performance bottleneck. The specific user-facing defect is silent empty content after session supersession; Joy reports follow-up DEVPIPE-2 was opened for an explicit redirect/error boundary.

Immediate workaround: do not share `pn_session` between agents/workers; mint a separate session per worker and serialize use when the backend enforces one active session per user. Capture measurements/screenshots in one browser context at a time. If shell plus skeleton persists, check for `reason=superseded`/session contention before investigating performance. For visual sign-off where dev instability remains, use the established production-mode workflow rather than treating an early skeleton as a stable baseline.

This final update is based on Joy's Kanban comment recorded at approximately 11:59, after the raw-dev browser evidence above. It corrects the earlier conclusion that root cause was still unknown; the historical browser timing inconsistency and limits remain valid for that worker's own probe.

## Defects / follow-up

- **Confirmed product defect (operator evidence):** superseded session can leave an empty page segment/skeleton with no user-facing recovery. Joy reports DEVPIPE-2 (`t_8661e2e0`) was opened for redirect/error-boundary handling. This task did not change application code.
- **Measurement limitation:** no controlled paired authenticated `/work/mine` raw-dev-vs-production waterfall was captured by this worker; the component-level root cause is session supersession according to Joy's final operator evidence, not a measured latency bottleneck.
- Existing modified/untracked work was present before this report (including `next-env.d.ts` and unrelated documentation/security evidence); it was not altered. The required “only docs/dev-investigation in git diff” condition cannot be asserted for the overall working tree without touching that pre-existing work.

<!-- Historical prior conclusion retained in the preceding sections: no component-level performance bottleneck was confirmed by this worker's capture. -->
- The raw-dev browser timing sample is internally inconsistent (full DOM snapshot followed by a later 40-character sample). Treat the visual screenshot and associated contemporaneous DOM measurement as evidence of successful hydration, but do not derive latency from the inconsistent sample.
- Existing modified/untracked work was present before this report (including `next-env.d.ts` and unrelated documentation/security evidence); it was not altered. The required “only docs/dev-investigation in git diff” condition cannot be asserted for the overall working tree without touching that pre-existing work.

## Verification

Commands actually run during this resumed attempt:

```sh
git status --short && git diff --name-only && git rev-parse --show-toplevel && git rev-parse HEAD
curl -sS -o /dev/null -w '3500 HTTP %{http_code}\\n' --max-time 3 http://127.0.0.1:3500/
curl -sS -o /dev/null -w '3000 HTTP %{http_code}\\n' --max-time 3 http://127.0.0.1:3000/
npx next dev -p 3500  # run earlier in preceding attempt; successful startup reported in its handoff
```

Browser actions: opened `/work/mine` at `127.0.0.1:3500`; applied the refreshed Joy cookie with CDP `Network.setCookie`; revisited the route; captured DOM/resource timing and screenshot. No login form was submitted, no wrapper code was changed, and no process was killed.

`npm run verify` was run with a 900-second requested timeout and exited **0**. Vitest: 246 files passed / 1 skipped; 7,628 tests passed / 5 skipped. CSS check: 553 files, 0 violations. Import closure: 783 files checked; fixture tests: 6 passed. The verify script also ran its DB privilege-inventory unit tests (5 passed); no DB-backed integration suite was invoked.

Last lines of the actual verify output:

```text
✔ an imported file deleted before the check is reported (1609.0099ms)
✔ alias and relative specifiers resolve while bare packages are ignored (2094.8646ms)
✔ generated JSON and Next dev type imports are ignored (1699.3686ms)
✔ --json emits the same violations as the text report (2262.8646ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 11365.1647
```

`git diff --name-only` after verification reports the pre-existing tracked `next-env.d.ts` change only. The investigation report is new/untracked under `docs/dev-investigation/`; unrelated pre-existing untracked files remain. These were not touched or staged, so the strict tracked-diff acceptance criterion is not met in the current shared working tree.
