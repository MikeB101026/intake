// ROWS (recheck 4 item 25; box codes, v40 fix 8): a box's row went into the sheet, but saving that on the phone failed
// (iPhone Safari loses its storage connection after the lock, or storage is full).
//  1) The row and its code were noted outside the phone's database (placedRows): at the next start the box is on its
//     row, bound by its code — never sent again — and its photos are saved there.
//  2) Even that note lost: the box loads unsent with its try; the start-up sheet check finds its row by its code (or
//     Send again does: the backend's again) — one row, no second card.
// (v40 before: it loaded as unsent; the row now had photo links, and a vendor-name box was written a second time.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_placed_save';
(async () => {
  let ok = true, why = '';
  for (const lose of ['db', 'db+note']) {
    const fail = m => { ok = false; why += `${lose}: ${m}; `; };
    let T;
    try {
      T = await I.open();
      await G.seed(T.t, [G.readyBox({ id: 'boxv', row: { customer: 'KAY MOSS', tracking: 'DELIVERED BY VENDOR', weight: '12', shipper: 'UPS', contents: 'LINENS (2 TOTAL)' } })]);
      await I.hold(T, true);
      // the box's own record can't be saved after the append (its row is noted in placedRows first)
      await T.t.ev(`(() => { const o = tx; tx = async (store, mode, fn) => {
        if (store === 'boxes' && mode === 'readwrite') { let hit = false; try { fn({ put: b => { hit = hit || (b.id === 'boxv' && !!b.sheetRow); }, delete() {}, get() { return {}; } }); } catch (e) {}
          if (hit) throw new Error('The connection to this phone’s storage was lost.'); }
        return o(store, mode, fn); }; return 1; })()`);
      await T.t.ev('planSend([S.boxes.get("boxv")]).then(() => 1)'); await G.idle(T.t, 60000);
      const n = T.sh.findRows(x => x[0] === 'KAY MOSS')[0];
      if (!n || !T.sh.id(n)) throw new Error('setup: not written');
      if (lose === 'db+note') await T.t.page.evaluate(() => localStorage.removeItem('placedRows'));
      await G.reload(T.t);
      if (lose === 'db+note') {
        // the start-up sheet check finds its row by its code (a send whose answer was lost); if not yet, Send again does
        const b0 = await I.st(T.t, 'boxv');
        if (!b0.row) { await T.t.ev('planSend([S.boxes.get("boxv")]).then(() => 1)'); await G.idle(T.t, 60000); }
      }
      await I.settle(T);
      const b = await I.st(T.t, 'boxv');
      if (b.row !== n || b.state !== 'ok' || b.rid !== T.sh.id(n) || !b.linked) fail('the box: ' + JSON.stringify({ row: b.row, state: b.state, rid: b.rid, linked: b.linked }));
      if (T.sh.findRows(x => x[0] === 'KAY MOSS').length !== 1 || (await I.cards(T.t, T.day)).length !== 1) fail('written twice or a second card');
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
