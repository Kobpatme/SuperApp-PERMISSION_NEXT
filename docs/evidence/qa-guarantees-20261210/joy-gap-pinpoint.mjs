// Pinpoint the 4px gap containers (header actions + module nav) with computed gap values.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const token = readFileSync(process.env.TOKEN_FILE || ".data/joy-token-guarantees.txt", "utf8").trim();
const browser = await chromium.launch({ headless: true });
for (const vp of [{ n: "1440x900", w: 1440, h: 900 }, { n: "390x844", w: 390, h: 844 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  await ctx.addCookies([{ name: "pn_session", value: token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" }]);
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:3000/guarantees", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(2500);
  const out = await page.evaluate(() => {
    const res = [];
    const describe = (el) => ({
      tag: el.tagName,
      cls: (el.className || "").toString().slice(0, 60),
      gap: getComputedStyle(el).gap,
      colGap: getComputedStyle(el).columnGap,
      childCount: el.children.length,
    });
    // module nav
    const nav = document.querySelector(".legacy-module-nav");
    if (nav) {
      const btns = [...nav.querySelectorAll("button")].slice(0, 3).map((b) => {
        const r = b.getBoundingClientRect();
        return { label: b.textContent.replace(/\s+/g, " ").trim().slice(0, 20), x: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height) };
      });
      res.push({ what: "module-nav", parent: describe(nav), btns });
    }
    // header actions: find the parent holding notification + theme buttons
    const notif = document.querySelector('[data-shell-header] button[aria-label*="การแจ้งเตือน"], [data-shell-header] a[aria-label*="การแจ้งเตือน"]');
    if (notif) {
      const p = notif.parentElement;
      const kids = [...p.children].map((c) => {
        const r = c.getBoundingClientRect();
        return { label: (c.getAttribute("aria-label") || c.textContent || "").replace(/\s+/g, " ").trim().slice(0, 22), x: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height) };
      });
      res.push({ what: "header-actions", parent: describe(p), parentParent: describe(p.parentElement), kids });
    }
    return res;
  });
  console.log(vp.n, JSON.stringify(out, null, 1));
  await ctx.close();
}
await browser.close();
