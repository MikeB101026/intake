// Owner, Dec 8 2026: the red messages are "a flag that follows the user". A long day (25 cards), a red message, and the
// worker scrolls far down the list: the message is still on the screen (inside the sticky header, above the bottom bar,
// not covered), at 360 and 412 px. The flag never takes over the screen: 25 red messages keep it to about 30% of the
// screen's height (it scrolls inside; review, Dec 8 2026: a third was too much on a phone), and the page never scrolls
// sideways.
// Before: the notice was a box at the top of the page and scrolled away with it.
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_ui_flag_follows';
(async () => {
  let ok = true, why = '', t;
  const fail = s => { ok = false; why += ' ' + s; };
  const MSG = 'Box #3 may already be in the sheet. It is at row 41. Then tap Send.';
  try {
    t = await G.begin({});
    await t.page.route('https://script.google.com/**', r => r.abort());    // never the live backend (the app's default address)
    await G.setLs(t, { autoSend: '0' });                                     // the cards wait on the list (nothing goes in by itself)
    const list = Array.from({ length: 25 }, (_, i) => G.readyBox({ id: 'flagbox' + String(i).padStart(2, '0'), seq: i + 1, row: { customer: 'CUSTOMER ' + (i + 1), tracking: 'TBA5555555' + String(10000 + i) } }));
    await G.seed(t, list);
    if (await t.ev(`document.querySelectorAll('#boxes > .card').length`) !== 25) throw new Error('setup: ' + (await t.ev(`document.querySelectorAll('#boxes > .card').length`)) + ' cards');
    for (const [w, h] of [[360, 740], [412, 915]]) {
      await t.page.setViewportSize({ width: w, height: h });
      await t.ev(`(typeof FLAG === 'object' && (FLAG.errs = []), notice(null), window.scrollTo(0, 0), 1)`);
      await t.ev(`(notice(${JSON.stringify(MSG)}, true), 1)`);
      await t.page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
      await t.page.waitForTimeout(200);
      const v = await t.page.evaluate(() => {
        const n = document.querySelector('#notice'), r = n.getBoundingClientRect(), bar = document.querySelector('.bar').getBoundingClientRect().top;
        const at = document.elementFromPoint(r.left + 8, r.top + Math.min(8, r.height / 2));
        return { scrollY: Math.round(scrollY), top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), bar: Math.round(bar), covered: !(at && n.contains(at)), text: n.hidden ? '' : n.textContent.replace(/Dismiss$/, '') };
      });
      if (v.scrollY < 1500) throw new Error(`setup ${w}: the list is only ${v.scrollY} px long`);
      if (v.text !== MSG) fail(`(${w}) the message is ${JSON.stringify(v.text)};`);
      if (!(v.h > 0 && v.top >= 0 && v.bottom <= v.bar)) fail(`(${w}) ${v.scrollY} px down the list the red message is at y ${v.top}–${v.bottom}, off the screen (it shows 0–${v.bar} above the bar);`);
      else if (v.covered) fail(`(${w}) the red message is covered at y ${v.top};`);
      if (!(await t.ev(`!!document.querySelector('#flag')`))) { fail(`(${w}) no flag;`); continue; }
      // 25 red messages: the flag keeps to about 30% of the screen and scrolls inside; nothing sideways
      await t.ev(`(Array.from({ length: 25 }, (_, i) => notice('Row ' + (100 + i) + ' changed in the sheet since it was shown. Nothing was changed — check the rows again.', true)), 1)`);
      const m = await t.page.evaluate(() => ({ flag: Math.round(document.querySelector('#flag').getBoundingClientRect().height), inner: document.querySelector('#flag').scrollHeight, top: Math.round(document.querySelector('.top').getBoundingClientRect().bottom), vh: innerHeight, wide: document.scrollingElement.scrollWidth - innerWidth }));
      if (m.flag > m.vh * 0.31 || m.inner <= m.flag) fail(`(${w}) with 25 red messages the flag is ${m.flag} px of ${m.vh} (inside ${m.inner});`);
      if (m.wide > 0) fail(`(${w}) the page scrolls sideways by ${m.wide} px;`);
      const tog = await t.page.evaluate(() => { const r = document.querySelector('#flagToggle').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
      if (!tog) fail(`(${w}) the flag's head strip is off the screen;`);
    }
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
