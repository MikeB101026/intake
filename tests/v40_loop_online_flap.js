// Review of loop 1 batch 6 (offline_stuck, not really fixed): a read that failed with no signal is still given up for
// good while the phone is in the dead zone — now by the phone's own 'online' events. At the edge of coverage the phone
// finds a network for a moment and loses it again (navigator 'offline' → 'online'); each 'online' clears netDown and
// readWaiting spends one of the box's 3 tries on a request that still can't reach anything. After three such moments
// the box is never read by itself again, even once the signal is really back (the 'online' event, the 30-second sheet
// check answering, the app looked at again): it stays "Error — No connection" until Read again is tapped.
// Batch 6's own rule (offline_stuck): "no retry is spent while there is no connection"; readWaiting: a read that failed
// with no connection goes again by itself when the phone reconnects or the backend answers again (recheck-4 #15).
// Here: no signal at the back. Box 1 is shot and finished: Error, "No connection". The phone then reports a network
// three times ('offline' then 'online'), but no request gets through. Then the operator walks back into signal: the
// phone says 'online', the sheet check answers, the app is looked at again.
// Expected: box 1 is read and goes into the sheet by itself (auto-send is on).
// (The paid-loop guard v40_loop_offline_cap must keep passing: when the backend DOES answer while the Claude call keeps
// failing, a box is still tried at most 3 times. Only tries made while nothing answered can be left uncounted.)
const R = require('./lib_loop_reads.js');
const { G, L, I } = R;
const NAME = 'v40_loop_online_flap';
(async () => {
  let off = false;
  const { T, t } = await R.open({ net: () => (off ? 'ABORT' : undefined) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const quiet = async () => { await t.page.waitForTimeout(400); await G.idle(t, 30000); };
  try {
    await R.autoSendOn(t);
    off = true;                                        // no signal from here on
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A');
    const one = await t.ev('S.current');
    await t.page.click('#curFinish'); await quiet();
    const b1 = await R.box(t, one);
    if (b1.view !== 'error' || !/No connection/.test(b1.readError)) throw new Error('setup: box 1 did not fail for no signal: ' + JSON.stringify({ v: b1.view, e: b1.readError }));
    for (let i = 0; i < 3; i++) {                      // the phone finds a network for a moment, nothing gets through
      await t.ev(`(window.dispatchEvent(new Event('offline')), 1)`); await quiet();
      await t.ev(`(window.dispatchEvent(new Event('online')), 1)`); await quiet();
    }
    off = false;                                       // back in signal
    await t.ev(`(window.dispatchEvent(new Event('online')), 1)`); await quiet();
    await I.sync(T); await quiet();                    // the sheet check answers
    await t.ev(`(document.dispatchEvent(new Event('visibilitychange')), 1)`); await quiet();
    await R.settle(t, 2000);
    const a = await R.box(t, one);
    if (a.view === 'error') fail(`box 1 is still "${a.readError}" with the signal back: the phone's 'online' moments in the dead zone used up its tries, and it is never read by itself again`);
    else if (!a.sheetRow) fail('box 1 was read but did not go into the sheet by itself: ' + JSON.stringify({ v: a.view, r: a.reasons }));
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t).slice(0, 2)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
