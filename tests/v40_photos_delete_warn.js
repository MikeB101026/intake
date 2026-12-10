// "Delete box" on a box in the sheet erases its photos from the phone: when Drive hasn't confirmed some of them, the
// confirmation says how many will be lost (v40 before: only "Its row stays in the sheet."). A box whose photos are all
// confirmed, and a box not sent yet, get no such line; Keep leaves every photo where it was.
const P = require('./lib_p4.js'), { G, L } = P;
const NAME = 'v40_photos_delete_warn';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const s = await P.boot(); t = s.t; const { be, day } = s;
    const mk = (id, seq, row, photos, tr) => G.sentBox({ id, day, seq, sheetRow: row, photos, photosLinked: row ? true : false, linkedBv: 11, row: { customer: 'CUSTOMER ' + id, tracking: tr } });
    const A = mk('A', 1, 100, ['a1', 'a2', 'a3'], 'TBA111111111111'), B = mk('B', 2, 101, ['b1', 'b2'], 'TBA222222222222');
    const C = Object.assign(mk('C', 3, null, ['c1'], 'TBA333333333333'), { status: 'read', sentCells: null, sentAt: null });
    A.photosLinked = false; A.linkError = 'No connection'; A.linkErrAt = Date.now(); A.linkRefused = true;   // two of A's photos didn't save yet
    P.G6.boxRow(be.sh, 100, day, A.sentCells.slice(0, 7)); P.G6.boxRow(be.sh, 101, day, B.sentCells.slice(0, 7));
    P.coded(be, A); P.coded(be, B);                       // (box codes: their rows carry their codes)
    await P.injectP(t, [{ id: 'a1', shape: 'L1', kind: 'label', box: 'A' }, { id: 'a2', shape: 'A', box: 'A' }, { id: 'a3', shape: 'B', box: 'A' },
      { id: 'b1', shape: 'L2', kind: 'label', box: 'B' }, { id: 'b2', shape: 'C', box: 'B' }, { id: 'c1', shape: 'L3', kind: 'label', box: 'C' }], [A, B, C],
      { a1: { driveId: 'DRIVEA1xxxxxxxxxxxxxxxx' }, b1: { driveId: 'DRIVEB1xxxxxxxxxxxxxxxx' }, b2: { driveId: 'DRIVEB2xxxxxxxxxxxxxxxx' } });
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await G.reload(t);
    await L.waitFor(t, 'S.ready && S.boxes.size === 3', 15000); await G.idle(t);
    const confirmText = async id => {
      await G.expand(t, id);
      await t.page.click(`[data-id="${id}"] [data-act="del"]`);
      await L.waitFor(t, `!!document.querySelector('[data-id="${id}"] .confirm')`, 5000);
      const txt = (await t.page.textContent(`[data-id="${id}"] .confirm`)).replace(/\s+/g, ' ');
      await t.page.click(`[data-id="${id}"] [data-act="del-no"]`);
      return txt;
    };
    const a = await confirmText('A');
    if (!/2 of them aren’t confirmed in Drive and will be lost/.test(a)) fail('A (2 of 3 not in Drive): ' + a);
    const b = await confirmText('B');
    if (/confirmed in Drive/.test(b) || !/Its row stays in the sheet/.test(b)) fail('B (all in Drive): ' + b);
    const c = await confirmText('C');
    if (/confirmed in Drive/.test(c)) fail('C (not sent): ' + c);
    const left = await t.ev('JSON.stringify(allBoxes().map(b => b.photos.filter(id => S.photos.has(id)).length))');
    if (left !== '[3,2,1]') fail('Keep changed the photos: ' + left);
    const errs = t.errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
