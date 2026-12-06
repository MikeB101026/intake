// ROWS (recheck 4, items 1 and 12): photo saves after the office typed over a box's row, with backend/Code.gs itself
// (v11 checks A–G against expectCells).
//  1) A box with a real tracking number whose card is "Changed" (a re-read added a line, not updated yet), and one of
//     yesterday's (its day not on screen): the office fixes a weight in each row. Their photos save at their rows —
//     the tracking number tells the row (v40 before sent the stale A–G for every box: refused at every retry, the
//     earlier day's for good, with "row no longer holds this box").
//  2) A box whose tracking has no number: A–G still go with its save, so a row typed over (or a neighbour's) is
//     refused and its photos stay on the phone.
//  3) The v11 test fakes (lib_g4 BACKEND_V=11, lib_g2 makeBackend11) refuse and take the same saves as Code.gs (they
//     didn't check expectCells, so no fake-backed test could show a refused save).
const path = require('path');
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G6 = require('./lib_g6.js'), G2 = require('./lib_g2.js');
const NAME = 'v40_rows_photo_cells_app';
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    // 3) the fakes against Code.gs: one stale save, one current
    const REPO = process.env.REPO || path.resolve(__dirname, '..'), day = G.today();
    const cells = ['ANNA LEE', 'DELIVERED BY ACME FURNITURE', '1', '30', 'AMAZON', 'NO INVOICE', 'SOFA (1 TOTAL)'];
    const stale = cells.slice(); stale[3] = '31';
    const photo = { label: 'LABEL 1', name: 'intake x p.jpg', photoId: 'p', b64: 'AAAA' };
    const be0 = G6.loadBackend({ file: path.resolve(REPO, 'backend', 'Code.gs') });
    G6.boxRow(be0.sh, 50, day, cells);
    const ctl4 = { v: 11 }, f4 = G.makeBackend4(ctl4); ctl4.sheet.set(50, G.sheetRow(day, cells, []));
    const ctl2 = { sheet: { rows: [{ row: 50, day, cells: cells.slice(), pics: [] }], next: 51 } }, f2 = G2.makeBackend11(ctl2);
    for (const [label, exp, want] of [['stale A–G', stale, false], ['current A–G', cells, true]]) {
      const body = { op: 'photos', row: 50, expectTracking: cells[1], expectCells: exp, photos: [photo] };
      const real = !be0.call(body).error, r4 = await f4('photos', body), r2 = await f2('photos', body);
      if (real !== want) fail(`3) Code.gs ${label}: ${real ? 'saved' : 'refused'}`);
      if (!r4.error !== want) fail(`3) lib_g4 v11 ${label}: ${r4.error ? 'refused' : 'saved'} (Code.gs ${want ? 'saves' : 'refuses'})`);
      if (!r2.error !== want) fail(`3) lib_g2 makeBackend11 ${label}: ${r2.error ? 'refused' : 'saved'} (Code.gs ${want ? 'saves' : 'refuses'})`);
    }

    // 1) and 2) the app against Code.gs
    const be = G6.loadBackend({ file: path.resolve(REPO, 'backend', 'Code.gs'), props: { NEXT_ROW: '104', LAST_SEP: JSON.stringify({ row: 99, day }) } });
    const ctl = { blockPhotos: true }, base = G6.harnessBackend(be, ctl);
    ctl.hook = op => (op === 'photos' && ctl.blockPhotos ? 'ABORT' : undefined);
    t = await start({ repo: REPO, backend: base });
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const y = G.daysAgo(1);
    G6.sepRow(be.sh, 90, y); G6.sepRow(be.sh, 99, day);
    const mk = (id, seq, row, d, customer, tracking, weight) => G.G2.sentBox({ id, seq, day: d, sheetRow: row, linkedBv: 11, photosLinked: false, row: { customer, tracking, weight, shipper: 'AMAZON', contents: 'ALPHA SHOE (1 TOTAL)' },
      linkError: 'No connection to the backend. Check your signal and try again.', linkErrAt: Date.now() });
    const bx = [mk('n', 1, 100, day, 'MARY JONES', 'TBA222222222222', '12'), mk('old', 1, 91, y, 'PETER PAN', 'TBA333333333333', '40'),
      mk('v', 2, 101, day, 'KAY MOSS', 'DELIVERED BY ACME FURNITURE', '20'), mk('c', 3, 102, day, 'BOB KING', 'TBA555555555555', '6')];
    for (const b of bx) G6.boxRow(be.sh, b.sheetRow, b.day, b.sentCells.slice(0, 7));
    await G.setLs(t, { autoSend: '0', nextRowSeen: '104' });
    await G.seed(t, bx);
    await t.ev('syncDay()'); await G.idle(t);
    // n's card: a re-read added a line (not updated yet: "Changed"); then the office fixes the weights by hand
    await t.ev('patchBox("n", x => { x.row.contents = "ALPHA SHOE (1 TOTAL) ///\\nCAMERA ITEM (1 TOTAL)"; })'); await G.idle(t);
    if ((await G.box(t, 'n')).view !== 'dirty') fail('setup: n\'s card not "Changed"');
    be.sh.set(100, 4, 13); be.sh.set(91, 4, 41);
    await t.ev('syncDay()'); await G.idle(t);                          // (n is "Changed": it keeps what it last synced)
    be.sh.set(101, 4, 21);                                             // v's row typed over after the last sync
    ctl.blockPhotos = false;
    const n0 = ctl.bodies.length;
    await t.ev('allBoxes().forEach(b => linkFresh(b)); retryLinks(); 1');
    await L.waitFor(t, 'S.boxes.get("n").photosLinked && S.boxes.get("old").photosLinked', 20000).catch(() => {}); await G.idle(t);
    const st = id => t.ev(`JSON.stringify((b => ({ linked: !!b.photosLinked, err: b.linkError || '' }))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
    for (const [id, row] of [['n', 100], ['old', 91]]) {
      const s = await st(id);
      if (!s.linked || !be.sh.get(row, 48)) fail(`1) ${id}'s photos not saved at its row ${row} after a hand edit: ${s.err}`);
    }
    // 2) the box with no number: its save still carries A–G; its typed-over row refuses it (photos stay on the phone)
    const sent = ctl.bodies.slice(n0).filter(x => x.op === 'photos');
    const vs = sent.filter(x => +x.row === 101);
    if (!vs.length || vs.some(x => !Array.isArray(x.expectCells))) fail('2) v\'s save went without A–G: ' + JSON.stringify(vs.map(x => !!x.expectCells)));
    if (sent.some(x => +x.row !== 101 && x.expectCells)) fail('1) a numbered box\'s save still sends A–G');
    if (be.sh.get(101, 48) || (await st('v')).linked) fail('2) v\'s photos were linked to its typed-over row before a sync took the change');
    if (!(await t.ev('S.boxes.get("v").photos.length'))) fail('2) v\'s photos left the phone');

    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
