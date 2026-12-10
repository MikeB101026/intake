// ROWS (recheck 6 item 0; recheck 7 items 0 and 1; box codes, v40 fix 8): a box's row is the log's last; the office
// deletes it, then a new row lands at its old number. A box's code died with its row: the box is gone (nothing is
// written for it), and the new row at its number is someone else's — it gets nothing from this phone:
//  1) a vendor-name box (ACME / DELIVERED BY XPO / 300 / DESKS, photos waiting): another phone appends ACME / XPO / 280 /
//     CHAIRS and saves its photo. That row comes in as that phone's card (its code); its link stays; this box's card
//     keeps its own fields, says its row is no longer in the sheet, and offers no Update.
//  2) a BOL pallet next to another phone's pallet of the same BOL: the office types the next pallet (TABLES) into the
//     deleted row's number by hand: a typed card; nothing written (recheck 7 item 0).
//  3) a numbered box (1Z…784): another phone appends the same customer with 1Z…432 at its number (recheck 7 item 1).
// The live v10 (258f790): WAIT — no box is ever "gone" (v10 can't say), nothing is written after the send, the other
// phone's link stays.
// (v40 before: the box took the new row over by likeness or by number; its photos and Update went there — on v10 its
// save erased the other phone's link.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_lost_own_number';
(async () => {
  let ok = true, why = '';
  for (const v of [11, 10]) {
    const fail = m => { ok = false; why += `v${v}: ${m}; `; };
    let T;
    try {
      T = await I.open({ v });
      const scen = [
        { tag: '1', id: 'boxa', row: { customer: 'ACME', tracking: 'DELIVERED BY XPO', weight: '300', contents: 'DESKS (1 TOTAL)' }, theirs: ['ACME', 'DELIVERED BY XPO', '1', '280', 'UPS', 'NO INVOICE', 'CHAIRS (1 TOTAL)'] },
        { tag: '2', id: 'boxp', row: { customer: 'ACME', tracking: 'DELIVERED BY XPO BOL 55443322', weight: '300', contents: 'DESKS (1 TOTAL)' }, hand: ['ACME', 'DELIVERED BY XPO BOL 55443322', '1', '280', 'UPS', 'NO INVOICE', 'TABLES (1 TOTAL)'] },
        { tag: '3', id: 'boxn', row: { customer: 'ACME', tracking: '1Z999AA10123456784', weight: '20', contents: 'DESKS (1 TOTAL)' }, theirs: ['ACME', '1Z999AA10198765432', '1', '12', 'UPS', 'NO INVOICE', 'CHAIRS (1 TOTAL)'] }];
      for (const s of scen) {
        const rows = await I.sendBoxes(T, [{ id: s.id, seq: +s.tag, row: s.row }], { holdPhotos: true });
        let n = rows[s.id];
        if (!n) throw new Error(`setup ${s.tag}: not sent`);
        if (s.tag === '2') {                                     // the other pallet of its BOL, typed in above it (a repeat is never appended)
          T.sh.insertRowsBefore(n, 1); I.G6.boxRow(T.sh, n, T.day, ['ACME', 'DELIVERED BY XPO BOL 55443322', '1', '250', 'UPS', 'NO INVOICE', 'CHAIRS (1 TOTAL)']); n++;
        }
        await I.settle(T);
        T.sh.deleteRows(n, 1);                                   // the office deletes the box's row (the log's last)
        await I.sync(T);
        let o = null;
        if (s.theirs) o = I.other(T, { id: 'phone2' + s.id, cells: s.theirs });
        else { I.G6.boxRow(T.sh, n, T.day, s.hand); T.be.props.set('NEXT_ROW', String(n + 1)); }
        const at = o ? o.row : n;
        if (at !== n) throw new Error(`setup ${s.tag}: the new row is at ${at}, not ${n}`);
        const there = I.snap(T.sh, n), m0 = I.mark(T);
        await I.settle(T);
        // its photos and a change wait (as if a photo was added): nothing of them may go
        await T.t.ev(`patchBox(${JSON.stringify(s.id)}, x => { x.row.weight = "305"; x.edited.weight = true; x.photosLinked = false; x.savedIds = []; }).then(() => updateRows(${JSON.stringify(s.id)})).then(() => 1)`); await G.idle(T.t, 60000);
        await I.settle(T);
        const b = await I.st(T.t, s.id), w = I.writes(T, m0).filter(x => x.op !== 'append');
        if (I.snap(T.sh, n) !== there) fail(`${s.tag}) row ${n} was written: ${I.snap(T.sh, n)}`);
        if (w.some(x => x.op === 'photos' || x.op === 'update' || (x.stamp && x.stamp.startsWith(s.id + '.')))) fail(`${s.tag}) writes for the box: ${JSON.stringify(w.map(x => [x.op, x.row]))}`);
        if (b.w !== '305' || b.c !== 'ACME' || b.linked) fail(`${s.tag}) the box's card: ${JSON.stringify({ w: b.w, linked: b.linked })}`);
        if (o && o.link && !I.linksAt(T.sh, n).includes(o.link)) fail(`${s.tag}) the other phone's link is gone: ${I.linksAt(T.sh, n)}`);
        const cs = (await I.cards(T.t, T.day)).filter(x => x.row === n && x.id !== s.id);
        if (v === 11) {
          if (b.state !== 'gone' || b.why !== 'deleted') fail(`${s.tag}) the box: ${JSON.stringify({ state: b.state, why: b.why })}`);
          if (cs.length !== 1 || cs[0].state !== (o ? 'ok' : 'typed') || (o && cs[0].rid !== o.stamp)) fail(`${s.tag}) row ${n}'s card: ${JSON.stringify(cs)}`);
          const text = await I.cardText(T.t, s.id);
          if (!/Its row is no longer in the sheet — deleted or emptied by hand \(it was row \d+/.test(text) || /Update sheet row/.test(text)) fail(`${s.tag}) the card: ${text.slice(0, 300)}`);
        } else if (b.state === 'gone') fail(`${s.tag}) a box is gone on v10`);
      }
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
      if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
