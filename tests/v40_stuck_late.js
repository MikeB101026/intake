// Waited too long, the estimate, and "Needs a look" (owner, Dec 9 2026). Against Code.gs, auto-send off; the limits made
// short (a card's "waiting" after 1 s, the bar's red line after 2 s in the read line / 3 s on Check). (a) A box being read
// and one waiting behind it show "waiting 1 min" on their cards. (b) The reading strip says "about 2 min left": 2 boxes
// in the line × the average of the 2 recent reads (60 s each). (c) "Needs a look: 2" in the bar: the Check box and the
// Error box of today — not the held Check box, not the Ready ones, not the ones reading; a tap opens the "to check" chip.
// (d) The bar's red line names a box waiting past its limit; a tap opens that box. (e) QUICK CAM's top shows "Needs a
// look: 2"; a tap closes the camera and opens the "to check" chip.
'use strict';
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_stuck_late';
const row = seq => ({ customer: 'CUSTOMER ' + seq, tracking: '1Z00000000000060' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' });
const ERR = { status: 'error', readError: 'Reading failed. Tap Read again.', read: null, ok: false };
(async () => {
  let ok = true, why = '', T, open1;
  const fail = m => { ok = false; why += m + '; '; };
  const text = sel => T.t.ev(`(e => e && !e.hidden && !e.closest('[hidden]') ? e.textContent : '')(document.querySelector(${JSON.stringify(sel)}))`);
  const chip = () => T.t.ev(`(document.querySelector('#dayChips .active') || { dataset: {} }).dataset.statusFilter || ''`);
  try {
    T = await I.open();
    const gate = new Promise(r => { open1 = r; });
    T.ctl.hook = async op => { if (op === 'claude') await gate; };
    const now = Date.now(), held = { k: 'abcdef0123456789', why: ['Damaged'], txt: '', at: now, tap: now, by: 'this phone', also: [], due: 'hold' };
    await G.seed(T.t, [
      G.readyBox({ id: 'lata0001', seq: 1, ok: false, row: Object.assign(row(1), { weight: '' }) }),
      G.readyBox(Object.assign({ id: 'latb0001', seq: 2, row: row(2) }, ERR)),
      G.readyBox({ id: 'latc0001', seq: 3, ok: false, onHold: held, row: Object.assign(row(3), { weight: '' }) }),
      G.readyBox({ id: 'latd0001', seq: 4, row: row(4), read: { at: now - 300000, effort: 'medium', verify: { match: true, by: 'barcode' }, ms: { sort: 0, read: 60000, total: 60000 } } }),
      G.readyBox({ id: 'late0001', seq: 5, row: row(5), read: { at: now - 200000, effort: 'medium', verify: { match: true, by: 'barcode' }, ms: { sort: 0, read: 60000, total: 60000 } } }),
      G.readyBox(Object.assign({ id: 'latf0001', seq: 6, row: row(6) }, ERR)), G.readyBox(Object.assign({ id: 'latg0001', seq: 7, row: row(7) }, ERR))]);
    await T.t.ev('(() => { try { LATE_CARD = 1000; LATE_READ = 2000; LATE_CHECK = 3000; } catch (e) {} return 1; })()');
    await T.t.ev('queueRead("latf0001"), queueRead("latg0001"), 1');   // #6 reads (and hangs), #7 waits
    await T.t.page.waitForTimeout(2300);
    // (a)
    for (const id of ['latf0001', 'latg0001']) { const t = await T.t.ev(`(document.querySelector('[data-id="${id}"] .late') || {}).textContent || ''`); if (t !== 'waiting 1 min') fail(`(a) card ${id}: ` + JSON.stringify(t)); }
    const notLate = await T.t.ev(`(document.querySelector('[data-id="latd0001"] .late') || {}).textContent || ''`);
    if (notLate) fail('(a) a Ready card says ' + JSON.stringify(notLate));
    // (b)
    const est = await text('#barReadEst');
    if (est !== '· about 2 min left') fail('(b) the estimate: ' + JSON.stringify(est) + ' strip: ' + JSON.stringify(await text('#barRead')));
    // (c)
    const needs = await text('#barNeeds');
    if (needs !== 'Needs a look: 2') fail('(c) the bar: ' + JSON.stringify(needs));
    await T.t.page.click('#barNeeds'); await T.t.page.waitForTimeout(300);
    if (await chip() !== 'check') fail('(c) the chip after a tap: ' + JSON.stringify(await chip()));
    // (d)
    await T.t.page.waitForTimeout(2300);
    const late = await text('#barLate'), lid = await T.t.ev(`document.querySelector('#barLate').dataset.id`);
    if (!/^⚠ Box #\d+ (waiting|on Check) \d+ min( \(\+\d+ more\))? — tap to see$/.test(late) || !lid) fail('(d) the red line: ' + JSON.stringify(late));
    else {
      await T.t.ev('S.expanded.clear(), render(), 1');
      await T.t.page.click('#barLate'); await T.t.page.waitForTimeout(300);
      const opened = await T.t.ev(`S.expanded.has(${JSON.stringify(lid)}) && !!document.querySelector('[data-id="${lid}"] .detail')`);
      const seq = await T.t.ev(`S.boxes.get(${JSON.stringify(lid)}).seq`);
      if (!opened || !late.startsWith(`⚠ Box #${seq} `)) fail('(d) the tap did not open the box it names: ' + JSON.stringify({ late, lid, opened }));
    }
    // (e)
    await T.t.page.click('#camBtn');
    await L.waitFor(T.t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 10000);
    const cn = await text('#camNeeds');
    if (cn !== 'Needs a look: 2') fail('(e) the camera: ' + JSON.stringify(cn));
    else {
      await T.t.ev('statusFilter = "", render(), 1');
      await T.t.page.click('#camNeeds');
      await L.waitFor(T.t, 'document.querySelector("#cam").hidden', 10000).catch(() => {});
      await T.t.page.waitForTimeout(300);
      if (!(await T.t.ev('document.querySelector("#cam").hidden')) || await chip() !== 'check') fail('(e) after the tap: ' + JSON.stringify({ cam: await T.t.ev('document.querySelector("#cam").hidden'), chip: await chip() }));
    }
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (open1) open1(); if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
