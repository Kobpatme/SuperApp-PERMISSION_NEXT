(() => {
  const parse = value => {
    const match = value.match(/^(rgba?|color\(srgb)\(?\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?/);
    if (!match) return null;
    const scale = match[1] === 'color(srgb' ? 255 : 1;
    return [Number(match[2])*scale, Number(match[3])*scale, Number(match[4])*scale, match[5] === undefined ? 1 : Number(match[5])];
  };
  const blend = (front, back) => front.slice(0,3).map((v,i) => v*front[3]+back[i]*(1-front[3]));
  const background = element => {
    const chain = [];
    let layers = [];
    for (let node=element;node;node=node.parentElement) {
      const raw=getComputedStyle(node).backgroundColor;
      const rgba=parse(raw);
      if (rgba && rgba[3] > 0) {layers.push(rgba);chain.push({node:node.tagName.toLowerCase()+(node.className && typeof node.className==='string' ? '.'+node.className.trim().split(/\s+/).slice(0,2).join('.') : ''),color:raw});}
    }
    let resolved=[255,255,255];
    for (const layer of layers.reverse()) resolved=blend(layer,resolved);
    return {rgb:resolved.map(Math.round),chain};
  };
  const luminance = rgb => rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((v,x,i)=>v+x*[.2126,.7152,.0722][i],0);
  const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
  const results=[];
  for (const element of document.querySelectorAll('body *')) {
    if (!Array.from(element.childNodes).some(n=>n.nodeType===Node.TEXT_NODE && n.textContent.trim())) continue;
    const style=getComputedStyle(element), rect=element.getBoundingClientRect();
    if (style.display==='none'||style.visibility!=='visible'||Number(style.opacity)===0||rect.width===0||rect.height===0||rect.bottom<=0||rect.top>=innerHeight||rect.right<=0||rect.left>=innerWidth) continue;
    if (element.closest('[inert],[aria-hidden="true"]')) continue;
    const foreground=parse(style.color);if (!foreground) continue;
    const bg=background(element),fg=blend(foreground,[...bg.rgb,1]);
    const measured=ratio(fg,bg.rgb),large=parseFloat(style.fontSize)>=24 || (parseFloat(style.fontSize)>=18.66 && parseInt(style.fontWeight)>=700);
    results.push({tag:element.tagName.toLowerCase(),selector:element.className && typeof element.className==='string' ? '.'+element.className.trim().split(/\s+/).slice(0,2).join('.') : element.tagName.toLowerCase(),text:element.textContent.trim().slice(0,65),color:style.color,background:bg.rgb,chain:bg.chain,fontSize:style.fontSize,ratio:Number(measured.toFixed(3)),required:large?3:4.5,fail:measured<(large?3:4.5)});
  }
  return {url:location.pathname,theme:document.documentElement.dataset.theme,checked:results.length,failures:results.filter(x=>x.fail),samples:results.filter(x=>/sidebar-(?:child-)?link|skip-link|account-trigger|avatar-name|topbar|module-tab|dashboard-action/.test(x.selector)).slice(0,80)};
})()