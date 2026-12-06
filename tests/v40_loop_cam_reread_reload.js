// Audit of loop 1 batch 6 (cam_reload): the mark that a + Camera shot on a finished card still owes a read must go once
// that read is asked (DONE / Close). If it stayed on the box, every app start would read the box again — a paid read
// (label, check, items, merge) with no tap, at each start (iPhone reloads a PWA whenever memory runs short), and a box
// in the sheet would be read again once more after its + Camera read had already run.
// Here: box (a) in the sheet and box (b) waiting Ready each get one + Camera shot, DONE; each is read once with it.
// The page is then reloaded twice. Expected (paid-call rule of the reads: no paid request without a tap or something
// new to read): no Claude request at all after the reloads, and both boxes keep the shot's item.
const R = require('./lib_loop_reads.js');
const { G, G2, L } = R;
const NAME = 'v40_loop_cam_reread_reload';
(async () => {
  const { T, t, calls } = await R.open({});
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const lab = c => c.kind + ':' + c.shapes.join('+');
  const camDone = async id => {
    await G2.camOnCard(t, id, 1);
    await t.page.click('#camDone');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 15000);
    await R.settle(t, 1200);
  };
  try {
    await R.autoSendOn(t);
    const a = await R.shootBox(t, ['L1', 'A']);       // (a) goes into the sheet by itself
    await R.settle(t);
    if (!(await R.box(t, a)).sheetRow) throw new Error('setup: box (a) was not sent');
    await t.ev('S.autoSend = false, 1');              // (b) waits on the phone, Ready
    await G.setLs(t, { autoSend: '0' });
    const b = await R.shootBox(t, ['L2', 'B']);
    await R.settle(t, 500);
    if ((await R.box(t, b)).view !== 'ready') throw new Error('setup: box (b) is not Ready');
    await camDone(a);
    await camDone(b);
    const ba = await R.box(t, a), bb = await R.box(t, b);
    if (!/CAMERA ITEM/.test(ba.contents) || !/CAMERA ITEM/.test(bb.contents)) throw new Error('setup: the + Camera shots were not read at DONE: ' + JSON.stringify([ba.contents, bb.contents]));
    const n = calls.length;
    for (let i = 0; i < 2; i++) {                      // the app is started again, twice
      await G.reload(t);
      await L.waitFor(t, `S.ready && S.boxes.has(${JSON.stringify(a)}) && S.boxes.has(${JSON.stringify(b)})`, 15000);
      await R.settle(t, 2500);
    }
    const after = calls.slice(n);
    if (after.length) fail(`after the + Camera shots were read, the app paid for ${after.length} more Claude request(s) just by starting again: ${after.map(lab).join(', ')}`);
    const xa = await R.box(t, a), xb = await R.box(t, b);
    if (!/CAMERA ITEM/.test(xa.contents) || !/CAMERA ITEM/.test(xb.contents)) fail('the shot’s item is gone after the reloads: ' + JSON.stringify([xa.contents, xb.contents]));
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
