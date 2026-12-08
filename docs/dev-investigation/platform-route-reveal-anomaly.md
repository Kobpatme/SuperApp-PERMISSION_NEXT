# Platform route reveal anomaly

## Status

The client-side watchdog is implemented and covered by regression tests. The intermittent blank route reveal has not been fixed in this change; the remaining evidence points to a Next.js 16.4.6 streamed-route reveal anomaly. Treat this as an investigation finding, not a proven framework defect or a confirmed universal trigger.

## Reproduction and observed evidence

Use an authenticated session on a healthy local instance and compare `/work/mine` with `/po-tracking`; do not use the degraded `:3401` instance. The captured stuck state showed the work page shell and skeleton without page content, while a successful capture showed the task list. See `docs/design/figma-overhaul/phase2-evidence/joys-captures/BUG-work-mine-stuck-1440x900.png` and `work-mine-1440x900-light.png`.

Operator captures and reports recorded the following:

- Document HTML for `/work/mine` was 146,444 bytes across repeated requests and included an empty `S:1`/`P:2` template followed by `$RC` reveal instructions targeting that empty container.
- An RSC request for the same route/session returned a full payload (~41 KB) with route segments and page props. `/po-tracking` rendered inline and did not show the same `S:1` pattern.
- In a stuck browser run, React had booted and consumed `__next_f`; there were no client console, window, or unhandled-rejection errors, no failed static JS chunks (all observed 200), and the router made no `_rsc` request.
- The evidence is consistent with the document's streamed page segment being empty while a separate RSC request can resolve its content. It does not identify the precise Next.js trigger.

These observations were reported in this task's Joy comments; the screenshots above are the visual repro references. No credential or cookie is recorded here.

## Experiments

- Moving `/work/mine` and `/work/new` asynchronous work under explicit inner Suspense boundaries was conservative and retained streaming, but a rebuilt browser run still remained on the fallback. It is not considered a demonstrated root-cause fix.
- Adding `dynamic = "force-dynamic"` did not remove `S:1` in five authenticated responses per route; the change was reverted.
- `connection()` was not added: these routes already use request-time APIs, and it was not a justified candidate under the installed Next documentation.
- Earlier probes used `next start` despite this repository's standalone output; those results are not evidence of standalone runtime behavior. A standalone runtime probe should use `.next/standalone/server.js`.

## Watchdog behavior

`PlatformRenderWatchdog` is mounted at the root. On `/work*`, after 45 seconds it checks whether `<main>` still contains `.loading-workspace`/`aria-busy="true"` or has no text. If so, it presents an assertive Thai alert, a **ลองใหม่** button that reloads the current page, and a **ไปหน้าเข้าสู่ระบบ** link that preserves the current path and query in the `next` parameter. This is defense-in-depth; it does not repair the route reveal or claim that authentication is the cause.

## Follow-up research directions

1. Reproduce against the actual standalone server (`node .next/standalone/server.js`) with document and RSC responses captured together.
2. Reduce the route/layout/Suspense composition to a minimal Next.js reproduction and compare versions, especially streamed segment serialization and client reveal behavior.
3. Evaluate a Next.js upgrade, `cacheComponents`, and a layout/Suspense restructuring only with controlled A/B evidence and regression coverage; do not disable streaming or redesign lazy loading without a measured need.

## Verification notes

The current changes include the watchdog and its tests, inner Suspense boundaries (an unproven mitigation), and ESLint ignores for `.worktrees/**` and `scratch/**` as authorized in the task thread. Run the repository's `npm run verify` before handoff; historical green runs are not a substitute for the final run.
