import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const token = readFileSync('.data/qa-token-mapfix.txt', 'utf8').trim();
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const [width, height] of [[360, 844], [390, 844], [430, 844], [768, 900], [1440, 900]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 768 });
    await context.addCookies([{ name: 'pn_session', value: token, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    try {
      const page = await context.newPage();
      await page.goto('http://127.0.0.1:3000/buildings', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.locator('.permission-unified-map .building-longdo-fullscreen').waitFor({ timeout: 45000 });
      await page.locator('.permission-unified-map .maplibregl-ctrl-attrib').waitFor({ timeout: 15000 });
      await page.locator('.permission-unified-map .building-longdo-map').scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      for (const theme of ['dark', 'light']) {
        await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), theme);
        await page.waitForTimeout(500);
        const read = () => page.evaluate(() => {
          const map = document.querySelector('.permission-unified-map .building-longdo-map');
          const button = map.querySelector('.building-longdo-fullscreen');
          const credit = map.querySelector('.maplibregl-ctrl-attrib');
          const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; };
          const m = box(map), b = box(button), c = box(credit);
          const links = [...credit.querySelectorAll('a')].map(a => ({ text: a.textContent.trim(), box: box(a) }));
          const overlap = Math.max(0, Math.min(b.right, c.right) - Math.max(b.x, c.x)) * Math.max(0, Math.min(b.bottom, c.bottom) - Math.max(b.y, c.y));
          const inside = b.x >= m.x && b.right <= m.right && b.y >= m.y && b.bottom <= m.bottom;
          const textVisible = links.every(({ box: a }) => a.x >= c.x && a.right <= c.right + 0.5 && a.y >= c.y && a.bottom <= c.bottom + 0.5 && a.x >= 0 && a.right <= innerWidth && a.y >= 0 && a.bottom <= innerHeight);
          return { url: location.pathname, map: m, button: b, attribution: c, open: credit.open, links, overlap, gap: c.y - b.bottom, inside, textVisible, bottomVariable: map.style.getPropertyValue('--building-fullscreen-bottom'), horizontalOverflow: document.documentElement.scrollWidth - innerWidth };
        });
        const open = await read();
        const row = { width, height, theme, open };
        if (width === 390 && theme === 'dark') await page.screenshot({ path: 'docs/evidence/fix-building-fullscreen-credit-20261211/after-390x844-dark.png' });
        if (width === 390) {
          await page.locator('.permission-unified-map .maplibregl-ctrl-attrib summary').click();
          await page.waitForTimeout(250);
          row.closed = await read();
          await page.locator('.permission-unified-map .maplibregl-ctrl-attrib summary').click();
          await page.waitForTimeout(250);
          row.reopened = await read();
        }
        results.push(row);
        console.log(JSON.stringify({ width, height, theme, url: open.url, overlap: open.overlap, gap: open.gap, button: [open.button.width, open.button.height], inside: open.inside, textVisible: open.textVisible, links: open.links.length, bottom: open.bottomVariable, overflow: open.horizontalOverflow, closedOverlap: row.closed?.overlap, reopenedOverlap: row.reopened?.overlap }));
      }
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
writeFileSync('docs/evidence/fix-building-fullscreen-credit-20261211/geometry-after.json', JSON.stringify(results, null, 2));
if (results.length !== 10 || results.some(r => r.open.url !== '/buildings' || r.open.overlap !== 0 || !r.open.inside || !r.open.textVisible || r.open.button.width < 44 || r.open.button.height < 44 || r.open.horizontalOverflow > 0 || (r.closed && (r.closed.overlap !== 0 || r.reopened.overlap !== 0)))) process.exitCode = 1;
