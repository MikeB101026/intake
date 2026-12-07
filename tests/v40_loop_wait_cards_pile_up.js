// RED (ui lens, round 8): WAIT mode (the live backend v10, git 258f790): the cards of other phones' rows must follow the
// sheet — one card per row.
//   The backend is still v10. This phone sent one box (row 100). Another phone logs a box (row 101, 6 lb): this phone
//   shows it as a card. The office corrects that row's weight in the sheet, 6 → 7, and later 7 → 8.
//   Expected (SPEC-8 P4: the sheet check updates what the screen shows; 3.4 step 5: "a typed card not seen again is
//   deleted if it holds nothing of its own"; RULES: v40 must keep working on the live v10 — v39 and v40 before round 8
//   showed one card per row there): after the two corrections ONE card shows that row, with 8 lb, and the day's line
//   counts 2 boxes.
// Today: syncWait() only ever adds cards. Each correction adds another card of the same row and none leaves: three
// cards "OTHER ONE … ✓ Row 101" (6, 7 and 8 lb) and "4 boxes · 25 lb · 4 in sheet" for a sheet with 2 rows (and when
// the row is deleted afterwards, all three keep saying "✓ Row 101"). It lasts as long as WAIT does: until backend v11
// has box codes. This phone's own boxes are not judged here (WAIT: the sheet check never changes them).
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_wait_cards_pile_up';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open({ v: 10 });
    const t = T.t, sh = T.sh;
    const r = await I.sendBoxes(T, [{ id: 'ownbox01', row: { customer: 'OWN ONE', tracking: 'TBA959595959595', weight: '4', contents: 'SHOE (1 TOTAL)' } }]);
    if (await t.ev('idMode()') || r.ownbox01 !== 100) throw new Error('setup: not WAIT mode on v10, or row ' + r.ownbox01);
    const o = I.other(T, { id: 'othbox01', cells: I.C('OTHER ONE', 'TBA969696969696', 6, 'LAMP'), photo: false });   // another phone's append (v39 shape)
    const cards = async () => (await I.cards(t, T.day)).filter(x => x.c === 'OTHER ONE').map(x => ({ w: x.w, row: x.row }));
    const stats = () => t.ev(`document.querySelector('#dayStats').textContent`);
    await I.sync(T);
    const c0 = await cards();
    if (c0.length !== 1 || c0[0].w !== '6' || c0[0].row !== o.row) throw new Error('setup: the other phone’s card ' + JSON.stringify(c0));
    sh.set(o.row, 4, 7); await I.sync(T);               // the office corrects the weight …
    sh.set(o.row, 4, 8); await I.sync(T);               // … twice
    const c1 = await cards(), s1 = await stats();
    if (c1.length !== 1 || c1[0].w !== '8') fail(`row ${o.row} (now 8 lb) is shown by ${c1.length} cards: ${c1.map(x => x.w + ' lb').join(', ')}; the day’s line says “${s1}” for a sheet with 2 rows`);
    else if (!/^2 boxes\b/.test(s1)) fail(`the day’s line says “${s1}” for a sheet with 2 rows`);
    const own = await I.st(t, 'ownbox01');
    if (own.row !== 100 || own.w !== '4' || own.state !== 'legacy') fail('this phone’s own box changed in WAIT mode: ' + JSON.stringify({ row: own.row, w: own.w, state: own.state }));
    if (I.writes(T).filter(x => x.op !== 'append').length) fail('writes in WAIT mode: ' + JSON.stringify(I.writes(T).map(x => x.op)));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
