// recheck 4 item 3 (box codes, v40 fix 8): "Send as a new row" for a box whose row is gone (deleted by hand), whose photos
// were saved to its old row — one of them already cleared from the phone by the purge. The new row gets every photo:
// the ones on the phone (sent again; Drive reuses each file by its name, no new file) and the cleared one (kept: its
// Drive id, from the box's own saves). "Send as a new row" is offered only for a box backend v11 said is gone.
// (v40 before: the old row's Drive ids counted as saved, nothing was sent, and the new row had no links.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_photos_resend_v11';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'resendbox', _shapes: ['L1', 'A', 'B'], row: { customer: 'KAY MOSS', tracking: 'DELIVERED BY VENDOR', weight: '12', contents: 'LINENS (2 TOTAL)' } }]);
    await I.settle(T);
    const b0 = await I.st(T.t, 'resendbox');
    if (!b0.linked || b0.savedIds.length !== 3) throw new Error('setup: not saved: ' + JSON.stringify(b0.savedIds));
    if (/Send as a new row/.test(await I.cardText(T.t, 'resendbox'))) fail('"Send as a new row" offered for a box on its row');
    // one photo cleared from the phone (as the purge does), then its row is deleted by hand
    await T.t.ev('(async () => { const b = S.boxes.get("resendbox"), pid = b.photos[2]; await dropPhoto(pid); await patchBox("resendbox", x => { x.photos = x.photos.filter(p => p !== pid); x.photosPurged = true; x.row.weight = "13"; x.edited.weight = true; }); return 1; })()');   // (and a change on its card waits)
    T.sh.deleteRows(r.resendbox, 1);
    await I.settle(T);
    if ((await I.st(T.t, 'resendbox')).state !== 'gone') throw new Error('setup: not gone');
    const files = T.be.drive.files.size;
    await I.tap(T, 'resendbox', 'resend');                 // a vendor name: it asks first (OK)
    await I.settle(T);
    const b = await I.st(T.t, 'resendbox'), n = T.sh.findRows(x => x[0] === 'KAY MOSS');
    const links = n.length === 1 ? I.linksAt(T.sh, n[0]) : [];
    if (n.length !== 1 || b.row !== n[0] || b.state !== 'ok' || !b.linked) fail('the new row: ' + JSON.stringify({ rows: n, row: b.row, state: b.state, linked: b.linked }));
    if (links.length !== 3 || !b0.savedIds.every(id => links.includes(id))) fail('the new row links ' + JSON.stringify(links) + ', the box had ' + JSON.stringify(b0.savedIds));
    if (T.be.drive.files.size !== files) fail('new Drive files were made: ' + (T.be.drive.files.size - files));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
