// ROWS (recheck 4, item 11): against the live backend v10 (git 258f790: a photo save is checked by column B only, then
// AV–BJ is rewritten), a box whose tracking has no number ("DELIVERED BY ACME FURNITURE") still has photos to save when
// a row above it is deleted by hand; the row now at its old number is a neighbour's with the same tracking text. At the
// next start its save must not go there (v40 before: the start-up retry replaced the neighbour's 5 links with this
// box's photos, marked them saved, and the box's own row never got them). Its photos go to its own row once the sync
// has followed it — for a box of today, and for one of yesterday (its day not on screen).
const P = require('./lib_p4.js'), { G, L, G6 } = P;
const NAME = 'v40_rows_v10_weak_photos';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  for (const variant of ['today', 'yesterday']) {
    let t;
    try {
      const boxDay = variant === 'today' ? G.today() : G.daysAgo(1);
      const r = await P.boot({ v10: true, day: boxDay, props: { NEXT_ROW: '103' } }), be = r.be, ctl = r.ctl;
      t = r.t;
      await L.waitFor(t, 'PACE.ready || PACE.off', 15000).catch(() => {});
      if (be.version !== 10) throw new Error('not the live v10 backend: ' + be.version);
      const ACME = 'DELIVERED BY ACME FURNITURE';
      const b3 = G.sentBox({ id: 'b3', seq: 3, day: boxDay, sheetRow: 101, photosLinked: false, linkError: 'No connection to the backend. Check your signal and try again.', linkErrAt: Date.now() - 1000,
        row: { customer: 'ANNA LEE', tracking: ACME, weight: '30', shipper: 'ACME', contents: 'SOFA (1 TOTAL)' } });
      const b4 = G.sentBox({ id: 'b4', seq: 4, day: boxDay, sheetRow: 102, photosLinked: true, linkedBv: 10,
        row: { customer: 'BOB RAY', tracking: ACME, weight: '12', shipper: 'ACME', contents: 'CHAIR (1 TOTAL)' } });
      const theirs = [1, 2, 3, 4, 5].map(i => ({ id: `B4DRIVEFILE${i}xxxxxxxxxxxxxxxxxx`, label: i === 1 ? 'LABEL 1' : `INSIDE ${i - 1}` }));
      G6.boxRow(be.sh, 100, boxDay, ['STRAY ROW', 'TBA909090909090', '1', '2', 'AMAZON', 'NO INVOICE', 'CUP (1 TOTAL)']);
      G6.boxRow(be.sh, 101, boxDay, b3.sentCells.slice(0, 7));
      G6.boxRow(be.sh, 102, boxDay, b4.sentCells.slice(0, 7), theirs);
      await G.inject(t, [{ id: 'b3p0', shape: 'L1', kind: 'label', box: 'b3' }, { id: 'b3p1', shape: 'A', kind: 'item', box: 'b3' }], [Object.assign(b3, { photos: ['b3p0', 'b3p1'] }), Object.assign(b4, { photos: [] })]);
      await t.page.evaluate(() => { localStorage.setItem('autoSend', '0'); localStorage.setItem('nextRowSeen', '103'); });
      be.sh.deleteRows(100, 1);                                          // overnight: the stray row deleted by hand
      await G.reload(t);
      await L.waitFor(t, 'S.ready', 15000);
      await L.waitFor(t, 'S.boxes.get("b3") && S.boxes.get("b3").photosLinked', 25000).catch(() => {});
      await G.idle(t);
      const mine = P.linked(be, 100), next = P.linked(be, 101);
      if (JSON.stringify(next) !== JSON.stringify(theirs.map(x => x.id))) fail(`${variant}: BOB RAY's row 101 links now ${JSON.stringify(next)} (its 5 were replaced)`);
      if (mine.length !== 2) fail(`${variant}: b3's own row 100 has ${mine.length} links`);
      const s = await t.ev('JSON.stringify((b => ({ row: b.sheetRow, linked: !!b.photosLinked, err: b.linkError || "" }))(S.boxes.get("b3")))').then(JSON.parse);
      if (s.row !== 100 || !s.linked) fail(`${variant}: b3 at row ${s.row}, photos ${s.linked ? 'saved' : 'not saved: ' + s.err}`);
      if (ctl.bodies.some(x => x.op === 'photos' && +x.row === 101)) fail(`${variant}: a photo save was sent to row 101 (BOB RAY's)`);
      if (G.L && t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e)).length) fail(`${variant}: page errors ` + JSON.stringify(t.errs));
    } catch (e) { fail(`${variant}: exception ` + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (t) await t.close(); }
  }
  L.report(NAME, ok, why);
})();
