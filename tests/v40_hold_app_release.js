// SPEC-HOLD 7.3 A3 (3.5): "Release hold" needs a second tap, 0.6 s to 4 s after the first. The first tap only turns the
// button into "Tap again to release"; a quick double tap does nothing; after 4 s it reads "Release hold" again. Two taps
// 0.7 s apart send one release by the hold's key: the row gets the office's color back (C #fff2cc) and no fill elsewhere,
// the note a RELEASED line; the card is no longer red and Hold box is back in MORE. Release hold has a look of its own:
// a dashed border, and a background no other card button has.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_hold_app_release';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'relbox01', row: { customer: 'ACME', tracking: '1Z0000000000000R11', weight: '4', contents: 'DESK (1 TOTAL)' } }]);
    const R = r.relbox01;
    T.sh.paint(R, 3, 3, '#fff2cc');
    await H.holdTap(T, 'relbox01', { why: ['Opened/customs'] });
    if (!H.allRed(T.sh, R)) throw new Error('setup: hold');
    const s = await I.st(T.t, 'relbox01'), k = (await H.app(T.t, 'relbox01')).onHold.k;
    const label = async () => (await H.app(T.t, 'relbox01')).card.release;
    // first tap
    let from = I.mark(T);
    await T.t.page.click('[data-id="relbox01"] [data-act="release"]');
    await T.t.page.waitForTimeout(150);
    if (await label() !== 'Tap again to release') fail('first tap: ' + await label());
    // a double tap
    await T.t.page.waitForTimeout(50);
    await T.t.page.click('[data-id="relbox01"] [data-act="release"]');
    await T.t.page.waitForTimeout(300);
    if (H.holdOps(T, from).length || await label() !== 'Tap again to release') fail('a double tap: ' + H.holdOps(T, from).length + ' / ' + await label());
    // after 4 s
    await T.t.page.waitForTimeout(4200);
    if (await label() !== 'Release hold' || H.holdOps(T, from).length) fail('after 4 s: ' + await label());
    // two taps 0.7 s apart
    from = I.mark(T);
    await H.releaseTap(T, 'relbox01');
    const ops = H.holdOps(T, from);
    if (ops.length !== 1 || ops[0].mode !== 'release' || ops[0].key !== k || JSON.stringify(ops[0].expect) !== JSON.stringify(s.acc)) fail('release requests: ' + JSON.stringify(ops).slice(0, 300));
    const bg = H.bgs(T.sh, R);
    if (bg[2] !== '#fff2cc' || bg.some((c, i) => i !== 2 && c !== '#ffffff')) fail('row after release: ' + JSON.stringify([...new Set(bg)]));
    if (!/\nRELEASED [^\n]+ · main code$/.test(H.noteAt(T.sh, R))) fail('note: ' + JSON.stringify(H.noteAt(T.sh, R)));
    const c = await H.app(T.t, 'relbox01');
    if (c.held || c.onHold || /\bonhold\b/.test(c.card.cls) || c.card.panel) fail('card after release: ' + JSON.stringify(c.onHold) + ' ' + c.card.cls);
    if (!c.card.more.includes('Hold box')) fail('Hold box not back in MORE: ' + JSON.stringify(c.card.more));
    const n = await H.notice(T.t);
    if (!n.startsWith(`✓ Box #1 released. Row ${R} is back to its colors.`)) fail('notice: ' + n);
    // the look: hold it again and compare Release with every other card button
    await H.holdTap(T, 'relbox01', { why: ['Damaged'] });
    const look = await T.t.page.evaluate(() => {
      const st = e => { const s = getComputedStyle(e); return { bg: s.backgroundColor, border: s.borderTopStyle, act: e.dataset.act }; };
      const rel = document.querySelector('[data-id="relbox01"] [data-act="release"]');
      const others = [...document.querySelectorAll('#boxes .card .btn')].filter(e => e !== rel && e.dataset.act !== 'release' && getComputedStyle(e).display !== 'none').map(st);
      return { rel: rel && st(rel), others };
    });
    if (!look.rel || look.rel.border !== 'dashed') fail('Release border: ' + JSON.stringify(look.rel));
    else for (const o of look.others) if (o.bg === look.rel.bg) fail(`Release has the background of ${o.act}`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
