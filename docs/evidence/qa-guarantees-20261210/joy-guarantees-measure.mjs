// Joy independent verification for /guarantees (task t_fae12db3 re-check).
// Read-only: navigates with a minted QA session, measures real rects, saves screenshots.
// Usage: node .data/joy-guarantees-measure.mjs
import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const base = process.env.BASE || "http://127.0.0.1:3000";
const token = readFileSync(process.env.TOKEN_FILE || ".data/qa-token-guarantees.txt", "utf8").trim();
const outDir = "docs/evidence/qa-guarantees-20261210";
mkdirSync(outDir, { recursive: true });

const measure = () => {
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
  };
  const label = (el) =>
    (el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || el.tagName)
      .replace(/\s+/g, " ").trim().slice(0, 28);
  const controls = [
    ...document.querySelectorAll(
      "button, select, input:not([type=hidden]), a.primary, a.secondary, a.ghost, .legacy-pagination button, .legacy-module-nav button, summary.saved-views-summary, details.saved-views > summary"
    ),
  ].filter(vis);

  const box = (el) => el.getBoundingClientRect();

  // control heights
  let minHeight = Infinity;
  const small = [];
  for (const el of controls) {
    const r = box(el);
    if (r.height < minHeight) minHeight = r.height;
    if (r.height < 36) small.push({ label: label(el), h: Math.round(r.height), cls: el.className?.toString?.().slice(0, 40) || "" });
  }

  // gaps between siblings in the same container (row-wise first, then column-wise)
  const groups = new Map();
  for (const el of controls) {
    const p = el.parentElement;
    if (!p) continue;
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p).push(el);
  }
  const gapIssues = [];
  let minGap = Infinity;
  for (const [p, els] of groups) {
    if (els.length < 2) continue;
    const sorted = els.slice().sort((a, b) => box(a).left - box(b).left);
    for (let i = 1; i < sorted.length; i++) {
      const a = box(sorted[i - 1]);
      const b = box(sorted[i]);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const row = overlapY > Math.min(a.height, b.height) * 0.5;
      let g;
      if (row) g = b.left - a.right;
      else {
        const sortedY = els.slice().sort((x, y) => box(x).top - box(y).top);
        continue;
      }
      if (g < minGap) minGap = g;
      if (g < 8) {
        gapIssues.push({
          container: (p.className?.toString?.() || p.tagName).slice(0, 40),
          a: label(sorted[i - 1]),
          b: label(sorted[i]),
          gapPx: Math.round(g * 10) / 10,
        });
      }
    }
  }
  return {
    url: location.pathname + location.search,
    docTitle: document.title,
    overflowX: Math.round((document.documentElement.scrollWidth - document.documentElement.clientWidth) * 10) / 10,
    controlCount: controls.length,
    minControlHeightPx: Number.isFinite(minHeight) ? Math.round(minHeight) : null,
    shortControls: small.slice(0, 8),
    minSiblingGapPx: Number.isFinite(minGap) ? Math.round(minGap * 10) / 10 : null,
    gapIssues: gapIssues.slice(0, 10),
  };
};

const browser = await chromium.launch({ headless: true });
const report = { base, generatedAt: new Date().toISOString(), viewports: [] };

for (const vp of [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  await ctx.addCookies([
    { name: "pn_session", value: token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" },
  ]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
  page.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 200)));

  const entry = { viewport: vp.name, pages: [], dialogs: [], consoleErrors: [] };
  const shots = [];

  const goto = async (path) => {
    await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForTimeout(3000);
  };

  // 1) list
  await goto("/guarantees");
  const listM = await page.evaluate(measure);
  entry.pages.push({ name: "list", ...listM });
  await page.screenshot({ path: `${outDir}/joy-list-${vp.name}.png`, fullPage: false });
  shots.push(`joy-list-${vp.name}.png`);

  // 2) saved-views popup (details > summary)
  try {
    const summary = page.locator("details.saved-views > summary").first();
    if (await summary.count()) {
      await summary.click({ timeout: 15000 });
      await page.waitForTimeout(1200);
      const dm = await page.evaluate(measure);
      entry.dialogs.push({ name: "saved-views-popup", ...dm });
      await page.screenshot({ path: `${outDir}/joy-popup-savedviews-${vp.name}.png` });
      shots.push(`joy-popup-savedviews-${vp.name}.png`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
    } else {
      entry.dialogs.push({ name: "saved-views-popup", skipped: "not present for this role/view" });
    }
  } catch (e) {
    entry.dialogs.push({ name: "saved-views-popup", error: String(e).slice(0, 200) });
  }

  // 3) detail page from first row link
  let detailHref = await page.evaluate(() => {
    const a = [...document.querySelectorAll('a[href*="/guarantees/"]')].find(
      (x) => !/\/guarantees\/(new|create)$/.test(x.getAttribute("href") || "")
    );
    return a ? a.getAttribute("href") : null;
  });
  if (detailHref) {
    await goto(detailHref);
    entry.pages.push({ name: "detail", href: detailHref, ...(await page.evaluate(measure)) });
    await page.screenshot({ path: `${outDir}/joy-detail-${vp.name}.png` });
    shots.push(`joy-detail-${vp.name}.png`);
  } else {
    entry.pages.push({ name: "detail", skipped: "no detail link found on list" });
  }

  // 4) new page
  await goto("/guarantees/new");
  entry.pages.push({ name: "new", ...(await page.evaluate(measure)) });
  await page.screenshot({ path: `${outDir}/joy-new-${vp.name}.png` });
  shots.push(`joy-new-${vp.name}.png`);

  entry.consoleErrors = errors.slice(0, 10);
  entry.shots = shots;
  report.viewports.push(entry);
  await ctx.close();
}

await browser.close();
const outJson = `${outDir}/joy-measure.json`;
writeFileSync(outJson, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
console.log("WROTE " + outJson);
