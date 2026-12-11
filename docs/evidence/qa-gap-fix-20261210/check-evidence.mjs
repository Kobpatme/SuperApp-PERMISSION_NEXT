import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL(file, import.meta.url));
for (const phase of ['before', 'after']) {
  const rows = JSON.parse(read(`${phase}.json`));
  assert.deepEqual(rows.map(row => `${row.route} ${row.viewport}`), [
    '/guarantees 1440x900', '/buildings 1440x900', '/work 1440x900', '/guarantees 390x844',
  ]);
  for (const r of rows) {
    const mobile = r.viewport === '390x844';
    const actionsGap = mobile && phase === 'before' ? 4 : 8;
    assert.ok(r.overflow <= 1);
    assert.equal(r.errors.length, 0);
    assert.equal(r.header.computedGap, `${actionsGap}px`);
    assert.deepEqual(r.header.gaps, Array(2).fill(actionsGap));
    assert.equal(r.header.actions.length, 3);
    assert.equal(r.header.search.length, 1);
    assert.ok(r.header.allControls.every(b => b.height >= 44 && b.inViewport && b.centerReceivesPointer));
    if (r.route === '/guarantees') {
      assert.equal(r.nav.buttons.length, 5);
      assert.deepEqual(r.nav.gaps, Array(4).fill(phase === 'before' ? 4 : 8));
      console.log(phase, r.viewport, 'nav #1 right / #2 left:', r.nav.buttons[0].right, r.nav.buttons[1].left,
        '| nav scroll/client:', r.nav.scrollWidth, r.nav.clientWidth,
        '| notify right / theme left:', r.header.actions[0].right, r.header.actions[1].left);
    }
    if (mobile) {
      assert.equal(r.mobileTrialClicks.length, 4);
      assert.ok(r.mobileTrialClicks.every(c => c.actionable));
      assert.ok(r.header.allControls.every(b => b.width >= 44));
    }
  }
  for (const group of ['nav', 'actions']) {
    for (const width of [390, 1440]) {
      const name = `${phase}-${group}-${width}.png`;
      const png = read(name);
      assert.equal(png.toString('ascii', 1, 4), 'PNG');
      console.log(name, `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
    }
  }
}
