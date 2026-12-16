// Final verification of Leaflet zoom touch target (44x44) + hit-test + zoom behaviour + focus ring.
import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const token = readFileSync(process.env.TOKEN_FILE || ".data/joy-token-zoom2.txt", "utf8").trim();
// Adapted from .data/joy-leaflet-final-verify.mjs: preserve Joy's evidence and add geometry.
const phase = process.argv[2];
if (!["before", "after"].includes(phase)) throw new Error("Expected before or after");
const outDir = "docs/evidence/fix-networkmap-zoom-access-20261211";
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const out = { generatedAt: new Date().toISOString(), results: [] };

for (const vp of [{ n: "1440x900", w: 1440, h: 900 }, { n: "390x844", w: 390, h: 844 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  await ctx.addCookies([{ name: "pn_session", value: token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" }]);
  const page = await ctx.newPage();
  const errs = [];
  page.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 120)));
  page.on("pageerror", (e) => errs.push("pageerror: " + String(e).slice(0, 120)));

  for (const route of ["/site-facility", "/permission-out"]) {
    errs.length = 0;
    try {
      let ok = false;
      for (let attempt = 0; attempt < 2 && !ok; attempt++) {
        const response = await page.goto("http://127.0.0.1:3000" + route, { waitUntil: "domcontentloaded", timeout: 120000 });
        if (response?.status() >= 500) throw new Error(`Environment: ${route} HTTP ${response.status()}`);
        try { await page.waitForSelector(".leaflet-control-zoom a", { timeout: 60000 }); ok = true; } catch { await page.waitForTimeout(4000); }
      }
      if (!ok) { out.results.push({ viewport: vp.n, route, error: "leaflet zoom control never appeared" }); continue; }
      await page.waitForTimeout(2500);
      const measure = async () => await page.evaluate(() => {
        const rect = (el) => el?.getBoundingClientRect().toJSON() ?? null;
        const map = document.querySelector(".ui-map-view");
        const filter = document.querySelector(".ui-map-filter-card");
        const control = map.querySelector(".leaflet-control-zoom");
        const mapBox = rect(map);
        const filterBox = rect(filter);
        const zoomBox = rect(control);
        const overlays = [...document.querySelectorAll(".ui-map-detail, .ui-map-view .leaflet-control:not(.leaflet-control-zoom), .ui-map-legend, .ui-map-toolbar button")];
        const overlap = (a, b) => b ? {
          width: Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)),
          height: Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)),
        } : { width: 0, height: 0 };
        const buttons = [...control.querySelectorAll("a")].map(a => {
          const box = rect(a);
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return { class: a.className, box, hitTag: hit?.tagName ?? null, hitClass: hit?.getAttribute("class") ?? null,
            reachable: !!hit && a.contains(hit), filterOverlap: overlap(box, filterBox) };
        });
        return { mapBox, mapScrollTop: map.scrollTop, filterBox, summaryBox: rect(filter?.querySelector("summary")), filterOpen: filter?.open,
          zoomBox, buttons, buttonGap: buttons[1].box.top - buttons[0].box.bottom,
          filterOverlap: overlap(zoomBox, filterBox),
          boxWithinMap: zoomBox.left >= mapBox.left && zoomBox.top >= mapBox.top && zoomBox.right <= mapBox.right && zoomBox.bottom <= mapBox.bottom,
          overlays: overlays.map(el => ({ class: el.className, label: el.tagName === "BUTTON" ? el.textContent.trim() : undefined, box: rect(el), overlap: overlap(zoomBox, rect(el)) })) };
      });
      const showZoom = async () => {
        await page.locator(".ui-map-view .leaflet-control-zoom").first().evaluate((el) => {
          const { top, bottom } = el.getBoundingClientRect();
          if (top >= 90 && bottom <= innerHeight) return;
          // Scroll the page/workspace, not Leaflet's overflow-hidden canvas.
          for (let parent = el.closest(".ui-map-frame"); parent; parent = parent.parentElement) {
            if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) {
              parent.scrollBy({ top: (top + bottom - innerHeight) / 2, behavior: "instant" });
              return;
            }
          }
          window.scrollBy({ top: (top + bottom - innerHeight) / 2, behavior: "instant" });
        });
      };
      const initial = await measure();
      if (initial.zoomBox.top < 0 || initial.zoomBox.bottom > vp.h) await showZoom();
      const geometry = await measure();
      const screenshot = `${outDir}/${phase}-${route.slice(1)}-${vp.n}.png`;
      await page.screenshot({ path: screenshot, animations: "disabled" });

      const m = await page.evaluate(() => {
        const r = (el) => { const b = el.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
        const links = [...document.querySelectorAll(".leaflet-control-zoom a")];
        const zoom = document.querySelector(".leaflet-control-zoom");
        const hitTest = links.map((a) => {
          const b = a.getBoundingClientRect();
          const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return { label: a.getAttribute("title") || a.getAttribute("aria-label") || "", reachable: !!el && (el === a || a.contains(el)), hitTag: el ? el.tagName + "." + el.className.toString().slice(0, 30) : null };
        });
        const disabled = links.map((a) => ({ label: a.getAttribute("title") || "", disabledClass: a.classList.contains("leaflet-disabled"), ariaDisabled: a.getAttribute("aria-disabled") }));
        return {
          url: location.pathname,
          sizes: links.map((a) => r(a)),
          zoomBox: zoom ? r(zoom) : null,
          hitTest, disabled,
          docOverflowX: Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth),
          mapViewBox: (() => { const v = document.querySelector(".ui-map-view"); return v ? r(v) : null; })(),
          insideMapView: (() => { const v = document.querySelector(".ui-map-view"); const z = document.querySelector(".leaflet-control-zoom"); return !!(v && z && v.contains(z)); })(),
        };
      });

      // focus ring
      const focus = await page.evaluate(() => {
        const a = document.querySelector(".leaflet-control-zoom a");
        if (!a) return null;
        a.focus();
        const cs = getComputedStyle(a);
        return { focused: document.activeElement === a, outlineWidth: cs.outlineWidth, outlineStyle: cs.outlineStyle, outlineColor: cs.outlineColor };
      });

      // zoom behaviour: click zoom-in and compare disabled classes (maxZoom flips zoom-in to disabled)
      const before = await page.evaluate(() => [...document.querySelectorAll(".leaflet-control-zoom a")].map((a) => a.classList.contains("leaflet-disabled")));
      let clicked = true;
      try { await page.locator(".leaflet-control-zoom a").first().click({ timeout: 10000 }); } catch (e) { clicked = false; }
      await page.waitForTimeout(1500);
      const after = await page.evaluate(() => [...document.querySelectorAll(".leaflet-control-zoom a")].map((a) => a.classList.contains("leaflet-disabled")));

      const variants = {};
      if (phase === "after" && vp.w === 390) {
        await page.locator(".leaflet-control-zoom-out").click({ timeout: 10000 });
        const summary = page.locator(".ui-map-filter-card > summary");
        await summary.click();
        await showZoom();
        variants.closed = await measure();
        await summary.click();
        if (route === "/permission-out") {
          for (const summary of await page.locator(".ui-map-filter-card details > summary").all()) await summary.click();
          await showZoom();
          variants.nestedOpen = await measure();
        }
        await page.getByRole("button", { name: "ขยายแผนที่", exact: true }).click();
        await showZoom();
        variants.expandedMap = await measure();
      }

      out.results.push({ viewport: vp.n, route, ...m, initial, geometry, variants, focus, zoomClick: { clicked, disabledBefore: before, disabledAfter: after }, consoleErrors: [...errs], shot: screenshot });
    } catch (e) {
      out.results.push({ viewport: vp.n, route, error: String(e).slice(0, 160), consoleErrors: errs.slice(0, 4) });
    }
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${outDir}/${phase}.json`, JSON.stringify(out, null, 2));
for (const r of out.results) {
  if (r.error) { console.log(`${r.viewport} ${r.route} ERROR ${r.error}`); continue; }
  console.log(`${r.viewport} ${r.route} | sizes=${r.sizes.map((s) => s.w + "x" + s.h).join(",")} | reachable=${r.hitTest.map((h) => h.reachable).join(",")} | insideMapView=${r.insideMapView} | overX=${r.docOverflowX} | err=${r.consoleErrors.length} | focus=${r.focus?.outlineWidth} | zoomClick=${JSON.stringify(r.zoomClick)}`);
  console.log(`  hits=${r.hitTest.map(h => h.hitTag).join(",")} | zoom=${JSON.stringify(r.zoomBox)} | filterOverlap=${JSON.stringify(r.geometry.filterOverlap)} | boxWithinMap=${r.geometry.boxWithinMap} | gap=${r.geometry.buttonGap}`);
  const g = r.geometry;
  const rounded = n => Math.round(n * 100) / 100;
  console.log(`  initialZoomY=${rounded(r.initial.zoomBox.top)} | filterBottom=${rounded(g.filterBox?.bottom)} | clearBelowFilter=${rounded(g.zoomBox.top - g.filterBox?.bottom)} | edgeInset=${rounded(g.mapBox.bottom - g.zoomBox.bottom)} | overlaps=${g.overlays.filter(o => o.overlap.width * o.overlap.height > 0).map(o => o.label ?? o.class).join(",") || "none"}`);
  for (const [name, v] of Object.entries(r.variants)) console.log(`  ${name}: hits=${v.buttons.map(b => b.reachable).join(",")} | filterHeight=${rounded(v.filterBox.height)} | clearBelowFilter=${rounded(v.zoomBox.top - v.filterBox.bottom)} | mapScrollTop=${v.mapScrollTop} | boxWithinMap=${v.boxWithinMap} | overlaps=${v.overlays.filter(o => o.overlap.width * o.overlap.height > 0).map(o => o.label ?? o.class).join(",") || "none"}`);
}
console.log("WROTE " + outDir + `/${phase}.json`);
if (out.results.length !== 4 || out.results.some(r => r.error || r.sizes.length !== 2 || r.sizes.some(s => s.w < 44 || s.h < 44) ||
  Math.abs(r.sizes[0].w - r.sizes[1].w) > 1 || Math.abs(r.sizes[0].h - r.sizes[1].h) > 1 ||
  !r.hitTest.every(h => h.reachable) || !r.zoomClick.clicked || !r.geometry.boxWithinMap ||
  [r.geometry, ...Object.values(r.variants)].some(g => !g.boxWithinMap || g.buttons.some(b => !b.reachable) || g.filterOverlap.width * g.filterOverlap.height > 0) ||
  (r.viewport === "1440x900" && r.consoleErrors.length > 0))) process.exitCode = 1;
