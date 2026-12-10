// recheck 6 item 1 (box codes, v40 fix 8): every way out works, each writing only the box's own row.
//  Attach: a box whose row was cut (A:G only) to another row and its code left behind on the emptied row — gone, with
//    the hint "Row M holds exactly this box (moved by hand?)"; [Attach to row M] (after a confirm) puts its code there
//    and its photos go there.
//  Send as a new row: a gone box gets a new row (its old code taken off the emptied row).
//  Still / Not this box: see v40_ids_check_release.
//  Keep: a box's row copied (two rows, one code): DUP — nothing written; [Keep row N] keeps the code on that row only;
//    the next check binds it and its photos go there.
//  Delete card: a gone box's card is deleted; its code is noted (goneBids), its row's never comes back.
//  Typed card: a row typed by hand comes in as a typed card; its first change attaches it (owner question 3), then its
//    Update goes to that row.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_ids_exits';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'attachme', row: { customer: 'ATTA', tracking: 'DELIVERED BY ACME', weight: '1', contents: 'A (1 TOTAL)' } },
      { id: 'resendme', row: { customer: 'RESA', tracking: 'TBA212121212121', weight: '2', contents: 'R (1 TOTAL)' } },
      { id: 'keepme01', row: { customer: 'KEEPA', tracking: 'DELIVERED BY KEEP CO', weight: '3', contents: 'K (1 TOTAL)' } },
      { id: 'deleteme', row: { customer: 'DELA', tracking: 'TBA232323232323', weight: '4', contents: 'D (1 TOTAL)' } }], { holdPhotos: true });
    const free = r.deleteme + 5;
    T.sh.cutCells(r.attachme, free, 1, 8);                   // A:H cut and pasted lower: its code stays on the emptied row
    T.sh.clearCells(r.resendme);
    T.sh.copyRow(r.keepme01, r.keepme01 + 1);                 // a whole row copied: two rows, one code (rows below move) …
    T.sh.set(r.keepme01, 4, 33);                              // … and the upper copy typed over as another box (exact twins: TWINS)
    T.sh.deleteRows(r.deleteme + 1, 1);
    const m0 = I.mark(T);
    await I.settle(T);
    const st = async id => I.st(T.t, id);
    let a = await st('attachme');
    if (a.state !== 'gone' || (a.info || {}).hint !== free) fail('Attach: before ' + JSON.stringify({ state: a.state, info: a.info }));
    let k = await st('keepme01');
    if (k.state !== 'dup' || (k.info.rows || []).length !== 2) fail('Keep: before ' + JSON.stringify({ state: k.state, info: k.info }));
    if ((await st('resendme')).state !== 'gone' || (await st('deleteme')).state !== 'gone') fail('gone boxes');
    if (I.writes(T, m0).some(x => x.op !== 'append' && x.op !== 'claim')) fail('writes before any exit: ' + JSON.stringify(I.writes(T, m0).map(x => x.op)));
    // Attach to the hinted row
    await I.tap(T, 'attachme', 'attach-hint', { row: free });
    await I.settle(T);
    a = await st('attachme');
    if (a.row !== free || a.state !== 'ok' || !a.linked || I.linksAt(T.sh, free).length !== 2 || T.sh.id(r.attachme)) fail('Attach: ' + JSON.stringify({ row: a.row, state: a.state, linked: a.linked, old: T.sh.id(r.attachme) }));
    // Send as a new row (numbered: no question)
    await I.tap(T, 'resendme', 'resend', { answer: null });
    await I.settle(T);
    const rs = await st('resendme'), rr = T.sh.findRows(x => x[0] === 'RESA');
    if (rr.length !== 1 || rs.row !== rr[0] || rs.state !== 'ok' || !rs.linked) fail('Send as a new row: ' + JSON.stringify({ rows: rr, row: rs.row, state: rs.state }));
    // Keep the lower copy
    const lower = Math.max(...k.info.rows.map(x => x.row));
    await I.tap(T, 'keepme01', 'keep', { row: lower });
    await I.settle(T);
    k = await st('keepme01');
    if (k.row !== lower || k.state !== 'ok' || !k.linked || I.linksAt(T.sh, lower).length !== 2 || T.sh.id(lower - 1)) fail('Keep: ' + JSON.stringify({ row: k.row, state: k.state, linked: k.linked, other: T.sh.id(lower - 1) }));
    // Delete the gone card
    const drid = (await st('deleteme')).rid;
    await T.t.ev('deleteBox("deleteme").then(() => 1)');
    if (!JSON.parse(await T.t.ev('localStorage.getItem("goneBids")') || '[]').includes(drid)) fail('Delete: its code is not noted');
    // A typed row: its first change attaches it, then Update goes there
    const tr = T.sh.getLastRow() + 2;
    I.G6.boxRow(T.sh, tr, T.day, ['TYPED ROW', 'TBA242424242424', '1', '5', 'UPS', 'NO INVOICE', 'T (1 TOTAL)']); T.be.props.set('NEXT_ROW', String(tr + 1));
    await I.sync(T);
    const tc = (await I.cards(T.t, T.day)).find(x => x.c === 'TYPED ROW');
    if (!tc || tc.state !== 'typed') throw new Error('setup: typed card ' + JSON.stringify(tc));
    await I.cardText(T.t, tc.id);
    await T.t.page.fill(`[id="wt-${tc.id}"]`, '6'); await T.t.page.press(`[id="wt-${tc.id}"]`, 'Tab');
    await T.t.page.waitForTimeout(500); await G.idle(T.t, 60000);
    const t1 = await st(tc.id);
    if (t1.state !== 'ok' || !t1.rid.startsWith(tc.id + '.') || T.sh.id(tr) !== t1.rid) fail('typed card after its first change: ' + JSON.stringify({ state: t1.state, rid: t1.rid }));
    await I.tap(T, tc.id, 'upd');
    if (T.sh.row(tr)[3] !== '6') fail('typed card Update: ' + JSON.stringify(T.sh.row(tr)));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
