// ROWS (recheck 5, item 0): a box whose tracking has no number ("DELIVERED BY XPO") loses its row (the office deleted
// it: rowLost, right). Then another phone sends a pallet of the same customer and carrier that differs in two fields
// (weight, contents), with its own photo link, at the next row. That row is new to this phone: it was never this box's.
// The box must stay rowLost (no row is provably its own) — never take that row over by likeness: its card keeps its own
// fields, no photo save and no Update goes to that row, and the other phone's link stays (v40 round 5: the box moved
// onto the new row, took its cells, and saved its photos there — on the live v10 they replaced the other phone's link;
// an Update wrote the box's weight into that row). A second new row that differs in one field only: the same.
// Runs against backend/Code.gs itself (v11) and the live v10 (git 258f790).
const path = require('path');
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G6 = require('./lib_g6.js'), P = require('./lib_p4.js');
const NAME = 'v40_rows_fit_new_row';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  for (const v of [11, 10]) {
    let t;
    try {
      const day = G.today(), REPO = process.env.REPO || path.resolve(__dirname, '..');
      const be = G6.loadBackend(Object.assign(v === 10 ? { src: P.v10src() } : { file: path.resolve(REPO, 'backend', 'Code.gs') }, { props: { NEXT_ROW: '102', LAST_SEP: JSON.stringify({ row: 99, day }) } }));
      const ctl = { blockPhotos: true }, base = G6.harnessBackend(be, ctl);
      ctl.hook = op => (op === 'photos' && ctl.blockPhotos ? 'ABORT' : undefined);
      t = await start({ repo: REPO, backend: base });
      await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
      const XPO = 'DELIVERED BY XPO';
      G6.sepRow(be.sh, 99, day);
      const a = G.G2.sentBox({ id: 'a', seq: 1, sheetRow: 100, linkedBv: v, row: { customer: 'ACME CO', tracking: XPO, weight: '300', shipper: 'XPO', contents: 'DESKS (1 TOTAL)' }, photosLinked: false,
        linkError: 'No connection to the backend. Check your signal and try again.', linkErrAt: Date.now() });
      const c = G.G2.sentBox({ id: 'c', seq: 2, sheetRow: 101, linkedBv: v, row: { customer: 'CARL DOE', tracking: 'TBA444444444444', weight: '5', shipper: 'AMAZON', contents: 'MUG (1 TOTAL)' }, photosLinked: true });
      for (const b of [a, c]) G6.boxRow(be.sh, b.sheetRow, day, b.sentCells.slice(0, 7));
      await G.setLs(t, { autoSend: '0', nextRowSeen: '102' });
      await G.seed(t, [a, c]);
      await t.ev('syncDay()'); await G.idle(t);
      const st = () => t.ev('JSON.stringify((b => ({ row: b.sheetRow, lost: !!b.rowLost, w: b.row.weight, contents: b.row.contents, linked: !!b.photosLinked }))(S.boxes.get("a")))').then(JSON.parse);
      // the office deletes a's row: a has no row now
      be.sh.deleteRows(100, 1);
      await t.ev('syncDay()'); await G.idle(t);
      if (!(await st()).lost) fail(`v${v}: setup: a not rowLost after its row was deleted`);
      // another phone's pallet B at row 101 (two fields differ from a), with that phone's photo link
      const theirs = [{ id: 'PHONE2LABELFILE0001xxxxxx', label: 'LABEL 1' }];
      G6.boxRow(be.sh, 101, day, ['ACME CO', XPO, '1', '280', 'XPO', 'NO INVOICE', 'CHAIRS (1 TOTAL)'], theirs);
      ctl.blockPhotos = false;
      const n0 = ctl.bodies.length, row101 = be.sh.row(101).join('|');
      await t.ev('syncDay()'); await G.idle(t);
      await t.ev('retryLinks(true)'); await G.idle(t);
      // and a hand-typed row of the same pallet kind at 102 (one field differs from a), no links
      G6.boxRow(be.sh, 102, day, ['ACME CO', XPO, '1', '301', 'XPO', 'NO INVOICE', 'DESKS (1 TOTAL)']);
      const row102 = be.sh.row(102).join('|');
      await t.ev('syncDay()'); await G.idle(t);
      await t.ev('retryLinks(true)'); await G.idle(t);
      const s = await st();
      if (s.row === 101 || s.row === 102 || !s.lost) fail(`v${v}: a took a row that was never its own: ${JSON.stringify(s)}`);
      if (s.w !== '300' || !/DESKS/.test(s.contents)) fail(`v${v}: a's card took another row's fields: ${s.w} / ${s.contents}`);
      const sends = ctl.bodies.slice(n0).filter(x => x.op === 'photos').map(x => +x.row);
      if (sends.length) fail(`v${v}: photo saves sent to rows ${JSON.stringify(sends)}`);
      if (JSON.stringify(P.linked(be, 101)) !== JSON.stringify(theirs.map(x => x.id))) fail(`v${v}: row 101's links now ${JSON.stringify(P.linked(be, 101))}`);
      // an Update from a's card never writes those rows
      await t.ev('patchBox("a", x => { x.row.weight = "305"; x.edited.weight = true; })'); await G.idle(t);
      const n1 = ctl.bodies.length;
      await t.ev('updateRows("a")'); await G.idle(t);
      if (ctl.bodies.slice(n1).some(x => (x.op === 'update' || x.op === 'photos') && [101, 102].includes(+x.row))) fail(`v${v}: Update wrote to another row: ` + JSON.stringify(ctl.bodies.slice(n1).filter(x => x.op === 'update').map(x => x.row)));
      if (be.sh.row(101).join('|') !== row101 || be.sh.row(102).join('|') !== row102) fail(`v${v}: rows 101/102 changed: ${be.sh.row(101).join('|')} / ${be.sh.row(102).join('|')}`);
      if (G.pageErrors(t).length) fail(`v${v}: page errors ` + JSON.stringify(G.pageErrors(t)));
    } catch (e) { fail(`v${v}: exception ` + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (t) await t.close(); }
  }
  L.report(NAME, ok, why);
})();
