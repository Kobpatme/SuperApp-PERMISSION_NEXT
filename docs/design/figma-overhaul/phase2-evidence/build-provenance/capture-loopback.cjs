// FG-2b-R2 follow-up: provenance loopback capture (read-only, no submits).
// Usage (from this folder, after loading the session file):
//   set -a; . "D:/WebApp/SuperApp PERMISSION_NEXT/.data/fg2a-loopback/fg-token.env"; set +a
//   FG_ORIGIN=$FG_ORIGIN FG_TOKEN=$FG_TOKEN node capture-loopback.cjs
// Reads FG_TOKEN as the pn_session cookie; never prints it.
const { chromium } = require('playwright');
const { writeFileSync } = require('node:fs');
const path = require('node:path');

const origin = process.env.FG_ORIGIN || 'http://127.0.0.1:3414';
const token = process.env.FG_TOKEN;
if (!token) throw new Error('FG_TOKEN env is required');
const out = (f) => path.join(__dirname, f);
const cssDir = __dirname;

const dim = 'n => { const b = n.getBoundingClientRect(); return [Math.round(b.width*100)/100, Math.round(b.height*100)/100]; }';

async function clientNav(page, url) {
  if (page.url() === 'about:blank' || !page.url().startsWith(origin)) {
    await page.goto(origin + '/po-tracking', { waitUntil: 'domcontentloaded', timeout: 30000 });
  }
  await page.locator('[data-app-shell][data-shell-ready="true"]').waitFor({ timeout: 20000 });
  await page.evaluate(() => { window.__fgReviewSameDocument = true; });
  const drawer = page.getByRole('button', { name: 'เปิดเมนูนำทาง' });
  if (await drawer.isVisible().catch(() => false)) await drawer.click();
  const menu = (await page.getByRole('dialog').isVisible().catch(() => false)) ? page.getByRole('dialog') : page.locator('[data-shell-sidebar]');
  const link = menu.locator(`a[href="${url}"]`);
  if (!(await link.isVisible().catch(() => false))) {
    await menu.locator('button[aria-controls$="-work"]').click({ timeout: 15000 });
  }
  await link.click({ timeout: 15000 });
  await page.waitForURL(origin + url, { timeout: 20000 });
  await page.locator(url.endsWith('mine') ? '[data-work-mine-prototype] tbody tr' : '.work-create-page-form').first().waitFor({ timeout: 25000 });
  await page.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
  if (!(await page.evaluate(() => window.__fgReviewSameDocument === true))) throw new Error(`not client navigation: ${url}`);
  console.log(`client-nav /po-tracking -> ${url}: same document`);
}

async function cssAudit(page) {
  return page.evaluate(() => {
    const sheets = [];
    let all = '';
    for (const s of document.styleSheets) {
      let rules = 0;
      try { for (const r of s.cssRules) { rules++; all += r.cssText + '\n'; } } catch (e) { /* cross-origin */ }
      sheets.push({ href: s.href, rules });
    }
    const flat = all.replace(/\s+/g, '');
    const has = (n) => flat.indexOf(n.replace(/\s+/g, '')) !== -1;
    return {
      sheets,
      totalRules: sheets.reduce((a, s) => a + s.rules, 0),
      markers: {
        checkbox44: has('[data-work-mine-prototype]') && /first-childinput\[type=\\?"?checkbox\\?"?\][^}]*width:44px/.test(flat),
        sidebarTouch: has('[data-shell-sidebar] :is(a,button) { box-sizing:border-box; min-width:var(--size-control-touch)'),
        rail900_1439: has('@media (min-width:900px) and (max-width:1439px)'),
        formCap960: has('.work-create-page-form { width:min(100%,960px)'),
        formContainerType: has('container-type:inline-size'),
        container900: has('@container (max-width:900px)')
      }
    };
  });
}

async function listMetrics(page) {
  return page.evaluate((dimSrc) => {
    const dim = eval(dimSrc);
    const t = document.querySelector('[data-work-mine-prototype] table');
    if (!t) return { error: 'no table' };
    const trs = [...t.tBodies[0].rows];
    return {
      viewport: [innerWidth, innerHeight], table: dim(t), wrapper: dim(t.parentElement), header: dim(t.tHead.rows[0]),
      rows: trs.map(dim), cells: trs.length ? [...trs[0].cells].map(dim) : [],
      checkboxes: [...t.querySelectorAll('input[type=checkbox]')].map((el) => ({ cell: el.closest('td,th').tagName, box: dim(el), parent: dim(el.parentElement) })),
      thead: getComputedStyle(t.tHead).display, trDisplay: trs.length ? getComputedStyle(trs[0]).display : null,
      appearance: document.querySelector('[data-work-mine-prototype]').getAttribute('data-work-appearance')
    };
  }, dim);
}

(async () => {
  const metrics = { origin, capturedAt: new Date().toISOString(), build: null, css: null, list: {}, rail: {}, form: {} };
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies([{ name: 'pn_session', value: token, url: origin, httpOnly: true, sameSite: 'Lax' }]);
  const page = await context.newPage();
  try {
    const health = await page.request.get(origin + '/api/health');
    metrics.build = (await health.json()).build;
    console.log('build:', JSON.stringify(metrics.build));

    await page.goto(origin + '/po-tracking', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.locator('[data-app-shell][data-shell-ready="true"]').waitFor({ timeout: 20000 });

    await clientNav(page, '/work/mine');
    metrics.css = await cssAudit(page);
    console.log('css markers:', JSON.stringify(metrics.css.markers));

    for (const vp of [[1440, 1324], [1024, 768], [901, 768], [900, 768], [375, 812], [320, 812]]) {
      await page.setViewportSize({ width: vp[0], height: vp[1] });
      await page.waitForTimeout(400);
      metrics.list[vp[0]] = await listMetrics(page);
      metrics.rail[vp[0]] = await page.evaluate((dimSrc) => {
        const dim = eval(dimSrc);
        const side = document.querySelector('[data-shell-sidebar]');
        const ctl = side ? [...side.querySelectorAll('a,button')].map(dim).filter((r) => r[0] > 0) : [];
        const drawer = [...document.querySelectorAll('button')].map((b) => ({ aria: b.getAttribute('aria-label') || '', rect: dim(b) })).filter((b) => /เมนู|นำทาง/.test(b.aria));
        return { sidebar: dim(side), controls: ctl.length, minControl: ctl.length ? [Math.min(...ctl.map((r) => r[0])), Math.min(...ctl.map((r) => r[1]))] : null, drawer: drawer.slice(0, 1) };
      }, dim);
      console.log(`list/rail ${vp[0]}x${vp[1]}: rows=${JSON.stringify(metrics.list[vp[0]].rows)} sidebar=${JSON.stringify(metrics.rail[vp[0]].sidebar)} cb=${JSON.stringify((metrics.list[vp[0]].checkboxes || [])[1] && metrics.list[vp[0]].checkboxes[1].box)}`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await clientNav(page, '/work/new');
    for (const w of [1440, 1296, 1235, 976, 899, 640, 375]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(400);
      metrics.form[w] = await page.evaluate((dimSrc) => {
        const dim = eval(dimSrc);
        const f = document.querySelector('.work-create-page-form');
        if (!f) return { error: 'no form' };
        const tracks = (n) => (n ? getComputedStyle(n).gridTemplateColumns : null);
        const count = (v) => (v ? v.split(' ').filter(Boolean).length : null);
        return {
          viewport: [innerWidth, innerHeight], outer: dim(f), containerType: getComputedStyle(f).containerType,
          uiFormGrid: [...f.querySelectorAll('.ui-form-grid')].map((g) => ({ tracks: tracks(g), n: count(tracks(g)) })),
          col2: f.querySelectorAll('.work-create-col-2').length, details: f.querySelectorAll('.work-create-details-grid').length
        };
      }, dim);
      console.log(`form ${w}: outer=${JSON.stringify(metrics.form[w].outer)} container=${metrics.form[w].containerType} grids=${JSON.stringify((metrics.form[w].uiFormGrid || []).map((g) => g.n))}`);
    }

    writeFileSync(out('measurements.json'), JSON.stringify(metrics, null, 2) + '\n');
    console.log('wrote measurements.json');
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error('capture failed:', e.message); process.exit(1); });
