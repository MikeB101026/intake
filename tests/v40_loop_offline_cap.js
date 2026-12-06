// Guard for the offline-read fix (loop 1 batch 6, offline_stuck): a read that failed for no connection is not tried
// again while nothing answers, and goes again when the backend answers. That must never become a paid retry loop when
// the sheet check answers every 30 s but the Claude call itself keeps failing (a big photo upload on weak signal never
// gets through while the small sheet check does). Every try made still counts toward the 3.
// Here: Claude requests never arrive (no connection), sheet requests answer. Box 1 is shot and finished: Error, "No
// connection". Then 8 rounds of: the sheet check answers, the app comes back on screen, the phone says 'online'.
// Expected: the box is tried again by itself at most 3 times (each try is one sort request here), and its card still
// says Error with the reason (the operator is told; Read again is theirs).
const R = require('./lib_loop_reads.js');
const { G, L, I } = R;
const NAME = 'v40_loop_offline_cap';
(async () => {
  let down = true, sorts = 0;
  const { T, t } = await R.open({ net: (op, body) => {
    if (op !== 'claude') return undefined;
    if (/^These \d+ photos are all of ONE package/.test(String((body && body.prompt) || ''))) sorts++;
    return down ? 'ABORT' : undefined;
  } });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const quiet = async () => { await t.page.waitForTimeout(300); await G.idle(t, 30000); };
  try {
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A');
    const id = await t.ev('S.current');
    await t.page.click('#curFinish'); await quiet();
    const b0 = await R.box(t, id);
    if (b0.view !== 'error' || !/No connection/.test(b0.readError)) throw new Error('setup: the box did not fail for no connection: ' + JSON.stringify({ v: b0.view, e: b0.readError }));
    const before = sorts;
    for (let i = 0; i < 8; i++) {
      await I.sync(T); await quiet();                                                          // the sheet check answers
      await t.ev(`(document.dispatchEvent(new Event('visibilitychange')), 1)`); await quiet();  // back on screen
      await t.ev(`(window.dispatchEvent(new Event('online')), 1)`); await quiet();              // the phone says it is online
    }
    const tries = sorts - before, b = await R.box(t, id), card = await R.cardText(t, id);
    if (tries > 3) fail(`the box was tried again ${tries} times by itself while the Claude call kept failing (at most 3)`);
    if (tries < 1) fail('the box was never tried again although the backend answered');
    if (b.view !== 'error' || !/No connection/.test(card)) fail('the card no longer says the read failed: ' + JSON.stringify({ v: b.view, e: b.readError }));
    down = false;                                                                               // (Read again still works)
    await I.tap(T, id, 'reread'); await R.settle(t, 500);
    if ((await R.box(t, id)).view === 'error') fail('Read again did not read the box once Claude answered');
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t).slice(0, 2)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
