// + Camera on a finished card, a shot stored, then the page is reloaded before DONE (iPhone reloads the page when
// memory runs short; the app is swiped away; the phone restarts — the reload that recheck-4 #44 handles for photos
// still on their way in). The shot IS in its box and is saved to Drive, but the box's read only starts at DONE/Close,
// and nothing stored says one is owed (readPending is set by queueRead only). So after the reload:
//  (a) a box already in the sheet shows "✓ Row", its row's Contents never get the item of the photo the operator
//      added, and nothing on the card says so;
//  (b) a box not sent yet that read Ready before goes into the sheet by itself (start-up auto-send) with the Contents
//      of its old read — the new inside photo on no contents line, never read, no flag.
// Expected: as when a read that was asked is cut off by the app closing (recheck-4 #30, readPending): the box is read
// with its new photo after the restart — or, at the least, the card says the photo was not read and the box does not
// go in by itself (planner, 6 Dec: every inside photo is on a contents line or the card flags it; never sent silently).
const R = require('./lib_loop_reads.js');
const { G, G2 } = R;
const NAME = 'v40_loop_cam_reload';
(async () => {
  const { T, t } = await R.open({});
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await R.autoSendOn(t);
    const a = await R.shootBox(t, ['L1', 'A']);       // (a) goes into the sheet by itself
    await R.settle(t);
    if (!(await R.box(t, a)).sheetRow) throw new Error('setup: box (a) was not sent');
    await t.ev('S.autoSend = false, 1');              // (b) waits on the phone, Ready (auto-send is switched off for now)
    await G.setLs(t, { autoSend: '0' });
    const b = await R.shootBox(t, ['L2', 'B']);
    await R.settle(t, 500);
    if ((await R.box(t, b)).view !== 'ready') throw new Error('setup: box (b) is not Ready');
    // (a) + Camera on the sent card: one shot, stored and sorted; the page reloads with the camera still open
    await G2.camOnCard(t, a, 1);
    await t.page.waitForTimeout(2200);
    await G.reload(t);
    await R.settle(t, 2500);
    const ba = await R.box(t, a), cardA = await R.cardText(t, a);
    if (ba.photos.length !== 3) throw new Error('setup: the shot is not in box (a): ' + JSON.stringify(ba.photos));
    const saidA = /CAMERA ITEM/.test(cardA) || R.NOTHING_READ.test(cardA) || ba.reasons.length > 0 || ba.flags.length > 0;
    if (!saidA) fail(`(a) the photo added with + Camera was never read after the reload: the card shows ${ba.view} with Contents ${JSON.stringify(ba.contents)} and says nothing`);
    // (b) the same on the Ready card; auto-send is on again when the app starts
    await G2.camOnCard(t, b, 1);
    await t.page.waitForTimeout(2200);
    await G.setLs(t, { autoSend: '1' });
    await G.reload(t);
    await R.L.waitFor(t, 'Array.isArray(S.watch)', 10000);
    await R.settle(t, 2500);
    const bb = await R.box(t, b), cardB = await R.cardText(t, b);
    if (bb.photos.length !== 3) throw new Error('setup: the shot is not in box (b): ' + JSON.stringify(bb.photos));
    const row = R.sheetRows(T).find(r => r.cells[1] === 'TBA222222222222');
    const readB = /CAMERA ITEM/.test(bb.contents);
    if (!readB && row) fail(`(b) the box went into the sheet by itself as ${JSON.stringify(row.cells[6])}: its new inside photo was never read and is on no line`);
    else if (!readB && bb.view !== 'check' && !R.NOTHING_READ.test(cardB)) fail(`(b) the new photo was not read and the box is not held for a check (${bb.view})`);
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
