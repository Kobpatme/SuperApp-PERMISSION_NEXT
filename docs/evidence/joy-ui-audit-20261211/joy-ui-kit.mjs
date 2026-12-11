// Joy UI audit kit: measure controls/gaps/overflow/console per route at 2 viewports.
// Usage: TOKEN_FILE=.data/joy-token-audit.txt node .data/joy-ui-kit.mjs /work /car-booking ...
import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const base = "http://127.0.0.1:3000";
const token = readFileSync(process.env.TOKEN_FILE || ".data/joy-token-audit.txt", "utf8").trim();
const outDir = process.env.OUT_DIR || "docs/evidence/joy-ui-audit-20261211";
mkdirSync(outDir, { recursive: true });
const routes = process.argv.slice(2);
if (!routes.length) { console.error("no routes"); process.exit(2); }

const probe = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
  const label = (el) => (el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || el.tagName).replace(/\s+/g, " ").trim().slice(0, 26);
  const sel = "button, select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), a.primary, a.secondary, a.ghost, textarea, summary";
  const controls = [...document.querySelectorAll(sel)].filter(vis);
  let minH = Infinity; const short = [];
  for (const el of controls) {
    const h = el.getBoundingClientRect().height;
    if (h < minH) minH = h;
    if (h < 40) short.push({ label: label(el), h: Math.round(h), cls: el.className.toString().slice(0, 34) });
  }
  // gaps between visible siblings inside the same parent, same row
  const groups = new Map();
  for (const el of controls) { const p = el.parentElement; if (!p) continue; if (!groups.has(p)) groups.set(p, []); groups.get(p).push(el); }
  const issues = []; let minGap = Infinity;
  for (const [p, els] of groups) {
    if (els.length < 2) continue;
    const sorted = els.slice().sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1].getBoundingClientRect(), b = sorted[i].getBoundingClientRect();
      const sameRow = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) * 0.5;
      if (!sameRow) continue;
      const g = Math.round((b.left - a.right) * 10) / 10;
      if (g < minGap) minGap = g;
      if (g < 8) issues.push({ container: (p.className.toString() || p.tagName).slice(0, 34), a: label(sorted[i - 1]), b: label(sorted[i]), gapPx: g });
    }
  }
  // overflow offenders
  const offenders = [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 5).map((e) => ({ tag: e.tagName, cls: e.className.toString().slice(0, 30) }));
  return {
    url: location.pathname + location.search,
    title: document.title,
    controls: controls.length,
    minControlHeight: Number.isFinite(minH) ? Math.round(minH) : null,
    shortControls: short.slice(0, 6),
    minSiblingGap: Number.isFinite(minGap) ? minGap : null,
    gapIssues: issues.slice(0, 8),
    overflowX: Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth),
    overflowOffenders: offenders,
  };
};

const browser = await chromium.launch({ headless: true });
const out = { generatedAt: new Date().toISOString(), base, results: [] };
for (const vp of [{ n: "1440x900", w: 1440, h: 900 }, { n: "390x844", w: 390, h: 844 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  await ctx.addCookies([{ name: "pn_session", value: token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 150)));
  page.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 150)));
  for (const route of routes) {
    errors.length = 0;
    try {
      await page.goto(base + route, { waitUntil: "domcontentloaded", timeout: 90000 });
      await page.waitForTimeout(3500);
      const m = await page.evaluate(probe);
      const shot = `${route.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "root"}-${vp.n}.png`;
      await page.screenshot({ path: `${outDir}/${shot}` });
      out.results.push({ viewport: vp.n, route, ...m, consoleErrors: errors.slice(0, 5), shot });
    } catch (e) {
      out.results.push({ viewport: vp.n, route, error: String(e).slice(0, 160) });
    }
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${outDir}/joy-ui-audit.json`, JSON.stringify(out, null, 2));

// compact console summary
for (const r of out.results) {
  if (r.error) { console.log(`${r.viewport} ${r.route} ERROR ${r.error}`); continue; }
  const gaps = r.gapIssues.length ? r.gapIssues.map((g) => `${g.gapPx}px(${g.a}→${g.b})`).join(", ") : "-";
  const shorts = r.shortControls.length ? r.shortControls.map((s) => `${s.h}px(${s.label})`).join(", ") : "-";
  console.log(`${r.viewport} ${r.route} | title=${r.title} | ctl=${r.controls} minH=${r.minControlHeight} minGap=${r.minSiblingGap} over=${r.overflowX} err=${r.consoleErrors.length}`);
  if (r.gapIssues.length) console.log(`   gaps<8: ${gaps}`);
  if (r.shortControls.length) console.log(`   h<40: ${shorts}`);
  if (r.consoleErrors.length) console.log(`   errors: ${r.consoleErrors.join(" | ")}`);
}
console.log("WROTE " + outDir + "/joy-ui-audit.json");
