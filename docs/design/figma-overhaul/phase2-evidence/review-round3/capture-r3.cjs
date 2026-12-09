// Authorized read-only UX capture, local Chrome. No form login or submits.
const {chromium}=require('playwright');
const fs=require('node:fs'), path=require('node:path'), {createHash}=require('node:crypto');
const origin='http://127.0.0.1:3419', root=path.resolve(__dirname,'../../../../..');
const out=(n)=>path.join(__dirname,n), read=(n)=>fs.readFileSync(path.join(root,n));
const hash=b=>createHash('sha256').update(b).digest('hex');
const mine='/work/mine', add='/work/new', table='[data-work-mine-prototype] table', form='.work-create-page-form';
const src=['src/components/work-create-form.tsx','src/features/work/screens/work-list.module.css','src/styles/shell.css','src/styles/work.css'];
const buildId=()=>read('.next/BUILD_ID').toString().trim();
const fingerprints=()=>Object.fromEntries(src.map(f=>[f,{mtime:fs.statSync(path.join(root,f)).mtime.toISOString(),sha256:hash(read(f))}]));
const data={origin,capturedAt:new Date().toISOString(),buildId:buildId(),sources:fingerprints(),routes:{},assets:{},cases:{},boundary:{},errors:[]};
function flush(){fs.writeFileSync(out('live-measurements.json'),JSON.stringify(data,null,2)+'\n');}
async function settle(p){await p.bringToFront();await p.waitForFunction(()=>document.visibilityState==='visible');await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});}
async function nav(p,url,theme){
 const res=await p.goto(origin+'/po-tracking',{waitUntil:'domcontentloaded'});
 if(res?.status()!==200||new URL(p.url()).pathname!=='/po-tracking')throw Error(`PO entry: ${res?.status()} ${new URL(p.url()).pathname}`);
 await p.locator('[data-app-shell][data-shell-ready="true"]').waitFor();await settle(p);
 if(await p.evaluate(()=>document.documentElement.dataset.theme)!==theme){await p.locator('.workspace-theme-toggle').click();await p.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);}
 await p.evaluate(()=>{window.__fgReviewSameDocument=true;});
 const drawer=p.getByRole('button',{name:'เปิดเมนูนำทาง'}), opened=await drawer.isVisible();
 if(opened)await drawer.click();
 const menu=opened?p.getByRole('dialog'):p.locator('[data-shell-sidebar]'), link=menu.locator(`a[href="${url}"]`);
 if(!await link.isVisible())await menu.locator('button[aria-controls$="-work"]').click();
 await link.click();await p.waitForURL(origin+url);await p.locator(url===mine?`${table} tbody tr`:form).first().waitFor();await settle(p);
 const sameDocument=await p.evaluate(()=>window.__fgReviewSameDocument===true);
 if(!sameDocument)throw Error(`Client navigation failed for ${url}`);
 return {sameDocument,openedDrawer:opened};
}
async function cssom(p){return p.evaluate(()=>[...document.styleSheets].filter(s=>s.href).map(s=>{
 const markers=[];const visit=(rs)=>{for(const r of rs){const raw=r.cssText, t=raw.replace(/[\s"']/g,''), sel=(r.selectorText||'').replace(/[\s"']/g,'');
 const put=(name,rule=raw)=>markers.push({name,rule});
 if(sel.includes('data-work-mine-prototype')&&sel.includes('input[type=checkbox]')&&r.style.width==='44px'&&r.style.height==='44px')put('checkbox44');
 if(sel.startsWith('[data-shell-sidebar]:is(a,button)')&&t.includes('min-width:var(--size-control-touch)')&&t.includes('min-height:var(--size-control-touch)'))put('sidebarTouch');
 if(r.style?.getPropertyValue('--size-control-touch').trim()==='44px')put('touchToken','--size-control-touch:44px');
 if(t.startsWith('@media(min-width:900px)and(max-width:1439px)')&&t.includes('--app-sidebar-width'))put('rail');
 if(sel==='.work-create-page-form'&&t.includes('960px')&&t.includes('container-type:inline-size'))put('capAndContainer');
 if(t.startsWith('@container')&&t.includes('.work-create-page-form')&&t.includes('.ui-form-grid'))put('formQuery');
 if(r.cssRules)visit(r.cssRules);
 }};visit(s.cssRules);return {asset:new URL(s.href).pathname,rules:s.cssRules.length,markers};
}));}
async function asset(a){if(data.assets[a])return; if(!/^\/_next\/static\/chunks\/[\w.-]+\.css$/.test(a))throw Error('Unexpected CSS URL');
 const res=await fetch(origin+a,{redirect:'error'}), http=hash(Buffer.from(await res.arrayBuffer())), disk=hash(read(a.replace('/_next/','.next/')));
 data.assets[a]={status:res.status,http,disk,match:res.ok&&http===disk};
 if(!data.assets[a].match)throw Error(`Asset mismatch ${a}`);
}
async function measureList(p){return p.evaluate(sel=>{
 const t=document.querySelector(sel), side=document.querySelector('[data-shell-sidebar]'), toggle=document.querySelector('button[aria-label="เปิดเมนูนำทาง"]');
 const round=x=>Math.round(x*100)/100, box=n=>{const b=n?.getBoundingClientRect();return b?[round(b.width),round(b.height)]:null;};
 const hit=n=>{const b=n.getBoundingClientRect(), at=(x,y)=>n.contains(document.elementFromPoint(x,y));
 return {box:box(n),disabled:n.matches(':disabled'),points:[[2,2],[b.width-2,2],[b.width/2,b.height/2],[2,b.height-2],[b.width-2,b.height-2]].map(([x,y])=>{const X=b.left+x,Y=b.top+y;return X>=0&&Y>=0&&X<innerWidth&&Y<innerHeight?at(X,Y):null;})};};
 const checks=[...t.querySelectorAll('input[type=checkbox]')].filter(n=>n.getBoundingClientRect().width>0).map((n,i)=>({i,...hit(n)}));
 const controls=[...side.querySelectorAll('a,button')].filter(n=>n.getBoundingClientRect().width>0).map((n,i)=>({i,...hit(n)}));
 return {theme:document.documentElement.dataset.theme,viewport:[innerWidth,innerHeight],visibility:document.visibilityState,header:box(t.tHead),rows:[...t.tBodies[0].rows].map(r=>({box:box(r),display:getComputedStyle(r).display,cells:[...r.cells].map(c=>({box:box(c),textLength:c.innerText.trim().length}))})),checks,sidebar:box(side),controls,drawer:toggle?hit(toggle):null,overflow:document.documentElement.scrollWidth-innerWidth};
},table);}
async function measureForm(p){return p.evaluate(sel=>{
 const f=document.querySelector(sel), st=getComputedStyle(f), r=n=>n.getBoundingClientRect(), w=f.getBoundingClientRect().width;
 const d=f.querySelector('#work-jobs'), g=d.closest('.ui-form-grid'), field=[...g.children].find(n=>n.contains(d));
 return {theme:document.documentElement.dataset.theme,viewport:[innerWidth,innerHeight],outer:w,content:w-['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((x,k)=>x+parseFloat(st[k]),0),containerType:st.containerType,grids:[...f.querySelectorAll('.ui-form-grid')].map(n=>({width:r(n).width,tracks:getComputedStyle(n).gridTemplateColumns.trim().split(/\s+/)})),details:{field:r(field).width,input:r(d).width,grid:r(g).width,column:getComputedStyle(field).gridColumn},overflow:document.documentElement.scrollWidth-innerWidth};
},form);}
async function snap(p,n){await p.screenshot({path:out(n),animations:'disabled',style:`[data-shell-header] [data-account], [data-shell-header] [class*="account"], .sidebar-scope, [class*="_scope"], [data-work-mine-prototype] tbody td:not(:first-child) > * {visibility:hidden !important;} .work-create-page-form select {color:transparent !important;text-shadow:none !important;}`});}
async function exact(p,aim){let lo=960,hi=1440;while(lo<=hi){const w=(lo+hi)>>1;await p.setViewportSize({width:w,height:1100});await settle(p);const m=await measureForm(p);if(m.outer===aim)return m;if(m.outer<aim)lo=w+1;else hi=w-1;}throw Error(`Natural outer width not found: ${aim}`);}
async function measureHit(el){
 await el.scrollIntoViewIfNeeded();return el.evaluate(n=>{
 const b=n.getBoundingClientRect(), hit=(x,y)=>n.contains(document.elementFromPoint(b.left+x,b.top+y));
 const axis=(size,fn)=>Array.from({length:Math.floor(size)},(_,i)=>fn(i+0.5)).filter(Boolean).length;
 const sample=(x,y)=>{const e=document.elementFromPoint(b.left+x,b.top+y);return n.contains(e)?'self':e?.tagName+(e?.classList.length?'.'+e.classList[0]:'');};
 return {tag:n.tagName,kind:n.classList[0]||null,span:[axis(b.width,x=>hit(x,b.height/2)),axis(b.height,y=>hit(b.width/2,y))],rect:[b.width,b.height],center:hit(b.width/2,b.height/2),corners:[[2,2],[b.width-2,2],[2,b.height-2],[b.width-2,b.height-2]].map(([x,y])=>sample(x,y))};
 });
}
(async()=>{
 const token=process.env.FG_TOKEN;if(!token)throw Error('FG_TOKEN required');
 const health=await fetch(origin+'/api/health');data.health=(await health.json()).build;
 if(data.health.branch!=='wt/t_28b631ac'||Object.values(data.sources).some(f=>Date.parse(f.mtime)>=Date.parse(data.health.builtAt))||data.buildId!=='iv8Y6UB3sXU4CACV_2qmm')throw Error('Build fingerprint failed');
 const browser=await chromium.launch({channel:'chrome',headless:true});data.browser=browser.version();
 try{
 const c=await browser.newContext({viewport:{width:1440,height:1100},colorScheme:'light',reducedMotion:'reduce',deviceScaleFactor:1});
 await c.addCookies([{name:'pn_session',value:token,url:origin,httpOnly:true,sameSite:'Lax'}]);
 const p=await c.newPage();p.setDefaultTimeout(12000);
 for(const url of [mine,add]){
 const a=await p.request.get(origin+url,{maxRedirects:0});const location=a.headers().location;
 data.routes[url]={status:a.status(),redirect:location?new URL(location,origin).pathname+new URL(location,origin).search:null};
 flush();if(a.status()!==200)throw Error(`${url}: ${a.status()} ${data.routes[url].redirect}`);
 const html=await a.text(), links=[...html.matchAll(/<link\b[^>]*\bhref="(\/_next\/static\/chunks\/[\w.-]+\.css)"[^>]*>/g)].map(m=>m[1]);
 if(!links.length)throw Error('No CSS in Work HTML');data.routes[url].htmlCss=[...new Set(links)];
 for(const l of data.routes[url].htmlCss)await asset(l);
 data.routes[url].nav=await nav(p,url,'light');data.routes[url].cssom=await cssom(p);
 for(const s of data.routes[url].cssom)await asset(s.asset);
 console.log(`${url} HTTP 200, same-document, CSS HTML/OM ${links.length}/${data.routes[url].cssom.length}`);flush();
 }
 const marks=new Set(Object.values(data.routes).flatMap(r=>r.cssom.flatMap(s=>s.markers.map(m=>m.name))));
 if(!['checkbox44','sidebarTouch','touchToken','rail','capAndContainer','formQuery'].every(x=>marks.has(x)))throw Error('CSSOM signature missing');
 // 901px is the shipped functional marker, not a literal 900px match. Measure actual behavior separately.
 for(const theme of ['light','dark'])for(const w of [1440,1024,375,320]){
 const key=`${w}-${theme}`, height=w>=1024?1100:812;await p.setViewportSize({width:w,height});data.cases[key]={};
 for(const url of [mine,add]){
 const n=await nav(p,url,theme);if(w<=375&&!n.openedDrawer)throw Error(`Drawer not used at ${w}`);
 const type=url===mine?'mine':'new', file=`${type}-${key}.png`;
 const m=url===mine?await measureList(p):await measureForm(p);
 if(m.theme!==theme)throw Error(`Theme mismatch ${key}`);
 if(url===mine){const hit=[];for(const el of await p.locator(`${table} tbody input[type=checkbox]`).all()){
 await el.scrollIntoViewIfNeeded();hit.push(await el.evaluate(n=>{const b=n.getBoundingClientRect();return [[2,2],[b.width-2,2],[b.width/2,b.height/2],[2,b.height-2],[b.width-2,b.height-2]].map(([x,y])=>document.elementFromPoint(b.left+x,b.top+y)===n);}));}
 m.rowHitsAfterScroll=hit;await p.evaluate(()=>{window.scrollTo(0,0);const main=document.querySelector('main');if(main)main.scrollTop=0;const pane=document.querySelector('[data-work-mine-prototype] table')?.parentElement;if(pane)pane.scrollTop=0;});await settle(p);
 }
 await snap(p,file);data.cases[key][type]={...n,...m,file};
 if(url===mine&&w<=375){
 const card=p.locator(`${table} tbody tr`).first();
 await card.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));await settle(p);
 const cardFile=`card-${key}.png`;await snap(p,cardFile);data.cases[key][type].cardFile=cardFile;
 }
 flush();
 }
 console.log(`${key}: rows ${data.cases[key].mine.rows.map(r=>r.box[1])}; form ${data.cases[key].new.outer}/${data.cases[key].new.content} tracks ${data.cases[key].new.grids.map(g=>g.tracks.length)}`);
 }
 await p.setViewportSize({width:1440,height:1100});await nav(p,add,'light');
 for(const w of [899,900,901,941,942,943,944,960]){const m=await exact(p,w);data.boundary[w]=m;console.log(`outer ${w}: content ${m.content}, viewport ${m.viewport[0]}, tracks ${m.grids.map(g=>g.tracks.length)}, details ${m.details.field}/${m.details.grid}`);flush();}
 await nav(p,mine,'light');data.railBoundaries={};
 for(const w of [899,900,901,1439]){await p.setViewportSize({width:w,height:1100});await settle(p);data.railBoundaries[w]=await measureList(p);}
 for(const w of [320,375,900,901,1024,1439,1440]){
 await p.setViewportSize({width:w,height:1100});await settle(p);
 data.railBoundaries[w]??=await measureList(p);
 const targets=await p.locator('[data-shell-sidebar] :is(a,button):visible').all();
 const hits=[];for(const el of targets)hits.push(await measureHit(el));
 data.railBoundaries[w].controlHitsAfterScroll=hits;
 const selectAll=p.locator(`${table} thead input[type=checkbox]`), toggle=p.getByRole('button',{name:'เปิดเมนูนำทาง'});
 data.railBoundaries[w].selectAllHit=await selectAll.isVisible()?await measureHit(selectAll):null;
 data.railBoundaries[w].drawerHit=await toggle.isVisible()?await measureHit(toggle):null;
 }
 if(data.buildId!==buildId()||JSON.stringify(data.sources)!==JSON.stringify(fingerprints()))throw Error('Disk changed during capture');
 console.log(`Captured ${Object.keys(data.cases).length} pairs; ${Object.keys(data.assets).length} assets; CSSOM signatures ${[...marks].join(', ')}`);flush();
 }finally{await browser.close();}
})().catch(e=>{data.errors.push(e.message);flush();console.error(e.message);process.exitCode=1;});
