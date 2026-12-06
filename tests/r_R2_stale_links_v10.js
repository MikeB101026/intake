// R2 against the LIVE backend v10 (258f790, the real Code.gs). Two phones, one sheet: a photo save must never cost a
// row its links. v10 writes exactly the photos sent and blanks the rest of AV–BJ, and knows no box codes, so app v40
// is in WAIT mode there (box codes, v40 fix 8): it only sends rows; every photo waits on its phone; nothing is ever
// written to AV–BJ — not by phone A for its own box, not by phone B for A's row (v40 before: A saved by row number, and
// B's save of its own photo alone could blank A's links).
//  1) A sends box #1 with 3 photos: its row goes in, its photos wait (card and bar say why); B's sync shows the row as
//     a card; B adds a photo (+ Camera, DONE): nothing is sent, the row has no links written by anyone.
//  2) B remembers backend v11 from an earlier start (the backend was rolled back to v10 since) and its start-up check
//     didn't answer: it is in WAIT mode until the backend answers v11 with codes, so it never sends its photo.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L, G6 = require('./lib_g6.js');
const NAME = 'r_R2_stale_links_v10';
(async () => {
  let ok = true, why = '', A, B;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const day = G.today(), be = G6.loadBackend({ src: G6.v10src(), props: { NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) } });
    if (be.version !== 10) throw new Error('setup: backend is v' + be.version);
    G6.sepRow(be.sh, 99, day);
    const ctlA = {}, ctlB = {}, offB = new Set();
    const backB = G6.harnessBackend(be, ctlB);
    A = await start({ backend: G6.harnessBackend(be, ctlA) });
    B = await start({ backend: async (op, body, calls) => (offB.has(op) ? 'ABORT' : backB(op, body, calls)) });
    await L.waitFor(A, 'S.ready && S.bvLive', 15000); await L.waitFor(B, 'S.ready && S.bvLive', 15000);
    const writes = () => [...ctlA.bodies, ...ctlB.bodies].filter(x => /^(photos|photosId|update|updateId|claim)$/.test(x.op));
    const links = row => be.sh.getRange(row, 48, 1, 15).getFormulas()[0].filter(Boolean).length;
    // 1) A sends a box: its row goes in, its photos wait
    for (const s of ['L1', 'A', 'B']) await L.phonePhoto(A, s);
    await L.waitFor(A, '!S.sortP.size');
    await A.page.click('#curFinish');
    await L.waitFor(A, 'allBoxes().some(b => b.sheetRow === 100)', 30000); await G.idle(A, 60000);
    const a = JSON.parse(await A.ev('JSON.stringify((b => ({ linked: !!b.photosLinked, st: b.rowState, rid: b.rid || "" }))(allBoxes().find(b => b.sheetRow === 100)))'));
    if (a.linked || a.st !== 'legacy' || a.rid) fail('1) A\'s box on v10: ' + JSON.stringify(a));
    const barA = await A.page.textContent('#sendBtn');
    if (!/Photos and Update wait for the backend update \(v11 with box codes\)/.test(barA)) fail('1) A\'s bar: ' + barA);
    await B.ev('syncDay().then(() => 1)'); await G.idle(B, 60000);
    const bid = await B.ev('(allBoxes().find(b => b.sheetRow === 100) || {}).id');
    if (!bid) throw new Error('setup: B has no card of row 100');
    await G.camOnCard(B, bid, 1);
    await B.page.click('#camDone');
    await L.waitFor(B, 'document.querySelector("#cam").hidden', 10000);
    await B.page.waitForTimeout(800); await G.idle(B, 60000);
    await A.ev('retryLinks(true), 1'); await B.ev('retryLinks(true), 1'); await G.idle(A, 60000); await G.idle(B, 60000);
    if (writes().length) fail('1) writes sent to v10: ' + JSON.stringify(writes().map(x => [x.op, x.row])));
    if (links(100)) fail('1) row 100 has ' + links(100) + ' links written');
    // 2) B remembers v11, and its start-up check doesn't answer: WAIT, nothing is sent
    await B.page.evaluate(() => localStorage.setItem('bv3:https://backend.test/exec', '11'));
    offB.add('ping');
    await G.reload(B);
    await L.waitFor(B, 'S.ready', 15000); await B.page.waitForTimeout(1000); await G.idle(B, 60000);
    await B.ev('retryLinks(true), 1'); await G.idle(B, 60000);
    if (await B.ev('idMode()')) fail('2) B is in box-code mode with no answer from the backend');
    if (writes().length || links(100)) fail('2) B sent a photo: ' + JSON.stringify(writes().map(x => [x.op, x.row])));
    const errs = [...A.errs, ...B.errs].filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (A) await A.close(); if (B) await B.close(); }
  L.report(NAME, ok, why);
})();
