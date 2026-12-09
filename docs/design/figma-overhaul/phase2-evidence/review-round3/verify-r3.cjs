const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const d=require('./live-measurements.json');
assert.deepEqual(d.errors,[]);assert.equal(Object.keys(d.cases).length,8);
for(const a of Object.values(d.assets))assert(a.status===200&&a.match&&a.http===a.disk);
for(const [a,v] of Object.entries(d.assets))console.log(`${path.basename(a)} ${v.http}`);
const min=m=>m.controls.length?[0,1].map(i=>Math.min(...m.controls.map(c=>c.box[i]))).join('×'):'—';
const count=p=>[p.flat().filter(Boolean).length,p.flat().length].join('/');
function image(f,w,h){const b=fs.readFileSync(path.join(__dirname,f));assert.equal(b.subarray(1,4).toString(),'PNG');assert.deepEqual([b.readUInt32BE(16),b.readUInt32BE(20)],[w,h]);}
let images=0;
for(const [k,{mine:m,new:n}] of Object.entries(d.cases)){
 const [w,t]=k.split('-');assert.equal(m.theme,t);assert.equal(n.theme,t);assert.equal(m.visibility,'visible');assert(m.sameDocument&&n.sameDocument);assert.equal(n.details.field,n.details.grid);assert.equal(n.details.input,n.details.grid);
 for(const f of [m.file,n.file,...(m.cardFile?[m.cardFile]:[])]){image(f,...m.viewport);images++;}
 if(+w<=375)assert(m.openedDrawer&&n.openedDrawer);
 assert(m.checks.every(c=>c.box.join('×')==='44×44'));
 console.log(`${k} check=${m.checks.length}@${m.checks[0].box.join('×')} checkHits=${count(m.rowHitsAfterScroll)} header=${JSON.stringify(m.checks[0])} overflow(l/f)=${m.overflow}/${n.overflow} textLengths=${m.rows[0].cells.map(c=>c.textLength).join(',')}`);
}
for(const [w,m] of Object.entries(d.railBoundaries)){
 const hits=m.controlHitsAfterScroll||[], spans=[...new Set(hits.map(h=>h.span.join('×')))];
 console.log(`rail ${w}: ${m.sidebar.join('×')}, DOM boxes=${m.controls.length}, min=${min(m)}, active=${hits.length}, spans=${spans.join('/')||'—'}, drawer=${m.drawerHit?.span.join('×')||'—'}, selectAll=${m.selectAllHit?.span.join('×')||'—'}`);
 if(m.selectAllHit&&m.selectAllHit.span.some(x=>x<44))console.log(` selectAll obstruction: ${m.selectAllHit.corners.join('/')}`);
}
assert.equal(images,20);for(const w of [899,900,901,960])assert.equal(d.boundary[w].outer,w);
console.log(`Verified ${images} PNG dimensions, 8 same-document pairs, SHA-256 equality, exact natural outer widths and detailed evidence structure.`);
