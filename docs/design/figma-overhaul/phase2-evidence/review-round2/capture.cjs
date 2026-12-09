// Read-only UX-review capture for Joy's provisioned loopback instance. No submits.
const { chromium } = require('playwright');
const { writeFileSync } = require('node:fs');
const path = require('node:path');
const origin = 'http://127.0.0.1:3406';
const out = (file) => path.join(__dirname, file);
const form = '.work-create-page-form';
const table = '[data-work-mine-prototype] table';
const metrics = { capturedAt: new Date().toISOString(), origin, list: {}, rail: {}, forms: {} };
const log = (file) => writeFileSync(out(file), JSON.stringify(metrics, null, 2) + '\n');
async function capture(page, file) {
  const style = `
    [data-shell-header] [data-account], [data-shell-header] [class*="account"], .sidebar-scope, [class*="_scope"],
    [data-work-mine-prototype] tbody td:nth-child(n+2):nth-child(-n+5) > *,
    [data-work-mine-prototype] tbody td:nth-child(5),
    .work-create-page-form select { filter: blur(6px) !important; }
  `;
  await page.screenshot({ path: out(file), style, animations: 'disabled', timeout: 10000 });
}
async function clientNav(page, url) {
  await page.goto(origin + '/po-tracking', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-app-shell][data-shell-ready="true"]').waitFor({ timeout: 12000 });
  await page.evaluate(() => { window.__fgReviewSameDocument = true; });
  const nav = page.locator('[data-shell-sidebar]');
  const drawer = page.getByRole('button', { name: 'เปิดเมนูนำทาง' });
  const mobile = await drawer.isVisible();
  if (mobile) await drawer.click();
  const menu = mobile ? page.getByRole('dialog') : nav;
  const link = menu.locator(`a[href="${url}"]`);
  if (!(await link.isVisible())) {
    await menu.locator('button[aria-controls$="-work"]').click({ timeout: 10000 });
  }
  await link.click({ timeout: 10000 });
  await page.waitForURL(origin + url, { timeout: 12000 });
  await page.locator(url.endsWith('mine') ? `${table} tbody tr` : form).first().waitFor({ timeout: 20000 });
  await page.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
  if (!(await page.evaluate(() => window.__fgReviewSameDocument === true))) throw Error(`Not client navigation: ${url}`);
  console.log(`client-nav /po-tracking -> ${url}: same document, content rendered`);
}
async function list(page, file) {
  return page.evaluate(({ sel, file }) => {
    const t = document.querySelector(sel);
    const r = node => { const {width, height} = node.getBoundingClientRect(); return [width,height]; };
    const round = n => Math.round(n * 100) / 100;
    const dim = node => r(node).map(round);
    const wrap = t.parentElement;
    return { file, theme: document.documentElement.dataset.theme, viewport: [innerWidth,innerHeight], scrollport: dim(wrap), scrollClient: [wrap.clientWidth,wrap.clientHeight], scrollSize: [wrap.scrollWidth,wrap.scrollHeight], table: dim(t), header: dim(t.tHead.rows[0]), rows: [...t.tBodies[0].rows].map(tr => ({ rect: dim(tr), cells: [...tr.cells].map(td => {
      const css = getComputedStyle(td);
      return { content: [...td.children].map(child => ({ tag: child.tagName, class: child.className, rect: dim(child), lineHeight: getComputedStyle(child).lineHeight, textLength: child.textContent.trim().length })), padY: [css.paddingTop,css.paddingBottom], lineHeight: css.lineHeight };
    }) })), checkboxes: [...t.querySelectorAll('input[type=checkbox]')].map((el, index) => {
      const cell = el.closest('td,th'); const wrapper = el.closest('label'); const labels = [...el.labels];
      const {left,top,right,bottom,width,height} = el.getBoundingClientRect();
      const box = cell.getBoundingClientRect();
      const cellPoints = [[box.left+2,box.top+2],[box.right-2,box.bottom-2]];
      return { index, type: cell.tagName, input: dim(el), parent: dim(el.parentElement), parentTag: el.parentElement.tagName, wrappingLabel: wrapper && dim(wrapper), associatedLabels: labels.map(dim), onScreen: bottom > 0 && right > 0 && left < innerWidth && top < innerHeight && width > 0 && height > 0, hitInsetPoints: width > 4 && height > 4 ? [[left+2,top+2],[(left+right)/2,(top+bottom)/2],[right-2,bottom-2]].map(([x,y]) => document.elementFromPoint(x,y) === el) : [], cellInsetPoints: cellPoints.map(([x,y]) => document.elementFromPoint(x,y)?.tagName ?? null) };
    }) };
  }, { sel:table,file });
}
async function cssAudit(page) {
  return page.evaluate(() => {
    const markers = {
      checkboxFix: t => /input\[type="?checkbox"?\]/.test(t) && t.includes('data-work-mine-prototype') && t.includes('width: 44px') && t.includes('height: 44px'),
      railFix: t => t.includes('data-shell-sidebar') && t.includes('min-width: var(--size-control-touch)') && t.includes('min-height: var(--size-control-touch)'),
      formFixWidth: t => t.startsWith('.work-create-page-form {') && t.includes('container-type: inline-size') && t.includes('960px'),
      formFixContainer: t => t.startsWith('@container') && t.includes('900px') && t.includes('.work-create-page-form')
    };
    function scan(rules, found) {
      for (const rule of rules) {
        for (const [key,match] of Object.entries(markers)) if (match(rule.cssText)) found[key]++;
        if (rule.cssRules) scan(rule.cssRules,found);
      }
    }
    const sheets = [...document.styleSheets].map(s => {
      const found = Object.fromEntries(Object.keys(markers).map(k=>[k,0]));
      try { scan(s.cssRules, found); return { file: s.href && new URL(s.href).pathname, read: true, rules: s.cssRules.length, found }; }
      catch { return { file: s.href && new URL(s.href).pathname, read: false }; }
    });
    return { sheets, totals: Object.fromEntries(Object.keys(markers).map(k=>[k,sheets.reduce((a,s)=>a+(s.found?.[k]??0),0)])) };
  });
}
async function rail(page) {
  return page.evaluate(() => {
    const side = document.querySelector('[data-shell-sidebar]');
    const r = node => { const {width,height} = node.getBoundingClientRect(); return [width,height]; };
    const rr = node => r(node).map(n=> Math.round(n*100)/100);
    const nodes = [...side.querySelectorAll('a,button')].filter(n => n.getClientRects().length);
    return { viewport: [innerWidth,innerHeight], side: rr(side), header: rr(document.querySelector('[data-shell-header]')), trigger: rr(document.querySelector('button[aria-label="เปิดเมนูนำทาง"]')), controls:nodes.map(n => {
      const b = n.getBoundingClientRect();
      const hit = document.elementFromPoint((b.left+b.right)/2,(b.top+b.bottom)/2);
      return { name: n.getAttribute('aria-label') || n.textContent.trim(), type:n.tagName, rect:rr(n), centerHit:n.contains(hit), overflowInline:n.scrollWidth-n.clientWidth };
    }) };
  });
}
async function grids(page, file, mode) {
  return page.evaluate(({ sel, file, mode }) => {
    const f = document.querySelector(sel), css = getComputedStyle(f);
    const number = prop => parseFloat(css[prop]) || 0;
    const w = f.getBoundingClientRect().width;
    const ff = { borderBox: w, contentBox: w - number('paddingLeft') - number('paddingRight') - number('borderLeftWidth') - number('borderRightWidth'), padding: [css.paddingLeft,css.paddingRight], border: [css.borderLeftWidth,css.borderRightWidth], boxSizing:css.boxSizing, containerType:css.containerType };
    return { mode, file, theme:document.documentElement.dataset.theme, viewport: [innerWidth,innerHeight], form:ff, grids:[...f.querySelectorAll('.ui-form-grid, .work-create-details-grid, .work-create-col-2')].map(g=> {
      const s = getComputedStyle(g);
      return { classes: g.className, width: g.getBoundingClientRect().width, tracks: s.gridTemplateColumns, columnGap:s.columnGap, children:[...g.children].map(c=> ({ tag:c.tagName, classes:c.className, id:c.querySelector('input:not([type=hidden]),select,textarea')?.id || null, gridColumn:getComputedStyle(c).gridColumn, width:c.getBoundingClientRect().width }))};
    }) };
  }, { sel:form,file,mode });
}
(async () => {
  if (!process.env.FG_TOKEN) throw Error('FG_TOKEN env is required');
  const browser = await chromium.launch({ channel:'chrome',headless: true });
  try {
    metrics.browser = browser.version();
    const context = await browser.newContext({ viewport:{width:1440,height:1324}, deviceScaleFactor:1, reducedMotion:'reduce' });
    await context.addCookies([{name:'pn_session',value:process.env.FG_TOKEN,url:origin,httpOnly:true,sameSite:'Lax'}]);
    const page = await context.newPage();
    const doc = [];
    page.on('request', req => { if (req.isNavigationRequest() && req.frame() === page.mainFrame()) doc.push(new URL(req.url()).pathname); });
    await clientNav(page, '/work/mine');
    metrics.cssList = await cssAudit(page);
    metrics.list.desktop = await list(page, 'mine-1440-light.png');
    await capture(page,metrics.list.desktop.file);
    await page.locator('.workspace-theme-toggle').click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    metrics.list.desktopDark = await list(page,'mine-1440-dark.png');
    await capture(page,metrics.list.desktopDark.file);
    await page.locator('.workspace-theme-toggle').click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    for (const width of [1440,1024,901,900,899]) {
      await page.setViewportSize({width,height:1324});
      metrics.rail[width] = await rail(page);
    }
    await page.setViewportSize({width:1024,height:1324});
    await capture(page,'mine-1024-rail.png');
    for (const width of [375,320]) {
      await page.setViewportSize({width,height:812});
      await clientNav(page, '/work/mine');
      const file = `mine-${width}-light.png`;
      metrics.list[`mobile${width}`] = await list(page,file);
      await capture(page,file);
      if (width === 375) {
        await page.locator(`${table} tbody tr`).first().evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
        await capture(page,'mine-375-row.png');
      }
    }
    metrics.documents = doc;
    log('measurements.json');
    await page.setViewportSize({width:1440,height:1100});
    await clientNav(page, '/work/new');
    metrics.cssForm = await cssAudit(page);
    for (const width of [1440,1366,1024,768,712,375]) {
      await page.setViewportSize({width,height:1100});
      const file = [1440,1024,375].includes(width) ? `form-${width}-natural.png` : null;
      metrics.forms[`natural-${width}`] = await grids(page,file,'natural');
      if (file) await capture(page,file);
    }
    // Match actual outer border-box dimensions by changing viewport only, with no styling override.
    for (const aimed of [960,901,900,899,640]) {
      let closest = null;
      for (const [lo,hi] of [[900,1440],[375,899]]) {
        let a=lo,b=hi;
        while(a<=b){
          const width=Math.floor((a+b)/2);
          await page.setViewportSize({width,height:1100});
          const m=await grids(page,null,'natural boundary search');
          const d=m.form.borderBox-aimed;
          if(!closest||Math.abs(d)<Math.abs(closest.form.borderBox-aimed))closest=m;
          if(Math.abs(d)<0.02)break;
          if(d>0)b=width-1;else a=width+1;
        }
        if(Math.abs(closest.form.borderBox-aimed)<0.02)break;
      }
      await page.setViewportSize({width:closest.viewport[0],height:1100});
      const file = `form-target-${aimed}.png`;
      metrics.forms[`target-${aimed}`] = await grids(page,file,'natural via viewport search');
      await capture(page,file);
    }
    await page.setViewportSize({width:1440,height:1100});
    // Diagnostic only: separate outer frame from query-container content-box widths.
    const loc=page.locator(form);
    const inline = await loc.getAttribute('style');
    for(const width of [960,928,902,901,900,899,640]) {
      await loc.evaluate((f,width) => { f.style.boxSizing='content-box'; f.style.width=`${width}px`; f.style.maxWidth='none'; },width);
      metrics.forms[`query-content-${width}`] = await grids(page,null,'diagnostic: width override only; unchanged CSS grid rules');
    }
    await loc.evaluate((f,s) => s === null ? f.removeAttribute('style') : f.setAttribute('style',s),inline);
    log('measurements.json');
    console.log(`Chrome ${metrics.browser}; main-frame documents: ${doc.join(', ')}`);
    console.log('CSSOM markers list:',JSON.stringify(metrics.cssList.totals),'form:',JSON.stringify(metrics.cssForm.totals));
    for (const [k,v] of Object.entries(metrics.list)) console.log(k, 'rows', v.rows.map(r=>r.rect[1]).join('/'), 'header',v.header[1], 'checkbox',v.checkboxes[1].input.join('x'), 'cell',v.checkboxes[1].parent.join('x'), 'labels',v.checkboxes[1].associatedLabels.length);
    for (const [k,v] of Object.entries(metrics.rail)) console.log('rail',k,'sidebar',v.side[0], 'min control height',v.controls.length?Math.min(...v.controls.map(n=>n.rect[1])):'hidden','drawer trigger',v.trigger.join('x'));
    for (const [k,v] of Object.entries(metrics.forms)) console.log(k,'viewport/outer/content', [v.viewport[0],v.form.borderBox,v.form.contentBox].join('/'),'tracks',v.grids.map(g=>g.tracks).join(' | '));
    await context.close();
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e.message); process.exitCode=1; });
