/* CDP Runtime.evaluate expression (or paste into Chrome DevTools Console). Read-only. */
(async () => {
  await document.fonts.ready;
  const target = { '/': '.workspace-queue-table', '/work/mine': 'table[class*="work-list-module"][class$="__table"]', '/po-tracking': '.po-table', '/buildings': '[data-ui-screen="buildings"] table' };
  const visible = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible' && !e.closest('[hidden],[inert]');
  const all = (owner, s) => [...owner.querySelectorAll(s)].filter(visible);
  const css = (e, p) => getComputedStyle(e)[p];
  const rect = e => { const {width, height} = e.getBoundingClientRect(); return {width, height}; };
  const by = (list, fn) => list.reduce((out, e) => { const k = fn(e); out[k] = (out[k] || 0) + 1; return out; }, {});
  const textNodes = (root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const matches = [];
    for (let n; (n = walker.nextNode());) {
      const e = n.parentElement;
      if (!n.data.trim() || !visible(e) || e.closest('script,style,svg,template,.sr-only,[aria-hidden="true"]')) continue;
      if (parseFloat(css(e, 'fontSize')) < 12) matches.push(e);
    }
    return by(matches, e => `${css(e, 'fontSize')} | ${e.tagName}.${String(e.className).replaceAll(' ', '.')}`);
  };
  const selector = target[location.pathname];
  const table = selector && all(document, selector)[0];
  const root = document.querySelector('#main-content, main') || document.body;
  const buttons = all(root, 'button, [role="button"], a.ui-button, a[class*="ui-button-"], a[class*="__primary"], a[class*="po-btn"]');
  const result = {
    path: location.pathname, viewport: {width: innerWidth, height: innerHeight, dpr: devicePixelRatio},
    theme: document.documentElement.dataset.theme ?? null,
    documentScrollWidth: document.documentElement.scrollWidth,
    buttonLikeCountByFontSize: by(buttons, e => css(e, 'fontSize')),
    smallTextNodesByFontAndClass: textNodes(root),
    table: table ? (() => {
      const th = all(table,'thead th'), td = all(table,'tbody td');
      const container = table.parentElement;
      return {
        selector, headerFonts: by(th, e => css(e, 'fontSize')), cellFonts: by(td, e => css(e, 'fontSize')),
        theadPosition: table.tHead ? css(table.tHead, 'position') : null,
        thPositions: by(th, e => `${css(e, 'position')} @ ${css(e, 'top')}`),
        scrollport: {className:container.className, overflowX: css(container,'overflowX'), overflowY: css(container,'overflowY'), clientWidth:container.clientWidth, clientHeight:container.clientHeight, scrollWidth:container.scrollWidth, scrollHeight:container.scrollHeight},
        rows: all(table,'tbody tr').map(e => ({...rect(e), buttonCount:all(e,'button,[role="button"]').length, lastCellButtons: e.cells.length ? all(e.cells[e.cells.length-1],'button,[role="button"]').map(b=>({fontSize:css(b,'fontSize'), ...rect(b)})):[]})),
      };
    })() : null,
  };
  return result;
})()
