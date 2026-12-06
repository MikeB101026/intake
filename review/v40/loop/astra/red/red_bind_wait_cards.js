// RED (bind): WAIT mode — the app on the live backend v10 (git 258f790: today's backend; also after a rollback, or v11
// before setup()). Another phone's row shows on this phone as a card. The office fixes that row's weight by hand, twice
// (everyday work); later it deletes the row.
// Expected (spec 3.4: the sheet check shows what the sheet holds — a row with no code "matches an existing typed card",
// and "a typed card not seen again is deleted if it holds nothing of its own"; step 7 only forbids changing this
// phone's OWN boxes below box codes): one card for that row, showing what the row holds now; no card once the row is gone.
// Today (syncWait): every hand edit of the row adds ANOTHER card for the same row and the old ones never go — after two
// fixes three cards say "✓ Row 100" (7 lb, 8 lb, 9 lb), and all three stay after the row was deleted. On the owner's test
// phone (test backend still v10) and on any phone during a WAIT period the list fills with stale copies.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'red_bind_wait_cards';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open({ v: 10 });
    if (await T.t.ev('idMode()') || T.be.version !== 10) throw new Error('setup: the live v10 backend, WAIT mode');
    const o = I.other(T, { id: 'otherbx1', cells: ['OTHER ONE', 'TBA818181818181', '1', '7', 'UPS', 'NO INVOICE', 'O (1 TOTAL)'], photo: false });
    await I.sendBoxes(T, [{ id: 'ownbox01', row: { customer: 'OWN', tracking: 'TBA828282828282', weight: '30', contents: 'DESK (1 TOTAL)' } }]);
    await I.sync(T);
    const of = async () => JSON.parse(await T.t.ev(`JSON.stringify(allBoxes().filter(b => b.row.customer === 'OTHER ONE').sort((a, c) => a.seq - c.seq).map(b => ({ seq: b.seq, row: b.sheetRow, w: b.row.weight })))`));
    const c0 = await of();
    if (c0.length !== 1 || c0[0].row !== o.row || c0[0].w !== '7') throw new Error('setup: one card for the other phone\'s row ' + JSON.stringify(c0));
    T.sh.set(o.row, 4, 8); await I.sync(T); await I.sync(T);              // the office fixes the weight …
    T.sh.set(o.row, 4, 9); await I.sync(T); await I.sync(T);              // … and again
    const c1 = await of();
    if (c1.length !== 1) fail(`${c1.length} cards for the one row ${o.row} after two hand fixes of its weight (${c1.map(c => `#${c.seq} ${c.w} lb`).join(', ')})`);
    if (!c1.some(c => c.w === '9') || c1.some(c => c.w !== '9')) fail('a card of that row shows a weight the row no longer holds: ' + c1.map(c => c.w).join(', ') + ' (the sheet: 9)');
    T.sh.deleteRows(o.row, 1);                                            // the office deletes the row
    await I.sync(T); await I.sync(T);
    const c2 = await of();
    if (c2.length) fail(`${c2.length} card(s) still show the deleted row as "in the sheet" (${c2.map(c => `#${c.seq} ✓ Row ${c.row} ${c.w} lb`).join(', ')})`);
    const own = JSON.parse(await T.t.ev(`JSON.stringify(allBoxes().filter(b => b.row.customer === 'OWN').map(b => ({ id: b.id, row: b.sheetRow })))`));
    if (own.length !== 1 || own[0].id !== 'ownbox01') fail('this phone\'s own box: ' + JSON.stringify(own));
    if (I.writes(T, 0).some(x => x.op !== 'append')) fail('writes in WAIT mode: ' + JSON.stringify(I.writes(T, 0).map(x => x.op)));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
