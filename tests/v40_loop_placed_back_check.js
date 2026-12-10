// LOOP 1 BATCH 2 (extra gap, the critic's: placedNote / placedBack had no test with a row that fails the gate). A box's
// send reaches the sheet but its answer is lost. Before the phone gets through again, the office empties that row and
// types another delivery into it (the hidden code stays). The operator taps Send again: the backend answers "again"
// with the row as it is now. Saving that on the phone fails (iPhone Safari loses its storage connection, or storage is
// full): the row is noted outside the phone's database (placedRows) and put back at the next start (placedBack).
// Today the note holds the other delivery's cells as the box's accepted cells, and the next start restores the box as
// 'ok' on that row: its photos are linked into the other delivery's row.
// Expected (SPEC-8 GATE and section 5: a hand-emptied row typed again with another delivery is never written silently;
// rubric: no write to a row that is not the box's own): after the restart the box still waits for a check (CHECK), the
// other delivery's row gets nothing, and with what its card offers the box gets a row of its own with its photos.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_placed_back_check';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    await G.seed(T.t, [G.readyBox({ id: 'placedbx1', seq: 1, row: { customer: 'BRUNO', tracking: '1Z0000000000000B01', weight: '6', shipper: 'UPS', contents: 'B (1 TOTAL)' } })]);
    T.ctl.lose = { append: 1 };
    await T.t.ev('planSend([S.boxes.get("placedbx1")]).then(() => 1)'); await G.idle(T.t, 60000);
    const n = T.sh.findRows(x => x[0] === 'BRUNO')[0];
    if (!n || !String(T.sh.id(n)).startsWith('placedbx1.') || (await I.st(T.t, 'placedbx1')).row) throw new Error('setup: the lost send');
    T.sh.clearCells(n); I.G6.boxRow(T.sh, n, T.day, ['ZOE HAND', '1Z0000000000000Z99', '1', '9', 'DHL', 'NO INVOICE', 'Z THINGS (2 TOTAL)']);   // the office reuses the row
    const snap = I.snap(T.sh, n);
    // the box's own record can't be saved once it has a row (its row is noted in placedRows first)
    await I.hold(T, true);
    await T.t.ev(`(() => { const o = tx; tx = async (store, mode, fn) => {
      if (store === 'boxes' && mode === 'readwrite') { let hit = false; try { fn({ put: b => { hit = hit || (b.id === 'placedbx1' && !!b.sheetRow); }, delete() {}, get() { return {}; } }); } catch (e) {}
        if (hit) throw new Error('The connection to this phone’s storage was lost.'); }
      return o(store, mode, fn); }; return 1; })()`);
    await T.t.ev('planSend([S.boxes.get("placedbx1")]).then(() => 1)'); await G.idle(T.t, 60000);   // Send again: "again"
    const notice = await G.noticeText(T.t);
    if (!/reopen|open it again/i.test(notice) || /Infinity|is in the sheet/.test(notice)) fail('the storage failure must ask to reopen without saying the box is in the sheet: ' + notice);
    const note = await T.t.page.evaluate(() => localStorage.getItem('placedRows') || '');
    if (!/placedbx1/.test(note)) throw new Error('setup: the row was not noted outside the database: ' + note);
    await G.reload(T.t);                                                   // the next start: placedBack
    await I.save(T); await G.idle(T.t, 60000);
    let b = await I.st(T.t, 'placedbx1');
    const first = { state: b.state, row: b.row, acc: (b.acc || [])[0] };
    if (I.linksAt(T.sh, n).length || I.snap(T.sh, n) !== snap) fail(`after the restart ${I.linksAt(T.sh, n).length} of the box's photos were linked into the other delivery's row ${n} (${T.sh.row(n)[0]})`);
    if (b.state === 'ok' && (b.acc || [])[0] === 'ZOE HAND') fail(`after the restart the box is 'ok' on the other delivery's row ${b.row}, with its cells as its own`);
    for (let i = 0; i < 5 && !(b.state === 'ok' && b.row && b.row !== n); i++) {   // whatever its card offers, until it has a row of its own
      if (b.state === 'check') await I.tap(T, 'placedbx1', 'notthis');
      else if (b.state === 'gone') await I.tap(T, 'placedbx1', 'resend');
      else if (!b.row && b.view === 'ready') await I.tap(T, 'placedbx1', 'send1');
      else break;
      await I.settle(T); b = await I.st(T.t, 'placedbx1');
    }
    const own = T.sh.findRows(x => x[0] === 'BRUNO' && x[1] === '1Z0000000000000B01');
    if (own.length !== 1 || b.row !== own[0] || b.state !== 'ok' || I.linksAt(T.sh, own[0]).length !== 2) fail('in the end no row of its own holds the box and its photos: ' + JSON.stringify({ own, box: { state: b.state, row: b.row }, first }));
    if (T.sh.row(n)[0] !== 'ZOE HAND' || I.linksAt(T.sh, n).length) fail('the other delivery\'s row changed: ' + JSON.stringify(T.sh.row(n)));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
