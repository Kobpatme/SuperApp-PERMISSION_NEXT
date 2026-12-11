// Joy dialog check on /guarantees/[id]: open ConfirmDialog(s) WITHOUT confirming, measure, Esc-close.
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";

const base = "http://127.0.0.1:3000";
const token = readFileSync(process.env.TOKEN_FILE || ".data/joy-token-guarantees.txt", "utf8").trim();
const outDir = "docs/evidence/qa-guarantees-20261210";
const detailPath = process.argv[2] || "/guarantees/733a0306-9c6d-4a59-a848-24f1b7013bb5";

const probeDialog = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden"; };
  const dlg = [...document.querySelectorAll('[role="dialog"], .ui-dialog')].filter(vis)[0];
  if (!dlg) return { open: false };
  const r = dlg.getBoundingClientRect();
  const btns = [...dlg.querySelectorAll("button")].filter(vis);
  const gaps = [];
  for (let i = 1; i < btns.length; i++) {
    const a = btns[i - 1].getBoundingClientRect();
    const b = btns[i].getBoundingClientRect();
    const sameRow = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) * 0.5;
    if (sameRow) gaps.push(Math.round((b.left - a.right) * 10) / 10);
  }
  return {
    open: true,
    box: { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), top: Math.round(r.top) },
    viewport: { w: innerWidth, h: innerHeight },
    overflowsViewport: r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1,
    docOverflowX: Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth),
    buttons: btns.map((b) => ({ label: (b.getAttribute("aria-label") || b.textContent || "").replace(/\s+/g, " ").trim().slice(0, 24), h: Math.round(b.getBoundingClientRect().height) })),
    minButtonGap: gaps.length ? Math.min(...gaps) : null,
    title: (dlg.querySelector("h1,h2,h3,[role=heading]")?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60),
  };
};

const browser = await chromium.launch({ headless: true });
const out = { detailPath, results: [] };

for (const vp of [{ name: "1440x900", width: 1440, height: 900 }, { name: "390x844", width: 390, height: 844 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  await ctx.addCookies([{ name: "pn_session", value: token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));
  page.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 160)));
  await page.goto(base + detailPath, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(3000);

  const entry = { viewport: vp.name, opened: [], note: null };

  // list candidate action buttons (text only, no click yet)
  const candidates = await page.evaluate(() =>
    [...document.querySelectorAll("button")]
      .filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !b.disabled; })
      .map((b) => (b.textContent || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim())
      .filter((t) => /ส่งตรวจ|ปิดงาน|ยกเลิก|ยืนยัน|ON SERVICE|OFF SERVICE|เปลี่ยนสถานะ|มอบหมาย/i.test(t))
      .slice(0, 6)
  );
  entry.candidates = candidates;

  for (const label of candidates.slice(0, 2)) {
    try {
      const btn = page.getByRole("button", { name: new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 20)) }).first();
      if (!(await btn.count())) continue;
      await btn.click({ timeout: 15000 });
      await page.waitForTimeout(1200);
      const d = await page.evaluate(probeDialog);
      // close WITHOUT confirming
      await page.keyboard.press("Escape");
      await page.waitForTimeout(800);
      const after = await page.evaluate(probeDialog);
      const shot = `${outDir}/joy-dialog-${vp.name}-${label.replace(/[^ก-๙a-zA-Z0-9]+/g, "-").slice(0, 20)}.png`;
      await page.screenshot({ path: shot });
      entry.opened.push({ clicked: label, dialog: d, closedByEscape: after.open === false, shot: shot.split("/").pop() });
    } catch (e) {
      entry.opened.push({ clicked: label, error: String(e).slice(0, 160) });
    }
  }
  entry.consoleErrors = errors.slice(0, 8);
  out.results.push(entry);
  await ctx.close();
}

await browser.close();
writeFileSync(`${outDir}/joy-dialogs.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
