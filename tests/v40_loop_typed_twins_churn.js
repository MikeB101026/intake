// RED (ui lens, round 8): cards of rows typed by hand must stay the same cards from one sheet check to the next.
//   The office types two identical rows into today's block (two pallets of one BOL: same customer, same "DELIVERED BY …
//   BOL", same weight, same contents) and one other row. The phone shows three "typed in sheet" cards. The operator
//   opens one of the two pallet cards (to print its label, to add its photos). The sheet does not change any more.
//   Expected (SPEC-8 3.4 step 5: a row with no code "matches an existing typed card by typedKey"; P4: the 30-s check
//   only updates what the screen shows; the brief: an open card survives a re-render): after the next sheet checks the
//   same three cards are there — same ids, same box numbers — and the opened card is still open.
// Today: syncIds keeps ONE card per typedKey (a Map), so of two identical rows one always "has no card": at every check
// a new card is made for it (a new id, the next box number) and one of the old two is deleted. The pair's box numbers
// climb by one every 30 seconds (#1 #2 → #2 #4 → #4 #5 …; hundreds by the end of a shift, and the operator's next box
// is numbered after them), the opened card closes, and a count typed on it would go with it.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_typed_twins_churn';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t, sh = T.sh;
    const pallet = ['ACME TILES', 'DELIVERED BY XYZ FREIGHT BOL: 55512', '1', '500', 'XYZ', 'NO INVOICE', 'PALLET OF TILES (1 TOTAL)'];
    I.G6.boxRow(sh, 100, T.day, pallet); I.G6.boxRow(sh, 101, T.day, pallet);            // typed by hand: no box code
    I.G6.boxRow(sh, 102, T.day, ['SOLO CUSTOMER', 'TBA949494949494', '1', '5', 'UPS', 'NO INVOICE', 'T (1 TOTAL)']);
    T.be.props.set('NEXT_ROW', '103');
    const look = async () => JSON.parse(await t.ev(`JSON.stringify(allBoxes().filter(b => b.day === ${JSON.stringify(T.day)}).sort((a, c) => a.sheetRow - c.sheetRow || a.seq - c.seq).map(b => ({ id: b.id, seq: b.seq, row: b.sheetRow, c: b.row.customer, state: b.rowState || '' })))`));
    await I.sync(T);
    const c0 = await look();
    if (c0.length !== 3 || c0.some(x => x.state !== 'typed') || c0.map(x => x.row).join() !== '100,101,102') throw new Error('setup: the cards ' + JSON.stringify(c0));
    const open = c0[0].id;
    await t.page.click(`[data-id="${open}"] [data-act="toggle"]`);                      // the operator opens the first pallet's card
    if (await t.page.getAttribute(`[data-id="${open}"] [data-act="toggle"]`, 'aria-expanded') !== 'true') throw new Error('setup: the card did not open');
    const snap = JSON.stringify(sh.findRows(() => true).map(r => I.snap(sh, r)));
    for (let i = 0; i < 3; i++) await I.sync(T);                                         // three sheet checks; nothing changed in the sheet
    if (JSON.stringify(sh.findRows(() => true).map(r => I.snap(sh, r))) !== snap) throw new Error('setup: the sheet changed');
    const c1 = await look(), ids = l => l.map(x => x.id).sort().join(), nums = l => l.map(x => '#' + x.seq).join(' ');
    if (c1.length !== 3) fail(`${c1.length} cards for the 3 typed rows`);
    if (ids(c1) !== ids(c0)) fail(`3 sheet checks with nothing changed replaced ${c0.filter(x => !c1.some(y => y.id === x.id)).length} of the 3 cards by new ones; box numbers ${nums(c0)} became ${nums(c1)}`);
    const still = await t.page.locator(`[data-id="${open}"] [data-act="toggle"]`).count() ? await t.page.getAttribute(`[data-id="${open}"] [data-act="toggle"]`, 'aria-expanded') : 'gone';
    if (still !== 'true') fail(still === 'gone' ? 'the card the operator had open is no longer there' : 'the card the operator had open was closed');
    if (I.writes(T).length) fail('requests that write: ' + JSON.stringify(I.writes(T).map(x => x.op)));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
