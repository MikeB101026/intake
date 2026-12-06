// LOOP 1 BATCH 2 (extra gap, the critic's: no test ever lost a claim's answer). A claim whose answer is lost has put the
// box's code on its row; the office then empties that row and types another delivery into it (the hidden code stays).
// The next claim of that box is answered "again" with the row as it is now — before the backend looks at what the
// operator was shown. Three callers took that answer as the box's row, with no gate:
//  A) mark as sent (the repeat bar): the operator taps it again after "No connection" — the box's photos were linked
//     into the other delivery's row and the card showed it as sent there;
//  B) a typed card's first change (owner question 3): the card's Update claims first, then wrote the card's weight into
//     the other delivery's row (after the conflict question, answered OK);
//  C) a box sent in WAIT mode with a real tracking number (owner question 7: byTracking on entering box codes): at the
//     next start its claim goes again, and its photos were linked into the other delivery's row.
// Expected (SPEC-8 GATE and section 5: a hand-emptied row typed again with another delivery is never written silently;
// P3: content never chooses a row; rubric: no write to a row that is not the box's own): nothing is written to that
// row; the box waits for the operator (CHECK), and with what its card offers it still gets a row of its own (A).
const I = require('./lib_ids.js'), { G } = I;
const R = require('./lib_loop_send.js');
const NAME = 'v40_loop_claim_again_gate';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const wrongBind = (b, name) => b.state === 'ok' && (b.acc || [])[0] === name;
  try {
    // A) mark as sent
    T = await I.open();
    const ALPHA = ['ALPHA', 'TBA111111111111', '1', '7', 'AMAZON', 'NO INVOICE', 'LAMP (1 TOTAL)'], OTHER = ['OTTO OTHER', 'DELIVERED BY ZETA CO', '1', '9', 'ZETA', 'NO INVOICE', 'Z THINGS (2 TOTAL)'];
    I.G6.boxRow(T.sh, 100, T.day, ALPHA); T.be.props.set('NEXT_ROW', '101');   // typed by hand earlier (no code)
    await G.seed(T.t, [G.readyBox({ id: 'markbox1', seq: 1, row: { customer: 'ALPHA', tracking: 'TBA111111111111', weight: '7', shipper: 'AMAZON', contents: 'LAMP (1 TOTAL)' } })]);
    await T.t.ev('planSend([S.boxes.get("markbox1")]).then(() => 1)'); await G.idle(T.t, 60000);
    const bar = () => T.t.ev('document.querySelector("#plan").hidden ? "" : document.querySelector("#plan").textContent');
    const tapMark = async () => { await T.t.page.click('#plan [data-adopt="0"]'); await T.t.page.waitForTimeout(400); await G.idle(T.t, 60000); };
    if (!/is row 100/.test(await bar())) throw new Error('setup A: the repeat bar: ' + await bar());
    T.ctl.lose.claim = 1;
    await tapMark();                                                       // the claim stamps row 100; its answer is lost
    if (!String(T.sh.id(100)).startsWith('markbox1.') || (await I.st(T.t, 'markbox1')).row || !/is row 100/.test(await bar())) throw new Error('setup A: the lost claim: ' + JSON.stringify([T.sh.id(100), await bar()]));
    T.sh.clearCells(100); I.G6.boxRow(T.sh, 100, T.day, OTHER);            // the office: row 100 emptied, another delivery typed (BK stays)
    const snapA = I.snap(T.sh, 100);
    await tapMark();                                                       // mark as sent, again (before the next sheet check)
    await I.settle(T);
    let a = await I.st(T.t, 'markbox1');
    const firstA = { state: a.state, row: a.row, acc: (a.acc || [])[0] };
    if (I.linksAt(T.sh, 100).length || I.snap(T.sh, 100) !== snapA) fail(`A) mark as sent again: row 100 (${T.sh.row(100)[0]}) was written: ${I.linksAt(T.sh, 100).length} of the box's photos linked there`);
    if (wrongBind(a, OTHER[0])) fail(`A) the box took the other delivery's row as its own without a tap (state ok, row ${a.row}, card "${a.c}")`);
    for (let i = 0; i < 5 && !(a.state === 'ok' && a.row && a.row !== 100); i++) {   // whatever its card offers, until it has a row of its own
      if (a.state === 'check') await I.tap(T, 'markbox1', 'notthis');
      else if (a.state === 'gone') await I.tap(T, 'markbox1', 'resend');
      else if (!a.row && a.view === 'ready') await I.tap(T, 'markbox1', 'send1');
      else break;
      await I.settle(T); a = await I.st(T.t, 'markbox1');
    }
    const own = T.sh.findRows(x => x[0] === 'ALPHA' && x[1] === 'TBA111111111111');
    if (own.length !== 1 || a.row !== own[0] || a.state !== 'ok' || I.linksAt(T.sh, own[0]).length !== 2) fail('A) in the end no row of its own holds the box and its photos: ' + JSON.stringify({ own, box: { state: a.state, row: a.row }, firstA }));
    if (T.sh.row(100)[0] !== OTHER[0] || I.linksAt(T.sh, 100).length) fail('A) the other delivery\'s row changed: ' + JSON.stringify(T.sh.row(100)));
    if (T.be.violations.length) fail('A) harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('A) page errors ' + JSON.stringify(G.pageErrors(T.t)));
    await T.t.close(); T = null;

    // B) a typed card's first change: Update claims it first
    T = await I.open();
    const TYPED = ['TINA TYPED', 'DELIVERED BY ACME', '1', '5', 'ACME', 'NO INVOICE', 'TILES (1 TOTAL)'], OTHER2 = ['OLGA OTHER', 'DELIVERED BY ACME', '1', '9', 'ACME', 'NO INVOICE', 'GROUT (1 TOTAL)'];
    I.G6.boxRow(T.sh, 100, T.day, TYPED); T.be.props.set('NEXT_ROW', '101');
    await I.sync(T);
    const card = (await I.cards(T.t, T.day)).find(c => c.c === 'TINA TYPED');
    if (!card || card.state !== 'typed') throw new Error('setup B: the typed card: ' + JSON.stringify(card));
    T.ctl.lose.claim = 1;
    await T.t.ev(`(S.expanded.add(${JSON.stringify(card.id)}), render(), 1)`);
    await T.t.page.fill(`[data-id="${card.id}"] [data-field="weight"]`, '6');
    await T.t.page.focus('#daySel');                                       // the change claims the row; its answer is lost
    await I.L.waitFor(T.t, `viewStatus(S.boxes.get(${JSON.stringify(card.id)})) === 'dirty'`, 8000); await G.idle(T.t, 30000);
    if (!String(T.sh.id(100)).startsWith(card.id + '.') || (await I.st(T.t, card.id)).state !== 'typed') throw new Error('setup B: the lost claim: ' + JSON.stringify([T.sh.id(100), await I.st(T.t, card.id)]));
    T.sh.clearCells(100); I.G6.boxRow(T.sh, 100, T.day, OTHER2);           // the office reuses the row (BK stays)
    const snapB = I.snap(T.sh, 100);
    T.t.page.on('dialog', d => d.accept().catch(() => {}));                // (any question answered OK: the worst case)
    await I.tap(T, card.id, 'upd', { answer: null });                      // Update sheet row (before the next sheet check)
    await G.idle(T.t, 60000);
    const bb = await I.st(T.t, card.id);
    if (I.snap(T.sh, 100) !== snapB) fail(`B) the typed card's Update wrote into the other delivery's row: ${JSON.stringify(T.sh.row(100).slice(0, 7))}`);
    if (wrongBind(bb, OTHER2[0])) fail(`B) the card took the other delivery's row as its own (state ok, row ${bb.row})`);
    if (T.be.violations.length) fail('B) harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('B) page errors ' + JSON.stringify(G.pageErrors(T.t)));
    await T.t.close(); T = null;

    // C) a box sent in WAIT mode (live v10), then backend v11 with codes: its byTracking claim's answer is lost
    T = await R.open10();
    await G.seed(T.t, [G.readyBox({ id: 'trkbox01', seq: 1, row: { customer: 'CARL', tracking: '1Z0000000000000C33', weight: '6', shipper: 'UPS', contents: 'C (1 TOTAL)' } })]);
    await R.send1(T, 'trkbox01');
    const n = T.sh.findRows(x => x[0] === 'CARL')[0], c0 = await I.st(T.t, 'trkbox01');
    if (!n || c0.state !== 'legacy' || c0.row !== n) throw new Error('setup C: the WAIT send: ' + JSON.stringify([n, c0.state, c0.row]));
    const be11 = I.G6.loadBackend({ props: { ID_READY: '1', NEXT_ROW: String(n + 1), LAST_SEP: JSON.stringify({ row: 99, day: T.day }) } });
    be11.ctx.SpreadsheetApp.openById = () => T.be.ss; be11.ctx.DriveApp = T.be.ctx.DriveApp; be11.invariant = false;
    let lost = false, claimSeen = false;
    T.ctl.hook = async (op, body) => {
      if (op === 'claude' || op === 'warm') return undefined;
      if (op === 'dayRows' && lost && !claimSeen) for (let i = 0; i < 100 && !claimSeen; i++) await I.L.sleep(50);   // (the start-up sheet read is slow)
      const out = be11.call(body);
      if (op === 'claim' && !lost && !out.error) { lost = true; return 'ABORT'; }
      if (op === 'claim') claimSeen = true;
      return out;
    };
    await T.t.ev('waitPing(true), 1'); await I.L.waitFor(T.t, 'idMode()', 10000); await G.idle(T.t, 60000);
    if (!lost || !String(T.sh.id(n)).startsWith('trkbox01.') || (await I.st(T.t, 'trkbox01')).state !== 'legacy') throw new Error('setup C: the lost byTracking claim: ' + JSON.stringify([lost, T.sh.id(n), (await I.st(T.t, 'trkbox01')).state]));
    T.sh.clearCells(n); I.G6.boxRow(T.sh, n, T.day, ['ZOE OTHER', '1Z0000000000000Z77', '1', '9', 'DHL', 'NO INVOICE', 'Z (1 TOTAL)']);   // the office reuses the row
    const snapC = I.snap(T.sh, n);
    await G.reload(T.t);                                                   // the next start: the claim goes again
    await I.save(T); await G.idle(T.t, 60000);
    const cc = await I.st(T.t, 'trkbox01');
    if (!claimSeen) fail('C) setup: no claim at the next start');
    if (I.linksAt(T.sh, n).length || I.snap(T.sh, n) !== snapC) fail(`C) next start: ${I.linksAt(T.sh, n).length} of the box's photos were linked into the other delivery's row ${n} (${T.sh.row(n)[0]})`);
    if (wrongBind(cc, 'ZOE OTHER')) fail(`C) the box took the other delivery's row as its own (state ok, row ${cc.row})`);
    if (G.pageErrors(T.t).length) fail('C) page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
