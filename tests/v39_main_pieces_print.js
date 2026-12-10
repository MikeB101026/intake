// Owner, Dec 9 2026: app v39 itself with the piece count added back (tools/make_v39_main.py) prints a box's piece count
// as the current app does ("same as v40"; as the old version's copy). Backend: the live v10 (git 258f790's Code.gs).
//  1) Printing automatically ("Labels per box" 2): a box of 3 pieces sent prints 1 / 3, 2 / 3, 3 / 3, 2 of each; a box
//     of 1 piece prints 1 / 1 ×2 as before; a box of 150 pieces prints none by itself and says so (labels go up to 99).
//     Each row's C is its count.
//  2) The card's Print label: a box of 3 pieces opens numbered with 3 ("3 pieces: 1 / 3 … 3 / 3", Print 1 / 3 … 3 / 3) and
//     prints 1 / 3 … 3 / 3, one each; Print 1/N… starts from its 3 (typed); a box of 1 piece is as before (1 / 1, 1
//     label); a box of 150 pieces opens with 99 and says why. At 360 px, no page errors.
const R = require('./lib_loop_oldphones.js');
const NAME = 'v39_main_pieces_print';
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    W = R.world({ v: 10 });
    const P = await R.phone(W, { app: 'v39main' }), t = P.t, page = t.page;
    await page.route('https://script.google.com/**', r => r.abort());   // never the real backend
    await page.setViewportSize({ width: 360, height: 780 });
    await page.evaluate(() => { localStorage.setItem('autoPrint', '1'); localStorage.setItem('autoPrintN', '2'); });
    await P.reload();
    if (!(await t.ev("typeof pcPrint === 'function' && typeof oldSaves === 'undefined'"))) throw new Error('setup: not v39 with the piece count');
    const mk = (id, seq, customer, trk, pieces) => R.ready({ id, seq, row: { customer, tracking: trk, weight: '3', pieces, contents: 'A (1 TOTAL)' } });
    await R.seed(P, [mk('mainpcs003', 1, 'THREE PIECES', '1Z0000000000000Q03', 3), mk('mainpcs001', 2, 'ONE PIECE', '1Z0000000000000Q01', 1), mk('mainpcs150', 3, 'MANY PIECES', '1Z0000000000000Q50', 150)]);
    if (!(await t.ev('S.autoPrint && S.autoPrintN === 2'))) throw new Error('setup: automatic printing (2 per box) not on');
    const prints = (name, from = 0) => P.bodies.slice(from).filter(b => b.op === 'printAdd' && b.name === name).map(b => `${b.piece} x${b.copies}`).sort();
    const sendOne = async (id, name) => {
      await R.tapCard(P, id, 'send1'); await R.idle(P); await page.waitForTimeout(500); await R.idle(P);
      const rows = R.rowsOfCustomer(W.sh, name);
      return rows.length === 1 ? String(W.sh.get(rows[0], 3)) : `rows ${JSON.stringify(rows)}`;
    };
    // 1) printing automatically
    let c = await sendOne('mainpcs003', 'THREE PIECES');
    if (c !== '3') fail('3 pieces sent: C ' + c);
    if (JSON.stringify(prints('THREE PIECES')) !== JSON.stringify(['1 / 3 x2', '2 / 3 x2', '3 / 3 x2'])) fail('3 pieces printed by itself: ' + JSON.stringify(prints('THREE PIECES')));
    c = await sendOne('mainpcs001', 'ONE PIECE');
    if (c !== '1') fail('1 piece sent: C ' + c);
    if (JSON.stringify(prints('ONE PIECE')) !== JSON.stringify(['1 / 1 x2'])) fail('1 piece printed by itself: ' + JSON.stringify(prints('ONE PIECE')));
    c = await sendOne('mainpcs150', 'MANY PIECES');
    if (c !== '150') fail('150 pieces sent: C ' + c);
    const said = await R.noticeText(P);
    if (prints('MANY PIECES').length) fail('150 pieces printed by itself: ' + JSON.stringify(prints('MANY PIECES')));
    if (!said.startsWith('Box #3 has 150 pieces: print its labels from the card (labels go up to 99).')) fail('150 pieces sent: the message is "' + said + '"');
    // 2) the card's Print label
    const pop = () => t.ev(`JSON.stringify({ open: !document.querySelector('#printPrompt').hidden, name: document.querySelector('#ppName').textContent, go: document.querySelector('#ppGo').textContent,
      n: document.querySelector('#ppN').value, numbered: document.querySelector('#ppNumber').checked, focus: (document.activeElement || {}).id || '',
      wide: document.documentElement.scrollWidth > document.documentElement.clientWidth })`).then(JSON.parse);
    let from = P.bodies.length;
    await R.tapCard(P, 'mainpcs003', 'print');
    let pp = await pop();
    if (!pp.open || pp.name !== 'THREE PIECES · 3 pieces: 1 / 3 … 3 / 3' || pp.go !== 'Print 1 / 3 … 3 / 3' || pp.n !== '3' || !pp.numbered || pp.focus !== 'ppGo' || pp.wide) fail('Print label, 3 pieces: ' + JSON.stringify(pp));
    await page.click('#ppGo'); await page.waitForTimeout(300); await R.idle(P);
    if (JSON.stringify(prints('THREE PIECES', from)) !== JSON.stringify(['1 / 3 x1', '2 / 3 x1', '3 / 3 x1'])) fail('Print label, 3 pieces, printed ' + JSON.stringify(prints('THREE PIECES', from)));
    await R.tapCard(P, 'mainpcs003', 'printn');
    pp = await pop();
    if (!pp.open || pp.n !== '3' || !pp.numbered || pp.focus !== 'ppN' || !/^THREE PIECES · numbered 1 \/ N … N \/ N — how many\?$/.test(pp.name)) fail('Print 1/N…, 3 pieces: ' + JSON.stringify(pp));
    await page.click('#ppCancel'); await page.waitForTimeout(200);
    from = P.bodies.length;
    await R.tapCard(P, 'mainpcs001', 'print');
    pp = await pop();
    if (!pp.open || pp.name !== 'ONE PIECE · 1 / 1' || pp.go !== 'Print 1 label' || pp.numbered || pp.focus !== 'ppPlus') fail('Print label, 1 piece: ' + JSON.stringify(pp));
    await page.click('#ppGo'); await page.waitForTimeout(300); await R.idle(P);
    if (JSON.stringify(prints('ONE PIECE', from)) !== JSON.stringify(['1 / 1 x1'])) fail('Print label, 1 piece, printed ' + JSON.stringify(prints('ONE PIECE', from)));
    await R.tapCard(P, 'mainpcs150', 'print');
    pp = await pop();
    if (!pp.open || pp.name !== 'MANY PIECES · 150 pieces, but labels go up to 99: 1 / 99 … 99 / 99' || pp.go !== 'Print 1 / 99 … 99 / 99' || pp.n !== '99') fail('Print label, 150 pieces: ' + JSON.stringify(pp));
    await page.click('#ppCancel'); await page.waitForTimeout(200);
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
    if (R.pageErrors(P).length) fail('page errors ' + JSON.stringify(R.pageErrors(P)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (W) await W.close().catch(() => {}); }
  R.report(NAME, ok, why);
})();
