// ROWS (recheck 3): boxes whose tracking can't find their row — a vendor's name with no number ("DELIVERED BY ACME
// FURNITURE", two of them for one customer) and two pallets of one BOL — follow rows inserted or deleted by hand by
// their cells: none binds to the neighbour now at its old row number or takes that row's cells over, no row comes back
// as a second card, and photos waiting to be saved go to the box's own row. (v40 before: the box at the old number
// kept the neighbour's row, took its cells, and its photos and Update went there; its own row came back as a card.)
// When a box's own row is deleted, it keeps its cells, and neither its photos nor its Update go to the row now at its
// number. Runs the app against backend/Code.gs itself (v11: photo saves checked against A–G).
const path = require('path');
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G6 = require('./lib_g6.js');
const NAME = 'v40_rows_weak_shift';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const day = G.today();
    const be = G6.loadBackend({ file: path.resolve(process.env.REPO || path.resolve(__dirname, '..'), 'backend', 'Code.gs'), props: { NEXT_ROW: '105', LAST_SEP: JSON.stringify({ row: 99, day }) } });
    const ctl = { blockPhotos: true }, base = G6.harnessBackend(be, ctl);
    ctl.hook = (op) => (op === 'photos' && ctl.blockPhotos ? 'ABORT' : undefined);
    t = await start({ repo: process.env.REPO || path.resolve(__dirname, '..'), backend: base });
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const ACME = 'DELIVERED BY ACME FURNITURE', XPO = 'DELIVERED BY XPO BOL: 55501';
    const who = {
      a: ['ANNA LEE', ACME, '30', 'SOFA (1 TOTAL)', 100],
      b: ['ANNA LEE', ACME, '12', 'CHAIR (1 TOTAL)', 101],          // same customer, same vendor: two fields differ from a
      p1: ['BOB RAY', XPO, '40', 'TABLE (1 TOTAL)', 102],
      p2: ['BOB RAY', XPO, '40', 'TABLE TOP (1 TOTAL)', 103],        // the other pallet of the same BOL
      c: ['CARL DOE', 'TBA444444444444', '5', 'MUG (1 TOTAL)', 104],
    };
    G6.sepRow(be.sh, 99, day);
    const bx = []; let seq = 0;
    for (const [id, [customer, tracking, weight, contents, row]] of Object.entries(who)) {
      const b = G.G2.sentBox({ id, seq: ++seq, sheetRow: row, linkedBv: 11, row: { customer, tracking, weight, shipper: 'AMAZON', contents }, photosLinked: id !== 'b' });
      if (id === 'b') Object.assign(b, { linkError: 'No connection to the backend. Check your signal and try again.', linkErrAt: Date.now() });
      bx.push(b);
      G6.boxRow(be.sh, row, day, b.sentCells.slice(0, 7));
    }
    await G.setLs(t, { autoSend: '0', nextRowSeen: '105' });
    await G.seed(t, bx);
    await t.ev('syncDay()'); await G.idle(t);
    const check = async (label, want) => {
      const all = await G.boxes(t), by = id => all.find(x => x.id === id);
      for (const [id, row] of Object.entries(want)) {
        const x = by(id), [customer, tracking, weight] = who[id];
        if (!x) { fail(`${label}: card ${id} gone`); continue; }
        if (x.customer !== customer || x.tracking !== tracking || x.weight !== weight) fail(`${label}: card ${id} now shows ${x.customer} / ${x.tracking} / ${x.weight}`);
        if (row != null && x.sheetRow !== row) fail(`${label}: card ${id} (${customer} ${weight}) points at row ${x.sheetRow}, its row is ${row}`);
      }
      return all;
    };
    let all = await check('start', { a: 100, b: 101, p1: 102, p2: 103, c: 104 });
    if (all.some(x => x.imported)) fail('start: extra cards ' + JSON.stringify(all.filter(x => x.imported)));
    // The office inserts a hand-typed row above them (the same vendor): every row moves down one.
    be.sh.insertRowsBefore(100, 1);
    G6.boxRow(be.sh, 100, day, ['ZED HAND', ACME, '1', '5', 'ACME', 'NO INVOICE', 'LAMP (1 TOTAL)']);
    ctl.blockPhotos = false;                                           // b's photos can be saved now
    const n0 = ctl.bodies.length;                                      // (b's save tried before at its row 101: blocked)
    await t.ev('syncDay()'); await G.idle(t);
    all = await check('after the insert', { a: 101, b: 102, p1: 103, p2: 104, c: 105 });
    const extra = all.filter(x => x.imported);
    if (extra.length !== 1 || extra[0].customer !== 'ZED HAND' || extra[0].sheetRow !== 100) fail('after the insert: new cards ' + JSON.stringify(extra.map(x => [x.customer, x.weight, x.sheetRow])));
    await L.waitFor(t, 'S.boxes.get("b").photosLinked', 15000).catch(() => {}); await G.idle(t);
    const sends = ctl.bodies.slice(n0).filter(x => x.op === 'photos').map(x => x.row);
    if (JSON.stringify(sends) !== '[102]') fail('b\'s photos went to rows ' + JSON.stringify(sends) + ' (its row is 102)');
    if (!be.sh.get(102, 48) || be.sh.get(101, 48) || be.sh.get(100, 48)) fail('photo links: row 100 ' + !!be.sh.get(100, 48) + ', 101 ' + !!be.sh.get(101, 48) + ', 102 ' + !!be.sh.get(102, 48));
    if (ctl.bodies.some(x => x.op === 'photos' && !Array.isArray(x.expectCells))) fail('photo save sent without expectCells');
    // The office deletes the hand row and a's row: a's row is gone; the rest move up two.
    be.sh.deleteRows(100, 2);
    await t.ev('syncDay()'); await G.idle(t);
    all = await check('after the delete', { b: 100, p1: 101, p2: 102, c: 103 });
    await check('after the delete', { a: null });
    if (all.filter(x => x.imported).length > 1) fail('after the delete: new cards ' + JSON.stringify(all.filter(x => x.imported).map(x => [x.customer, x.sheetRow])));
    // a now points at a row that holds p1: no photo of it and no Update of it goes there.
    const before101 = be.sh.row(101).join('|'), n1 = ctl.bodies.length;
    await t.ev('relinkAfterEdit("a")'); await G.idle(t);
    await t.ev('patchBox("a", x => { x.row.weight = "31"; x.edited.weight = true; })'); await G.idle(t);
    await t.ev('updateRows("a")'); await G.idle(t);
    if (be.sh.row(101).join('|') !== before101) fail('row 101 (p1) was written: ' + be.sh.row(101).join('|'));
    if (be.sh.get(101, 48)) fail('a\'s photos linked on p1\'s row 101');
    if (ctl.bodies.slice(n1).some(x => (x.op === 'photos' || x.op === 'update') && +x.row === 101)) fail('a write was sent to row 101: ' + JSON.stringify(ctl.bodies.slice(n1).filter(x => +x.row === 101).map(x => x.op)));

    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
