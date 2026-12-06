// PHOTOS (recheck 5 item 4; box codes, v40 fix 8): "Send as a new row" for a box older than 7 days whose photos were
// saved to its OLD row. The new row is written, but the save of its photos to it fails (no signal) and waits. Meanwhile
// the operator taps the purge in Settings twice: those photos are not saved to the box's row yet (a resend waits), so
// the purge keeps every one. Once the signal is back, the new row gets them all.
// (v40 round 5: the purge counted the old row's Drive ids as saved and deleted the only copies.)
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_photos_resend_purge';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const d = G.daysAgo(9);
    T = await I.open({ day: d, sep: 80 });
    await T.t.ev(`(S.day = ${JSON.stringify(d)}, render(), 1)`);
    const r = await I.sendBoxes(T, [{ id: 'oldresend', day: d, createdAt: Date.now() - 9 * 86400000, row: { customer: 'KAY MOSS', tracking: 'DELIVERED BY VENDOR', weight: '12', contents: 'LINENS (2 TOTAL)' } }]);
    await I.settle(T);
    if (!(await I.st(T.t, 'oldresend')).linked) throw new Error('setup: not saved');
    T.sh.clearCells(r.oldresend);                           // emptied by hand: its code stays on the empty row
    await T.t.ev(`(S.day = ${JSON.stringify(d)}, patchBox("oldresend", x => { x.photosLinked = false; })).then(() => 1)`);   // its day on screen; a photo waits
    await I.settle(T);
    if ((await I.st(T.t, 'oldresend')).state !== 'gone') throw new Error('setup: not gone');
    T.ctl.hook = op => (op === 'photosId' ? 'ABORT' : undefined);
    await I.tap(T, 'oldresend', 'resend');
    const b1 = await I.st(T.t, 'oldresend');
    if (!b1.row || b1.linked) throw new Error('setup: resend ' + JSON.stringify(b1));
    for (let i = 0; i < 2; i++) {
      await T.t.page.click('#gearBtn'); await T.t.page.click('#purgeBtn'); await T.t.page.click('#purgeBtn');
      await L.waitFor(T.t, '/Deleted/.test(document.querySelector("#storeInfo").textContent)', 10000);
      await T.t.page.click('#setBack');
    }
    const left = await T.t.ev('S.boxes.get("oldresend").photos.filter(id => S.photos.has(id)).length');
    if (left !== 2) fail('the purge deleted photos of a box whose new row has none: ' + left + ' left');
    T.ctl.hook = null;
    await T.t.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await I.settle(T);
    const b = await I.st(T.t, 'oldresend');
    if (!b.linked || I.linksAt(T.sh, b.row).length !== 2) fail('the new row: ' + JSON.stringify({ row: b.row, linked: b.linked, links: I.linksAt(T.sh, b.row) }));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
