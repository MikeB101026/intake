// A box whose read failed with no signal is given up for good after three tries that never left the dead zone: when
// the signal is back it is NOT read by itself any more (until the app is restarted or "Read again" is tapped on each
// card, the dearest read). The tries are used up by the app merely coming back on screen: every PHONE CAMERA photo of
// the next box is a round trip to the phone's camera app (visibilitychange → readWaiting), each one retrying the box
// before it while there is still no signal (readRetries counts to 3 and is only cleared by a read that ends well).
// Here: no signal at the back of the warehouse. Box 1 is shot and finished: Error, "No connection". Box 2 gets three
// photos with the phone's camera (the app comes back on screen after each) and is finished. The operator walks back
// into signal: the phone reconnects ('online'), the 30-second sheet check answers, the app is looked at again.
// Expected (recheck-4 #15, readWaiting's own rule: a read that failed with no connection goes again by itself when the
// phone reconnects or the backend answers again; owner, DECISIONS: waiting for reads is the main read problem): both
// boxes are read and go into the sheet by themselves. Today only box 2 is: box 1 stays "Error — No connection".
const R = require('./lib_loop_reads.js');
const { G, L, I } = R;
const NAME = 'v40_loop_offline_stuck';
(async () => {
  let off = false;
  const { T, t } = await R.open({ net: () => (off ? 'ABORT' : undefined) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const quiet = async () => { await t.page.waitForTimeout(400); await G.idle(t, 30000); };
  const onScreen = () => t.ev(`(document.dispatchEvent(new Event('visibilitychange')), 1)`);   // back from the phone's camera app
  try {
    await R.autoSendOn(t);
    off = true;                                        // no signal from here on
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A');
    const one = await t.ev('S.current');
    await t.page.click('#curFinish'); await quiet();
    const b1 = await R.box(t, one);
    if (b1.view !== 'error' || !/No connection/.test(b1.readError)) throw new Error('setup: box 1 did not fail for no signal: ' + JSON.stringify({ v: b1.view, e: b1.readError }));
    for (const s of ['L2', 'B', 'C']) { await L.phonePhoto(t, s); await onScreen(); await quiet(); }   // box 2, three photos
    const two = await t.ev('S.current');
    await t.page.click('#curFinish'); await quiet();
    off = false;                                       // back in signal
    await t.ev(`(window.dispatchEvent(new Event('online')), 1)`); await quiet();
    await I.sync(T); await quiet();                    // the sheet check answers
    await onScreen(); await quiet();
    await R.settle(t, 2000);
    const a = await R.box(t, one), b = await R.box(t, two);
    if (!b.sheetRow) throw new Error('setup: box 2 was not read and sent once the signal was back: ' + JSON.stringify({ v: b.view, e: b.readError }));
    if (a.view === 'error') fail(`box 1 is still "${a.readError}" with the signal back (box 2 was read and sent): it is never read by itself again`);
    else if (!a.sheetRow && a.view !== 'ready' && a.view !== 'check') fail('box 1 was not read: ' + a.view);
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t).slice(0, 2)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
