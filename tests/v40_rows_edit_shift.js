// ROWS (recheck 4, items 0 and 2; recheck 5, item 0): the office types over a box's row AND inserts or deletes a row
// above it in one sync window (the phone locked meanwhile). No box may bind to a row that isn't provably its own:
//  A) boxes whose tracking has no number (two of one customer and vendor, both rows' weights fixed by hand) and a
//     hand-typed row of the same vendor inserted above them: no row holds either box for sure now — its own row moved
//     AND typed over can't be told from another phone's new row or a hand-typed one (recheck 5, item 0) — so neither
//     takes a row over (rowLost): each card keeps its fields, no photo goes anywhere, and the card says why. The hand row
//     comes in as its own card; the two edited rows (maybe theirs) don't come in as second cards. (v40 before round 5:
//     the first box stayed on its old number, took the hand row's cells, and its photos and Update went into that row;
//     round 5 let each follow its edited row by likeness — which also took another phone's new row: item 0.)
//  B) a's real row deleted and another hand row typed in at b's number: neither takes it over (still rowLost) — no photo
//     and no Update goes to that row.
//  C) numbered boxes of one customer: the row above deleted and both weights fixed: each follows its own number (v40
//     before: the first stayed on its old number and took the next box's row, photos and all).
//  D) a box whose tracking had no number gets its customer and tracking typed over in place (the rest as sent): it keeps
//     its row and takes the fix — one card for the row, its photos saved there (v40 before: rowLost, and the row came
//     back as a second card).
// Runs the app against backend/Code.gs itself (v11).
const path = require('path');
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G6 = require('./lib_g6.js');
const NAME = 'v40_rows_edit_shift';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const day = G.today(), REPO = process.env.REPO || path.resolve(__dirname, '..');
    const be = G6.loadBackend({ file: path.resolve(REPO, 'backend', 'Code.gs'), props: { NEXT_ROW: '107', LAST_SEP: JSON.stringify({ row: 99, day }) } });
    const ctl = { blockPhotos: true }, base = G6.harnessBackend(be, ctl);
    ctl.hook = op => (op === 'photos' && ctl.blockPhotos ? 'ABORT' : undefined);
    t = await start({ repo: REPO, backend: base });
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const ACME = 'DELIVERED BY ACME FURNITURE';
    const who = {
      w: ['NO NAME ON LABEL', 'DELIVERED BY VENDOR', '7', 'BRAVO SOCK (1 TOTAL)', 100, true],
      z: ['DORA DIAZ', 'TBA555555555551', '3', 'LAMP (1 TOTAL)', 101, false],
      n1: ['ACME CO', '1Z999AA10123456111', '10', 'DESK (1 TOTAL)', 102, true],
      n2: ['ACME CO', '1Z999AA10123456222', '13', 'CHAIR (1 TOTAL)', 103, false],
      a: ['ANNA LEE', ACME, '30', 'SOFA (1 TOTAL)', 104, true],
      b: ['ANNA LEE', ACME, '12', 'CHAIR (1 TOTAL)', 105, false],     // same customer and vendor: two fields differ from a
      c: ['CARL DOE', 'TBA444444444444', '5', 'MUG (1 TOTAL)', 106, false],
    };
    G6.sepRow(be.sh, 99, day);
    const bx = []; let seq = 0;
    for (const [id, [customer, tracking, weight, contents, row, waits]] of Object.entries(who)) {
      const b = G.G2.sentBox({ id, seq: ++seq, sheetRow: row, linkedBv: 11, row: { customer, tracking, weight, shipper: 'AMAZON', contents }, photosLinked: !waits });
      if (waits) Object.assign(b, { linkError: 'No connection to the backend. Check your signal and try again.', linkErrAt: Date.now() });
      bx.push(b);
      G6.boxRow(be.sh, row, day, b.sentCells.slice(0, 7));
    }
    await G.setLs(t, { autoSend: '0', nextRowSeen: '107' });
    await G.seed(t, bx);
    await t.ev('syncDay()'); await G.idle(t);
    const all = () => G.boxes(t), by = async id => (await all()).find(x => x.id === id);
    const st = id => t.ev(`JSON.stringify((b => ({ rowLost: !!b.rowLost, linked: !!b.photosLinked, err: b.linkError || '' }))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
    const linksAt = r => !!be.sh.get(r, 48);
    if ((await all()).some(x => x.imported)) fail('start: extra cards ' + JSON.stringify((await all()).filter(x => x.imported)));

    // A) weights of a and b fixed by hand, and a hand row of the same vendor inserted above them, in one sync window
    be.sh.set(104, 4, 32); be.sh.set(105, 4, 14);
    be.sh.insertRowsBefore(104, 1);
    G6.boxRow(be.sh, 104, day, ['ZED HAND', ACME, '1', '5', 'ACME', 'NO INVOICE', 'LAMP (1 TOTAL)']);
    ctl.blockPhotos = false;
    const n0 = ctl.bodies.length;
    await t.ev('syncDay()'); await G.idle(t);
    await L.waitFor(t, 'S.boxes.get("a").photosLinked', 15000).catch(() => {}); await G.idle(t);
    for (const [id, row, weight, cust] of [['a', 104, '30', 'ANNA LEE'], ['b', 105, '12', 'ANNA LEE'], ['c', 107, '5', 'CARL DOE']]) {
      const x = await by(id);
      if (x.sheetRow !== row || x.weight !== weight || x.customer !== cust) fail(`A: card ${id} is ${x.customer} / ${x.weight} at row ${x.sheetRow} (expected ${cust} / ${weight} at ${row}, taking no row over)`);
    }
    if (!(await st('a')).rowLost || !(await st('b')).rowLost) fail('A: a or b not marked rowLost (no row holds it for sure): ' + JSON.stringify([await st('a'), await st('b')]));
    await t.ev('S.expanded.add("a"), render(), 1');
    if (!/can’t be found for sure/.test(await t.page.evaluate(() => (document.querySelector('[data-id="a"]') || {}).textContent || ''))) fail('A: the card of a does not say its row cannot be found');
    let extra = (await all()).filter(x => x.imported);
    if (extra.length !== 1 || extra[0].customer !== 'ZED HAND' || extra[0].sheetRow !== 104) fail('A: new cards ' + JSON.stringify(extra.map(x => [x.customer, x.weight, x.sheetRow])));
    const sendsA = ctl.bodies.slice(n0).filter(x => x.op === 'photos').map(x => x.row);
    if (sendsA.length || linksAt(104) || linksAt(105) || linksAt(106)) fail(`A: photos went to rows ${JSON.stringify(sendsA)} (links at 104 ${linksAt(104)}, 105 ${linksAt(105)}, 106 ${linksAt(106)})`);
    const nA = ctl.bodies.length, rowsA = [104, 105, 106].map(r => be.sh.row(r).join('|')).join('/');
    await t.ev('patchBox("b", x => { x.row.weight = "13"; x.edited.weight = true; })'); await G.idle(t);
    await t.ev('updateRows("b")'); await G.idle(t);
    if (ctl.bodies.slice(nA).some(x => x.op === 'update') || [104, 105, 106].map(r => be.sh.row(r).join('|')).join('/') !== rowsA) fail('A: an Update of b wrote a row');
    await t.ev('patchBox("b", x => { x.row.weight = "12"; delete x.edited.weight; })'); await G.idle(t);

    // B) a's (edited) row deleted, and another hand row of the vendor typed in at that number (b's)
    be.sh.deleteRows(105, 1);
    be.sh.insertRowsBefore(105, 1);
    G6.boxRow(be.sh, 105, day, ['YVES HAND', ACME, '1', '9', 'ACME', 'NO INVOICE', 'TABLE (1 TOTAL)']);
    await t.ev('syncDay()'); await G.idle(t);
    const a2 = await by('a'), b2 = await by('b');
    if (a2.customer !== 'ANNA LEE' || a2.weight !== '30') fail(`B: a took a row over: ${a2.customer} / ${a2.weight}`);
    if (b2.customer !== 'ANNA LEE' || b2.weight !== '12') fail(`B: b took the row at its number: ${b2.customer} / ${b2.weight}`);
    if (!(await st('a')).rowLost || !(await st('b')).rowLost) fail('B: a or b not marked rowLost');
    if (!(await all()).some(x => x.imported && x.customer === 'YVES HAND' && x.sheetRow === 105)) fail('B: the hand row isn\'t its own card');
    const before105 = be.sh.row(105).join('|'), n1 = ctl.bodies.length;
    await t.ev('relinkAfterEdit("a")'); await G.idle(t);
    await t.ev('patchBox("a", x => { x.row.weight = "31"; x.edited.weight = true; })'); await G.idle(t);
    await t.ev('updateRows("a")'); await G.idle(t);
    if (be.sh.row(105).join('|') !== before105 || linksAt(105)) fail('B: YVES\'s row 105 was written: ' + be.sh.row(105).join('|'));
    if (ctl.bodies.slice(n1).some(x => (x.op === 'photos' || x.op === 'update') && +x.row === 105)) fail('B: a write was sent to row 105');

    // C) z's row (101) deleted, and the weights of n1's and n2's rows fixed by hand
    be.sh.set(102, 4, 11); be.sh.set(103, 4, 15);
    be.sh.deleteRows(101, 1);
    const links102 = be.sh.get(102, 48) || '', n2 = ctl.bodies.length;
    await t.ev('syncDay()'); await G.idle(t);
    await L.waitFor(t, 'S.boxes.get("n1").photosLinked', 15000).catch(() => {}); await G.idle(t);
    const c1 = await by('n1'), c2 = await by('n2');
    if (c1.sheetRow !== 101 || c1.tracking !== who.n1[1] || c1.weight !== '11') fail(`C: n1 is ${c1.tracking} / ${c1.weight} at row ${c1.sheetRow} (its row is 101)`);
    if (c2.sheetRow !== 102 || c2.tracking !== who.n2[1] || c2.weight !== '15') fail(`C: n2 is ${c2.tracking} / ${c2.weight} at row ${c2.sheetRow} (its row is 102)`);
    const sendsC = ctl.bodies.slice(n2).filter(x => x.op === 'photos').map(x => +x.row);
    if (!sendsC.includes(101) || sendsC.includes(102) || !linksAt(101) || (be.sh.get(102, 48) || '') !== links102) fail(`C: n1's photos went to rows ${JSON.stringify(sendsC)} (its row is 101)`);
    if (!(await st('n1')).linked) fail('C: n1\'s photos not saved: ' + (await st('n1')).err);

    // D) w's customer and tracking typed over in place (the rest as it sent it)
    be.sh.set(100, 1, 'JOHN SMITH'); be.sh.set(100, 2, 'DELIVERED BY XPO BOL: 88123');
    await t.ev('syncDay()'); await G.idle(t);
    await t.ev('syncDay()'); await G.idle(t);
    const on100 = (await all()).filter(x => x.sheetRow === 100);
    if (on100.length !== 1 || on100[0].id !== 'w' || on100[0].customer !== 'JOHN SMITH') fail('D: row 100 cards ' + JSON.stringify(on100.map(x => [x.id, x.customer, x.imported])));
    if ((await st('w')).rowLost) fail('D: w marked rowLost');
    await t.ev('patchBox("w", x => { linkFresh(x); }).then(() => { retryLinks(); return 1; })');
    await L.waitFor(t, 'S.boxes.get("w").photosLinked', 15000).catch(() => {}); await G.idle(t);
    if (!linksAt(100) || !(await st('w')).linked) fail('D: w\'s photos not saved to row 100: ' + (await st('w')).err);

    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
