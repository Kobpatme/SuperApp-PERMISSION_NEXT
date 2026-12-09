// Isolated public-CSS provenance probe; no session, app page, or DB write.
const { chromium } = require('playwright');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const origin = 'http://127.0.0.1:3419';
const files = ['1ty-2srz3c60i.css', '01alcqzwu-0b3.css', '01ymu9381fko3.css'];
const paths = files.map(f => '/_next/static/chunks/' + f);
const sha = b => createHash('sha256').update(b).digest('hex');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    const probe = origin + '/__fg_r3_probe_only__';
    await page.route('**/*', async route => {
      const url = route.request().url();
      if (url === probe) return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Public styles only</title>' + paths.map(p => `<link rel="stylesheet" href="${p}">`).join('')});
      if (paths.some(p => url === origin + p)) return route.continue();
      return route.abort();
    });
    const requests = paths.map(p => page.waitForResponse(origin + p));
    await page.goto(probe);
    const assets = await Promise.all(requests.map(async (p,i) => {
      const response = await p;
      const networkSha256 = sha(await response.body());
      const diskSha256 = sha(readFileSync('.next/static/chunks/' + files[i]));
      return {path:paths[i], http:response.status(), networkSha256, diskSha256, match:networkSha256===diskSha256};
    }));
    const cssom = await page.evaluate(() => {
      const rules=[];
      const walk = (list, href, contexts=[]) => {
        for (const r of list) {
          if (r.selectorText && r.style) rules.push({href, contexts, selector:r.selectorText, rule:r.cssText});
          if (r.cssRules) walk(r.cssRules, href, [...contexts, r.cssText.slice(0,r.cssText.indexOf('{')).trim()]);
        }
      };
      for (const s of document.styleSheets) walk(s.cssRules,new URL(s.href).pathname);
      const norm = text => text.replace(/[\s"']/g,'');
      const matches = fn => rules.filter(r => fn(norm(r.rule),norm(r.selector),r.contexts.map(norm))).slice(0,4);
      return {checkbox44:matches((t,s)=>s.includes('[data-work-mine-prototype]')&&s.includes('input[type=checkbox]')&&t.includes('width:44px;')&&t.includes('height:44px;')),
        shellTouch:matches((t,s)=>s.includes('[data-shell-sidebar]:is(a,button)')&&t.includes('min-height:var(--size-control-touch)')&&t.includes('min-width:var(--size-control-touch)')),
        touchToken:matches(t=>t.includes('--size-control-touch:44px;')).map(({href,selector})=>({href,selector,value:'44px'})),
        rail:matches((t,s,c)=>c.includes('@media(min-width:900px)and(max-width:1439px)')&&t.includes('--app-sidebar-width:')),
        formCap:matches((t,s)=>s==='.work-create-page-form'&&t.includes('width:min(100%,960px)')&&t.includes('container-type:inline-size')),
        formContainer900:matches((t,s,c)=>s.includes('.work-create-page-form')&&c.some(x=>x.startsWith('@container')&&x.includes('900px'))),
        actualGridContainer901:matches((t,s,c)=>s==='.work-create-page-form.ui-form-grid'&&c.some(x=>x.startsWith('@container')&&x.includes('901px'))) };
    });
    const report = { origin, capturedAt:new Date().toISOString(), diskBuildId:readFileSync('.next/BUILD_ID','utf8').trim(), method:'Synthetic document fulfilled in Chrome. Only public CSS requests reach the server. Not route HTML or candidate CSSOM.',assets,cssom };
    writeFileSync(path.join(__dirname,'public-css-probe.json'),JSON.stringify(report,null,2)+'\n');
    console.log(`BUILD_ID ${report.diskBuildId}`);
    for (const a of assets) console.log(`${a.http} ${a.path} match=${a.match}`);
    for (const [marker,hits] of Object.entries(cssom)) console.log(`${marker}: ${hits.length}`);
    if (assets.some(a=>a.http!==200||!a.match)) process.exitCode=1;
  } finally { await browser.close(); }
})().catch(e=>{console.error(e.message);process.exitCode=1});