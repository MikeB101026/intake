// Start-up repair puts photos missing from their box back into it (recheck-3 CAMERA low "attachToBox reads a sent box
// once per photo"): several photos of one box in the sheet go back together and the box is read ONCE, not once per photo.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_boot_repair';
(async () => {
  const ctl = {};
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    const at = Date.now() - 3600000;
    const b = G.sentBox({ id: 'sb1', seq: 1, sheetRow: 100, photos: ['p1', 'p2'], photosLinked: true, linkedBv: 10, sentAt: at, createdAt: at, read: { at, note: '' } });
    ctl.sheet.rows.push(G.sheetRowFor(b, 100)); ctl.sheet.next = 101;
    await G.inject(t, [
      { id: 'p1', shape: 'L1', kind: 'label', box: 'sb1', t: at - 1000 }, { id: 'p2', shape: 'A', kind: 'inside', box: 'sb1', t: at - 900 },
      { id: 'p3', shape: 'B', kind: 'inside', box: 'sb1' }, { id: 'p4', shape: 'C', kind: 'inside', box: 'sb1' }, { id: 'p5', shape: 'D', kind: 'inside', box: 'sb1' }], [b]);
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.boxes.has("sb1")', 15000);
    await L.waitFor(t, 'S.boxes.get("sb1").photos.length === 5', 15000);
    await t.page.waitForTimeout(500);
    await G.idle(t);
    const reads = ctl.log.filter(x => x.kind === 'merge' || x.kind === 'main').length;
    if (reads !== 1) fail(`reads of the box after 3 photos went back into it: ${reads} (expected 1)`);
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
