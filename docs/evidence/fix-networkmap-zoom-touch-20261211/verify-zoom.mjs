import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const token = readFileSync('.data/qa-token-zoom.txt', 'utf8').trim();
const browser = await chromium.launch({ headless: true });
const results = [];
const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
const intersection = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  const context = await browser.newContext({ viewport });
  await context.addCookies([{ name: 'pn_session', value: token, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' }]);
  for (const route of ['/site-facility', '/permission-out']) {
    const page = await context.newPage();
    const entry = { route, viewport };
    try {
      const response = await page.goto('http://127.0.0.1:3000' + route, { waitUntil: 'domcontentloaded', timeout: 60000 });
      entry.httpStatus = response.status();
      await page.locator('.ui-map-view .leaflet-control-zoom a').first().waitFor({ timeout: 12000 });
      entry.geometry = await page.evaluate(({ box, intersection }) => {
        const b = eval('(' + box + ')'), intersect = eval('(' + intersection + ')');
        const view = b(document.querySelector('.ui-map-view'));
        const control = b(document.querySelector('.ui-map-view .leaflet-control-zoom'));
        const buttons = [...document.querySelectorAll('.ui-map-view .leaflet-control-zoom a')].map(el => ({ title: el.title, className: el.className, box: b(el) }));
        const filters = [...document.querySelectorAll('.ui-map-filter-frame > *:not(.ui-map-view), .ui-map-filter-card')].map(el => ({ className: el.className, box: b(el), intersection: intersect(control, b(el)) }));
        const toolbars = [...document.querySelectorAll('.ui-map-toolbar')].map(el => ({ box: b(el), intersection: intersect(control, b(el)) }));
        return { view, control, buttons, filters, toolbars, insideMap: control.x >= view.x && control.y >= view.y && control.right <= view.right && control.bottom <= view.bottom, overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth, wheelEnabled: document.querySelector('.ui-map-view')._leaflet_events?.mousewheel?.length ?? null };
      }, { box: box.toString(), intersection: intersection.toString() });
      await page.locator('.ui-map-view .leaflet-control-zoom a').first().focus();
      entry.focus = await page.locator('.ui-map-view .leaflet-control-zoom a').first().evaluate(el => ({ active: document.activeElement === el, outline: getComputedStyle(el).outline, outlineOffset: getComputedStyle(el).outlineOffset }));
      const zoom = page.locator('.ui-map-view .leaflet-control-zoom a');
      // Read the live component's map ref in this development build for exact zoom values.
      const mapState = () => page.evaluate(() => {
        const element = document.querySelector('.ui-map-view');
        let fiber = Object.entries(element).find(([key]) => key.startsWith('__reactFiber$'))?.[1];
        while (fiber && fiber.type?.name !== 'NetworkMap') fiber = fiber.return;
        const map = fiber?.memoizedState?.next?.memoizedState?.current;
        return map ? { zoom: map.getZoom(), minZoom: map.getMinZoom(), maxZoom: map.getMaxZoom(), scrollWheelZoom: map.scrollWheelZoom.enabled() } : null;
      });
      entry.mapBefore = await mapState();
      try { await zoom.first().click({ timeout: 4000 }); await page.waitForTimeout(400); entry.mapAfterIn = await mapState(); await zoom.last().click({ timeout: 4000 }); await page.waitForTimeout(400); entry.mapAfterOut = await mapState(); }
      catch (error) { entry.clickError = String(error).slice(0, 250); }
      if (entry.mapBefore) {
        entry.disabledBounds = await page.evaluate(() => {
          const element = document.querySelector('.ui-map-view');
          let fiber = Object.entries(element).find(([key]) => key.startsWith('__reactFiber$'))?.[1];
          while (fiber && fiber.type?.name !== 'NetworkMap') fiber = fiber.return;
          const map = fiber?.memoizedState?.next?.memoizedState?.current;
          const buttons = document.querySelectorAll('.ui-map-view .leaflet-control-zoom a');
          const original = map.getZoom();
          map.setZoom(map.getMinZoom(), { animate: false });
          const min = { zoom: map.getZoom(), outDisabled: buttons[1].classList.contains('leaflet-disabled'), box: [buttons[1].getBoundingClientRect().width, buttons[1].getBoundingClientRect().height] };
          map.setZoom(map.getMaxZoom(), { animate: false });
          const max = { zoom: map.getZoom(), inDisabled: buttons[0].classList.contains('leaflet-disabled'), box: [buttons[0].getBoundingClientRect().width, buttons[0].getBoundingClientRect().height] };
          map.setZoom(original, { animate: false });
          return { min, max };
        });
      }
      results.push(entry);
    } catch (error) { entry.error = String(error).slice(0, 300); entry.pageState = await page.evaluate(() => ({ url: location.href, title: document.title, text: document.body.innerText.slice(0, 220) })).catch(() => null); results.push(entry); }
    finally { await page.close(); }
  }
  await context.close();
}
await browser.close();
writeFileSync('docs/evidence/fix-networkmap-zoom-touch-20261211/verify-zoom.json', JSON.stringify(results, null, 2));
for (const e of results) console.log(JSON.stringify({ route: e.route, viewport: e.viewport, status: e.httpStatus, buttons: e.geometry?.buttons.map(b => [b.box.w, b.box.h]), intersections: [...(e.geometry?.filters ?? []), ...(e.geometry?.toolbars ?? [])].map(i => i.intersection), inside: e.geometry?.insideMap, overflow: e.geometry?.overflowX, focus: e.focus, zoom: [e.mapBefore, e.mapAfterIn, e.mapAfterOut], disabled: e.disabledBounds, error: e.error ?? e.clickError }));
