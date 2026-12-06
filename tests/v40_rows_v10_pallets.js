// ROWS (recheck 5, item 3): against the live v10 (git 258f790: a photo save is checked by column B only, then AV–BJ is
// rewritten), two pallets of one customer and carrier ("DELIVERED BY XPO", no number): b3 still has photos to save when
// a row above is deleted by hand, so pallet B's row (same customer and tracking, weight and contents differ: two fields)
// is at b3's old number now. The save's row check must use the sheet check's own rule, not a likeness: never B's row
// while b3's own row is elsewhere in the day, nor a row with another phone's photo links (v40 round 5: it passed, and B's
// links were replaced by b3's photos). Variants: B a card here whose weight was fixed by hand ('edit'), or another
// phone's box not on this phone ('other'); a box of today and of yesterday (the start-up retry runs before that day's
// sync); and ('both') b3's own row typed over too, so no row holds it exactly any more: its photos wait (rowLost).
const P = require('./lib_p4.js'), { G, L, G6 } = P;
const NAME = 'v40_rows_v10_pallets';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  for (const variant of ['today-edit', 'yesterday-edit', 'today-other', 'yesterday-other', 'yesterday-both']) {
    let t;
    try {
      const [when, kind] = variant.split('-');
      const boxDay = when === 'today' ? G.today() : G.daysAgo(1);
      const r = await P.boot({ v10: true, day: boxDay, props: { NEXT_ROW: '103' } }), be = r.be, ctl = r.ctl;
      t = r.t;
      await L.waitFor(t, 'PACE.ready || PACE.off', 15000).catch(() => {});
      if (be.version !== 10) throw new Error('not the live v10 backend: ' + be.version);
      const TRK = 'DELIVERED BY XPO';
      const b3 = G.sentBox({ id: 'b3', seq: 3, day: boxDay, sheetRow: 101, photosLinked: false, linkError: 'No connection to the backend. Check your signal and try again.', linkErrAt: Date.now() - 1000,
        row: { customer: 'ACME CORP', tracking: TRK, weight: '300', shipper: 'XPO', contents: 'DESKS (1 TOTAL)' } });
      const b4 = G.sentBox({ id: 'b4', seq: 4, day: boxDay, sheetRow: 102, photosLinked: true, linkedBv: 10,
        row: { customer: 'ACME CORP', tracking: TRK, weight: '280', shipper: 'XPO', contents: 'CHAIRS (1 TOTAL)' } });
      const theirs = [1, 2, 3, 4, 5].map(i => ({ id: `B4DRIVEFILE${i}xxxxxxxxxxxxxxxxxx`, label: i === 1 ? 'LABEL 1' : `INSIDE ${i - 1}` }));
      G6.boxRow(be.sh, 100, boxDay, ['STRAY ROW', 'TBA909090909090', '1', '2', 'AMAZON', 'NO INVOICE', 'CUP (1 TOTAL)']);
      const b3cells = b3.sentCells.slice(0, 7), b4cells = b4.sentCells.slice(0, 7);
      if (kind === 'both') b3cells[3] = '310';                      // b3's own weight fixed by hand as well
      if (kind === 'edit') b4cells[3] = '285';                      // pallet B's weight fixed by hand
      G6.boxRow(be.sh, 101, boxDay, b3cells);
      G6.boxRow(be.sh, 102, boxDay, b4cells, theirs);
      const boxes = [Object.assign(b3, { photos: ['b3p0', 'b3p1'] })];
      if (kind === 'edit') boxes.push(Object.assign(b4, { photos: [] }));   // other / both: B was sent by another phone
      await G.inject(t, [{ id: 'b3p0', shape: 'L1', kind: 'label', box: 'b3' }, { id: 'b3p1', shape: 'A', kind: 'item', box: 'b3' }], boxes);
      await t.page.evaluate(() => { localStorage.setItem('autoSend', '0'); localStorage.setItem('nextRowSeen', '103'); });
      be.sh.deleteRows(100, 1);                                     // the stray row deleted by hand: B is at 101 now
      await G.reload(t);
      await L.waitFor(t, 'S.ready', 15000);
      await L.waitFor(t, 'S.boxes.get("b3") && S.boxes.get("b3").photosLinked', kind === 'both' ? 8000 : 25000).catch(() => {});
      await G.idle(t);
      await t.page.waitForTimeout(1500);
      const next = P.linked(be, 101);
      if (JSON.stringify(next) !== JSON.stringify(theirs.map(x => x.id))) fail(`${variant}: B's row 101 links now ${JSON.stringify(next)} (its 5 were replaced)`);
      if (ctl.bodies.some(x => x.op === 'photos' && +x.row === 101)) fail(`${variant}: a photo save was sent to row 101 (B's)`);
      const s = await t.ev('JSON.stringify((b => ({ row: b.sheetRow, linked: !!b.photosLinked, lost: !!b.rowLost, err: b.linkError || "" }))(S.boxes.get("b3")))').then(JSON.parse);
      if (kind === 'both') {
        if (s.linked || ctl.bodies.some(x => x.op === 'photos')) fail(`${variant}: b3's photos went somewhere: ${JSON.stringify(s)} ${JSON.stringify(ctl.bodies.filter(x => x.op === 'photos').map(x => x.row))}`);
      } else if (s.row !== 100 || !s.linked || P.linked(be, 100).length !== 2) fail(`${variant}: b3 at row ${s.row}, photos ${s.linked ? 'saved' : 'not saved: ' + s.err}, row 100 links ${P.linked(be, 100).length}`);
      if (t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e)).length) fail(`${variant}: page errors ` + JSON.stringify(t.errs));
    } catch (e) { fail(`${variant}: exception ` + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (t) await t.close(); }
  }
  L.report(NAME, ok, why);
})();
