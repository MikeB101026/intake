// Review of b08cb8a (Dec 8 2026): yesterday a worker held a box that still waits on Check (no weight), not in the sheet.
// Today is on screen. The bar's holds tap may no longer open another day (owner, Dec 8 2026), so today's bar must not
// offer a tap that does nothing ("1 hold not in the sheet yet — tap to try again", the day never named): it shows the
// grey note naming yesterday, which can't be tapped. On yesterday (day list) the bar's holds tap opens the box.
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_bar_other_day_hold';
const box = (id, seq, o = {}) => G.readyBox(Object.assign({ id, seq }, o, { row: Object.assign({ customer: 'CUSTOMER ' + seq, tracking: '1Z00000000000020' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' }, o.row || {}) }));
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const y = G.daysAgo(1);
    await G.seed(T.t, [box('checkc01', 3, { day: y, ok: false, row: { weight: '' } })]);
    await H.idle(T);
    await T.t.ev(`(S.day = ${JSON.stringify(y)}, render(), 1)`);
    await H.holdTap(T, 'checkc01');
    if (!(await T.t.ev(`isOnHold(S.boxes.get('checkc01')) && holdsWaiting().some(b => b.id === 'checkc01')`))) throw new Error('setup: the box is not a hold waiting');
    await T.t.ev("(S.expanded.clear(), S.day = TODAY(), statusFilter = '', render(), 1)");
    await T.t.page.waitForTimeout(300);
    const bar = () => T.t.ev(`JSON.stringify({ text: document.querySelector('#sendBtn').textContent.trim(), mode: document.querySelector('#sendBtn').dataset.mode, off: document.querySelector('#sendBtn').disabled, note: document.querySelector('#sendBtn').classList.contains('note') })`).then(JSON.parse);
    const b0 = await bar();
    if (b0.mode !== '' || !b0.off || !b0.note || !/^1 (box|hold) of .+ not in the sheet/.test(b0.text)) fail('today: ' + JSON.stringify(b0));
    await T.t.page.click('#sendBtn', { force: true, timeout: 2000 }).catch(() => {});
    await T.t.page.waitForTimeout(300);
    if (await T.t.ev('S.day') !== G.today()) fail('a tap on the note moved the day: ' + await T.t.ev('S.day'));
    await T.t.page.selectOption('#daySel', y); await T.t.page.waitForTimeout(300);
    const b1 = await bar();
    if (b1.mode !== 'holds' || b1.text !== '1 hold not in the sheet yet — tap to see') fail('on its day: ' + JSON.stringify(b1));
    else {
      await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(300);
      if (!(await T.t.ev(`S.expanded.has('checkc01') && !!document.querySelector('[data-id="checkc01"]')`))) fail('the holds tap did not open the box on its day');
    }
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
