// RED (ui lens, round 8, low): what the app answers to a new card button must be shown where the operator is looking.
//   Ten boxes of today; the oldest (the last card of the list) lost its row: its cells were cut and pasted lower by
//   hand. The operator scrolls down to its card, opens [Attach to a row…] and gets the list of rows with no box code.
//   Meanwhile the office fixes the weight in that row. The operator taps the row in the list and confirms. The backend
//   refuses (the row no longer holds what was shown), and the app has the right words for it (SPEC-8 3.10, claim
//   refusals — NOT_EXACT: "Row {N} changed in the sheet since it was shown. Nothing was attached — open the list again.").
//   Expected: that sentence is on the screen (between the header and the bottom bar), so the operator knows why
//   nothing happened and what to do.
// Today: the sentence goes into the notice box at the very top of the page, far above the card the operator is on
// (off the screen); the list stays open as it was. On the screen nothing changes at all: the button looks dead. The
// same holds for every answer of the new buttons that is only a notice: [Keep row N] refused, [Not this box] refused,
// [Already in the sheet: attach…] in WAIT mode, the MOVED notice.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_refusal_unseen';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t, sh = T.sh, specs = [{ id: 'gonebox1', row: { customer: 'GONE ONE', tracking: 'DELIVERED BY GAMMA', weight: '8', contents: 'MUG (1 TOTAL)' } }];
    for (let i = 0; i < 9; i++) specs.push({ id: 'okbox' + i + 'aaa', row: { customer: 'OK CUSTOMER ' + i, tracking: 'TBA91919191' + String(1000 + i), weight: '4', contents: 'SHOE (1 TOTAL)' } });
    const r = await I.sendBoxes(T, specs, { holdPhotos: true });
    await I.hold(T, true);
    const to = Math.max(...Object.values(r)) + 3;
    sh.cutCells(r.gonebox1, to, 1, 8);                 // A:H cut and pasted lower by hand: its code stays on the emptied row
    await I.sync(T); await I.sync(T);
    if ((await I.st(t, 'gonebox1')).state !== 'gone') throw new Error('setup: the box is ' + (await I.st(t, 'gonebox1')).state);
    await t.page.setViewportSize({ width: 390, height: 844 });
    await t.ev(`(notice(null), S.expanded.clear(), render(), 1)`);
    await t.page.click('[data-id="gonebox1"] [data-act="toggle"]');          // (scrolls down to the card and opens it)
    await t.page.click('[data-id="gonebox1"] [data-act="attach"]');
    const row = `[data-id="gonebox1"] [data-act="attach-row"][data-row="${to}"]`;
    await t.page.waitForSelector(row, { timeout: 10000 });
    sh.set(to, 4, 9);                                  // the office fixes the weight in that row meanwhile
    const m = I.mark(T);
    t.page.once('dialog', d => d.accept().catch(() => {}));
    await t.page.click(row);
    await I.L.waitFor(t, `!document.querySelector('#notice').hidden`, 15000); await t.page.waitForTimeout(400);
    const claim = T.ctl.bodies.slice(m).filter(b => b.op === 'claim'), s = await I.st(t, 'gonebox1');
    if (claim.length !== 1 || s.state !== 'gone' || sh.id(to)) throw new Error('setup: the claim was not refused: ' + JSON.stringify({ claims: claim.length, state: s.state, code: sh.id(to) }));
    const v = await t.page.evaluate(() => {
      const top = document.querySelector('.top').getBoundingClientRect().bottom, bottom = document.querySelector('.bar').getBoundingClientRect().top;
      // (the flag rides in the sticky header since Dec 8 2026 (owner): in it, the screen counts from its top)
      const say = 'changed in the sheet since it was shown', seen = [...document.querySelectorAll('body *')].filter(e => !e.children.length || e.id === 'notice').filter(e => e.textContent.includes(say)).some(e => { const b = e.getBoundingClientRect(); return b.height > 0 && b.top >= (e.closest('.top') ? 0 : top) - 0.5 && b.bottom <= bottom + 0.5; });
      const n = document.querySelector('#notice').getBoundingClientRect();
      return { seen, text: document.querySelector('#notice').textContent.replace(/Dismiss$/, ''), y: Math.round(n.top), top: Math.round(top), bottom: Math.round(bottom), scrollY: Math.round(scrollY) };
    });
    if (!/^Row \d+ changed in the sheet since it was shown\. Nothing was attached — open the list again\.$/.test(v.text)) throw new Error('setup: the app said ' + JSON.stringify(v.text));
    if (!v.seen) fail(`the refusal “${v.text}” is not on the screen: it is in the notice at y ${v.y} while the screen shows ${v.top}–${v.bottom} (the operator is ${v.scrollY} px down the page, on the card)`);
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
