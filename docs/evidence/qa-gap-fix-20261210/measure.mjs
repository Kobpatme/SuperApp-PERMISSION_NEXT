import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const phase = process.argv[2];
if (!['before', 'after', 'candidate'].includes(phase)) throw new Error('Use before, after or candidate');
const token = readFileSync(process.env.TOKEN_FILE, 'utf8').trim();
const root = new URL('./', import.meta.url);
const controls = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button]';
const browser = await chromium.launch();
const results = [];
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    for (const route of ['/guarantees', '/buildings', '/work']) {
      if (width === 390 && route !== '/guarantees') continue;
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addCookies([{ name: 'pn_session', value: token, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' }]);
        const page = await ctx.newPage();
        const errors = [];
        page.on('console', msg => { if (msg.type() === 'error') errors.push({ type: 'console', text: msg.text() }); });
        page.on('pageerror', err => errors.push({ type: 'pageerror', text: err.message }));
        const response = await page.goto(`http://127.0.0.1:3000${route}`, { waitUntil: 'load', timeout: 90000 });
        if (response.status() !== 200 || new URL(page.url()).pathname !== route) throw new Error(`Unexpected response for ${route}: ${response.status()} ${new URL(page.url()).pathname}`);
        await page.locator('[data-shell-ready="true"]').waitFor();
        await page.evaluate(() => document.fonts.ready.then(() => null));
        await page.waitForTimeout(2500);
        const data = await page.evaluate(({ controls, isGuarantee }) => {
          const topbar = document.querySelector('[data-shell-header] > header');
          const actions = topbar.querySelector('[class*="__actions"]');
          const search = topbar.querySelector('[class*="__search"]');
          const nav = document.querySelector('.legacy-module-nav');
          const box = el => {
            const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
            const hit = document.elementFromPoint(left + width / 2, top + height / 2);
            return { left, right, top, bottom, width, height, centerReceivesPointer: el.contains(hit), inViewport: left >= 0 && right <= document.documentElement.clientWidth && top >= 0 && bottom <= innerHeight };
          };
          const visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible';
          const list = el => [...el.querySelectorAll(controls)].filter(visible);
          const named = (group, elements) => elements.map((el, index) => ({ group, index, ...box(el) }));
          const gaps = elements => elements.slice(1).map((el, i) => el.left - elements[i].right);
          if (!actions || !search || (isGuarantee && !nav)) throw new Error('Expected layout selectors not found');
          const actionBoxes = named('actions', list(actions));
          const navBoxes = nav ? named('module-nav', [...nav.querySelectorAll('button')].filter(visible)) : [];
          return {
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            header: { computedGap: getComputedStyle(actions).columnGap, gaps: gaps(actionBoxes), actions: actionBoxes, search: named('search', list(search)), allControls: named('topbar', list(topbar)) },
            ...(nav ? { nav: { computedGap: getComputedStyle(nav).columnGap, gaps: gaps(navBoxes), buttons: navBoxes, scrollWidth: nav.scrollWidth, clientWidth: nav.clientWidth } } : {}),
          };
        }, { controls, isGuarantee: route === '/guarantees' });
        if (route === '/guarantees') {
          // Crop to the two affected regions; mask account details in desktop evidence.
          await page.locator('.legacy-module-nav').screenshot({ path: new URL(`${phase}-nav-${width}.png`, root).pathname.replace(/^\/(?=[A-Za-z]:)/, '').replaceAll('%20', ' ') });
          const region = page.locator('[data-shell-header] [class*="__actions"]');
          await region.screenshot({ path: new URL(`${phase}-actions-${width}.png`, root).pathname.replace(/^\/(?=[A-Za-z]:)/, '').replaceAll('%20', ' '), mask: [region.locator('.avatar-name')], maskColor: '#7b7b7b' });
          if (width === 390) {
            data.mobileTrialClicks = [];
            for (const group of ['search', 'actions']) {
              const buttons = page.locator(`[data-shell-header] [class*="__${group}"]`).locator(`:is(${controls}):visible`);
              for (let i = 0; i < await buttons.count(); i++) {
                try {
                  await buttons.nth(i).click({ trial: true, timeout: 2500 });
                  data.mobileTrialClicks.push({ group, index: i, actionable: true });
                } catch {
                  data.mobileTrialClicks.push({ group, index: i, actionable: false });
                }
              }
            }
          }
        }
        results.push({ route, viewport: `${width}x${height}`, ...data, errors });
        console.log(JSON.stringify({ route, width, overflow: data.overflow, navGaps: data.nav?.gaps, navPair: data.nav?.buttons.slice(0, 2).map(b => [b.left, b.right]), actionsGaps: data.header.gaps, headerSizes: data.header.allControls.map(b => [b.width, b.height]), mobileTrialClicks: data.mobileTrialClicks, errors: errors.length }));
      } finally {
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
  writeFileSync(new URL(`${phase}.json`, root), JSON.stringify(results, null, 2) + '\n');
}
