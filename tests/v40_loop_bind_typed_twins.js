// RED (bind): two rows typed by hand that hold exactly the same A–G (two pallets of one BOL, same weight and contents;
// two boxes of one vendor typed alike). Each shows on the phone as a card ("typed in sheet"). Nothing changes in the
// sheet; the 30-second sheet check runs again and again.
// Expected (spec 3.4 step 5: a row with no code "matches an existing typed card by typedKey"; only "a typed card not
// seen again" goes; P4: the sheet check only updates what the screen shows): the same two cards stay, with their numbers.
// Today: the cards are matched one per key, so at EVERY check the second row finds "no card", a new card is made for it
// and the first card is deleted: the card the operator has open closes and is gone, and the box numbers climb (#1 #2 →
// #2 #3 → #3 #4 …) every 30 seconds for as long as the day is on screen.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_bind_typed_twins';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const C = ['PALLET CO', 'DELIVERED BY XPO BOL: 778899', '1', '500', 'XPO', 'NO INVOICE', 'TILES (1 TOTAL)'];
    I.G6.boxRow(T.sh, 100, T.day, C); I.G6.boxRow(T.sh, 101, T.day, C); T.be.props.set('NEXT_ROW', '102');
    await I.sync(T);
    const seqs = async () => JSON.parse(await T.t.ev(`JSON.stringify(allBoxes().filter(b => b.day === ${JSON.stringify(T.day)}).sort((a, c) => a.seq - c.seq).map(b => ({ id: b.id, seq: b.seq, row: b.sheetRow, state: b.rowState || '' })))`));
    const first = await seqs();
    if (first.length !== 2 || first.some(c => c.state !== 'typed') || first.map(c => c.row).sort().join() !== '100,101') throw new Error('setup: a typed card for each row ' + JSON.stringify(first));
    await T.t.ev(`(S.expanded.add(${JSON.stringify(first[0].id)}), render(), 1)`);          // the operator has the first pallet's card open
    const before = JSON.stringify([...T.sh.rows].map(([k, m]) => [k, [...m]]));
    for (let i = 0; i < 3; i++) await I.sync(T);                                             // three sheet checks, nothing changed
    if (JSON.stringify([...T.sh.rows].map(([k, m]) => [k, [...m]])) !== before) throw new Error('setup: the sheet changed');
    const last = await seqs();
    if (last.length !== 2) fail(`${last.length} cards for the two rows`);
    if (last.map(c => c.id).sort().join() !== first.map(c => c.id).sort().join()) fail(`after 3 sheet checks with nothing changed the two cards are other cards: #${first.map(c => c.seq).join(' #')} became #${last.map(c => c.seq).join(' #')}`);
    if (!(await T.t.ev(`S.boxes.has(${JSON.stringify(first[0].id)}) && S.expanded.has(${JSON.stringify(first[0].id)})`))) fail('the card the operator had open is gone');
    if (I.writes(T, 0).length) fail('writes: ' + JSON.stringify(I.writes(T, 0).map(x => x.op)));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
