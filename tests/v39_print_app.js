// Fast labels (owner, 9 DEC 2026: "IT NEEDS TO BE ALMOST INSTANT AFTER BEING SENT"): app v39 with the piece count
// (tools/make_v39_main.py) and the live v10 with fast labels (backend-v39/Code.gs, the harness's v10file), then the old
// backend (git 258f790's Code.gs, the undo).
//  1) "Print labels automatically" is on by default: a fresh phone, and a phone that had it off under the old key
//     (autoPrint '0'); the Settings switch shows it on.
//  2) A box of 1 piece: its label goes with its Send (the append's row carries print: 1 / 1) and is in the label queue
//     when the Send answers; no printAdd follows. The laptop's printer not running: printLabel's "waiting" notice.
//  3) A box of 3 pieces ("Labels per box" 2): the Send carries 1 / 3, 2 / 3, 3 / 3, 2 of each; they are queued, no
//     printAdd; the printer running: no "waiting" notice. The card's Print label still sends printAdd as before.
//  3b) Too many labels waiting (399 of 400): a box of 3 is answered full, so none of its labels is queued and the page
//     sends no printAdd (label by label it would queue part of the set); it says so (print it from the card).
//  4) A repeat box never gets a label: sent alone ("Send all anyway" after the repeat): nothing queued, no printAdd;
//     sent with a fine box ("Skip it"): only the fine box's label.
//  5) The switch off (Settings): the Send carries no print, no printAdd, nothing queued; still off after a restart.
//  6) The old backend (258f790, which ignores print): a box still prints after its Send via printAdd, each label
//     exactly once (3 pieces: 1 / 3 … 3 / 3), and the queue holds each once. No page errors.
const R = require('./lib_loop_oldphones.js');
const NAME = 'v39_print_app';
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  const J = x => JSON.stringify(x);
  try {
    W = R.world({ v: 10, v10file: 'backend-v39/Code.gs' });
    if (JSON.parse(W.be.ctx.__api.doGet().s).labels !== 1) throw new Error('setup: the live v10 is not backend-v39/Code.gs');
    let P = await R.phone(W, { app: 'v39main' }), t = P.t, page = t.page;
    await page.route('https://script.google.com/**', r => r.abort());   // never the real backend
    if (!(await t.ev("typeof sendPrint === 'function' && typeof pcPrint === 'function'"))) throw new Error('setup: not v39 with the piece count and fast labels');
    const day = W.day;
    const st = () => t.ev("JSON.stringify({ on: S.autoPrint, key: localStorage.getItem('autoPrint2') })").then(JSON.parse);
    const switchOn = async () => { await page.click('#gearBtn'); await page.waitForTimeout(200); const on = await page.isChecked('#setAutoPrint'); await page.click('#setClose'); return on; };
    // 1) on by default
    let s = await st();
    if (!s.on || s.key !== null || !(await switchOn())) fail('1) a fresh phone: ' + J(s));
    await page.evaluate(() => localStorage.setItem('autoPrint', '0')); await P.reload();
    s = await st();
    if (!s.on || !(await switchOn())) fail('1) a phone with the old autoPrint 0: ' + J(s));
    // the boxes (the repeat's tracking is already in the sheet, row 100)
    R.G6.boxRow(W.sh, 100, day, ['EARLIER BOX', '1Z0000000000000F04', '1', '1', 'UPS', 'NO INVOICE', 'A (1 TOTAL)'], []);
    W.be.props.set('NEXT_ROW', '101');
    const mk = (id, seq, customer, trk, pieces) => R.ready({ id, seq, row: { customer, tracking: trk, weight: '3', pieces, contents: 'A (1 TOTAL)' } });
    await R.seed(P, [mk('fastone001', 1, 'ONE PIECE', '1Z0000000000000F01', 1), mk('fastthree3', 2, 'THREE PIECES', '1Z0000000000000F03', 3),
      mk('fastrepeat', 3, 'REPEAT BOX', '1Z0000000000000F04', 1), mk('fastfine05', 4, 'FINE BOX', '1Z0000000000000F05', 1), mk('fastoff006', 5, 'OFF BOX', '1Z0000000000000F06', 1),
      mk('fastfull07', 6, 'FULL BOX', '1Z0000000000000F07', 3)]);
    t = P.t; page = t.page;
    const queue = () => JSON.parse(W.be.cache.get('printQ') || '[]');
    const queued = name => queue().filter(j => j.name === name).map(j => `${j.piece} x${j.copies}`);
    const adds = (name, from = 0) => P.bodies.slice(from).filter(b => b.op === 'printAdd' && (!name || b.name === name)).map(b => `${b.piece} x${b.copies}`);
    const sentPrint = id => { const a = P.bodies.filter(b => b.op === 'append' && (b.rows || []).some(r => r.id === id)).pop(); const r = a && a.rows.find(x => x.id === id); return !r ? 'no append' : r.print === undefined ? 'none' : r.print.map(j => `${j.piece} x${j.copies}`); };
    const settle = async () => { await R.idle(P); await page.waitForTimeout(1500); await R.idle(P); };
    const sendOne = async id => { await R.tapCard(P, id, 'send1'); await settle(); };
    // 2) 1 piece, the printer not running
    let from = P.bodies.length;
    await sendOne('fastone001');
    if (R.rowsOfCustomer(W.sh, 'ONE PIECE').length !== 1) fail('2) not sent');
    if (J(sentPrint('fastone001')) !== J(['1 / 1 x1'])) fail('2) the Send carried ' + J(sentPrint('fastone001')));
    if (J(queued('ONE PIECE')) !== J(['1 / 1 x1'])) fail('2) queued ' + J(queued('ONE PIECE')));
    if (adds(null, from).length) fail('2) printAdd after the Send: ' + J(adds(null, from)));
    let said = await R.noticeText(P);
    if (!said.startsWith('Label for ONE PIECE is waiting — the label printer on the laptop isn’t running. It prints as soon as it starts.')) fail('2) the notice is "' + said + '"');
    // 3) 3 pieces, 2 of each, the printer running
    await page.evaluate(() => localStorage.setItem('autoPrintN', '2')); await P.reload();
    if (!(await t.ev('S.autoPrint && S.autoPrintN === 2'))) fail('3) setup: Labels per box 2');
    W.call({ op: 'printPeek' });                                          // the laptop's printer looks: it is running
    from = P.bodies.length;
    await sendOne('fastthree3');
    if (J(sentPrint('fastthree3')) !== J(['1 / 3 x2', '2 / 3 x2', '3 / 3 x2'])) fail('3) the Send carried ' + J(sentPrint('fastthree3')));
    if (J(queued('THREE PIECES')) !== J(['1 / 3 x2', '2 / 3 x2', '3 / 3 x2'])) fail('3) queued ' + J(queued('THREE PIECES')));
    if (adds(null, from).length) fail('3) printAdd after the Send: ' + J(adds(null, from)));
    said = await R.noticeText(P);
    if (/waiting/.test(said)) fail('3) the printer is running, but the notice is "' + said + '"');
    from = P.bodies.length;
    await R.tapCard(P, 'fastone001', 'print'); await page.click('#ppGo'); await page.waitForTimeout(300); await R.idle(P);
    if (J(adds('ONE PIECE', from)) !== J(['1 / 1 x1'])) fail('3) the card\'s Print label sent ' + J(adds('ONE PIECE', from)));
    // 3b) too many labels waiting: answered full, nothing of the set queued, no printAdd, the page says so
    const wait399 = Array.from({ length: 399 }, (_, i) => ({ id: 'w' + String(i).padStart(15, '0'), name: 'WAITING', piece: '1 / 1', copies: 1, tag: 'MBS', at: Date.now() }));
    const before = queue();
    W.be.cache.put('printQ', J(wait399), 21600);
    from = P.bodies.length;
    const answers = [];
    P.hook = async (op, body) => { if (op === 'append') { const out = W.be.call(body); answers.push(out); return out; } };
    await sendOne('fastfull07');
    P.hook = null;
    if (J(answers.map(a => [a.labeled, a.full])) !== J([[[], ['fastfull07']]])) fail('3b) the Send\'s answer: ' + J(answers));
    if (R.rowsOfCustomer(W.sh, 'FULL BOX').length !== 1) fail('3b) not sent');
    if (J(sentPrint('fastfull07')) !== J(['1 / 3 x2', '2 / 3 x2', '3 / 3 x2'])) fail('3b) the Send carried ' + J(sentPrint('fastfull07')));
    if (queued('FULL BOX').length || queue().length !== 399 || adds(null, from).length) fail('3b) queued ' + J([queued('FULL BOX'), queue().length, adds(null, from)]));
    said = await R.noticeText(P);
    if (!said.startsWith('Labels for FULL BOX didn’t go to the printer: too many labels are waiting for the label printer on the laptop. Start it, then print them with Print label on the card.'))
      fail('3b) the notice is "' + said + '"');
    W.be.cache.put('printQ', J(before), 21600);
    // 4) a repeat never gets a label
    from = P.bodies.length;
    await R.tapCard(P, 'fastrepeat', 'send1'); await R.idle(P);
    if (await t.ev('!S.plan')) fail('4) the repeat was not shown as one');
    else { await page.click('#planAll'); await settle(); }                // "Send all anyway": the backend refuses it
    if (R.rowsOfCustomer(W.sh, 'REPEAT BOX').length || queued('REPEAT BOX').length || adds(null, from).length) fail('4) the repeat alone: ' + J([queued('REPEAT BOX'), adds(null, from)]));
    await t.ev("patchBox('fastoff006', x => { x.row.tracking = ''; x.ok = false; }).then(() => 1)");   // (to Check: not in the bar's Send, it waits for 5)
    from = P.bodies.length;
    await R.tapBar(P); await R.idle(P);
    if (await t.ev('!S.plan')) fail('4) the repeat with a fine box was not shown as one');
    else { await page.click('#planSkip'); await settle(); }               // "Skip it": the fine box goes alone
    if (R.rowsOfCustomer(W.sh, 'FINE BOX').length !== 1 || J(queued('FINE BOX')) !== J(['1 / 1 x2']) || J(sentPrint('fastfine05')) !== J(['1 / 1 x2']))
      fail('4) the fine box: ' + J([queued('FINE BOX'), sentPrint('fastfine05')]));
    if (queued('REPEAT BOX').length || adds(null, from).length) fail('4) the repeat with a fine box: ' + J([queued('REPEAT BOX'), adds(null, from)]));
    // 5) the switch off
    await page.click('#gearBtn'); await page.waitForTimeout(200); await page.click('#setAutoPrint'); await page.click('#setClose');
    s = await st();
    if (s.on || s.key !== '0') fail('5) the switch off: ' + J(s));
    await t.ev("patchBox('fastoff006', x => { x.row.tracking = '1Z0000000000000F06'; x.ok = true; }).then(() => 1)");
    from = P.bodies.length;
    await sendOne('fastoff006');
    if (R.rowsOfCustomer(W.sh, 'OFF BOX').length !== 1 || sentPrint('fastoff006') !== 'none' || queued('OFF BOX').length || adds(null, from).length)
      fail('5) sent with the switch off: ' + J([sentPrint('fastoff006'), queued('OFF BOX'), adds(null, from)]));
    await P.reload();
    if ((await st()).on) fail('5) on again after a restart');
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
    if (R.pageErrors(P).length) fail('page errors ' + J(R.pageErrors(P)));
    await W.close(); W = null;
    // 6) the old backend (258f790): prints after the Send, each label once
    W = R.world({ v: 10 });
    if (JSON.parse(W.be.ctx.__api.doGet().s).labels) throw new Error('setup: the old backend is not 258f790\'s');
    P = await R.phone(W, { app: 'v39main' }); t = P.t; page = t.page;
    await page.route('https://script.google.com/**', r => r.abort());
    await R.seed(P, [mk('oldthree03', 1, 'OLD THREE', '1Z0000000000000G03', 3), mk('oldone0001', 2, 'OLD ONE', '1Z0000000000000G01', 1)]);
    t = P.t; page = t.page;
    if (!(await t.ev('S.autoPrint'))) fail('6) not on by default');
    await sendOne('oldthree03'); await sendOne('oldone0001');
    if (J(sentPrint('oldthree03')) !== J(['1 / 3 x1', '2 / 3 x1', '3 / 3 x1'])) fail('6) the Send carried ' + J(sentPrint('oldthree03')));
    if (J(adds('OLD THREE').sort()) !== J(['1 / 3 x1', '2 / 3 x1', '3 / 3 x1']) || J(adds('OLD ONE')) !== J(['1 / 1 x1'])) fail('6) printAdd: ' + J([adds('OLD THREE'), adds('OLD ONE')]));
    if (J(queued('OLD THREE').sort()) !== J(['1 / 3 x1', '2 / 3 x1', '3 / 3 x1']) || J(queued('OLD ONE')) !== J(['1 / 1 x1'])) fail('6) queued: ' + J([queued('OLD THREE'), queued('OLD ONE')]));
    if (W.violations().length) fail('harness invariant (old backend): ' + W.violations().join(' | '));
    if (R.pageErrors(P).length) fail('page errors (old backend) ' + J(R.pageErrors(P)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').filter(l => /^\s+at .*v39_print_app|^\S/.test(l)).slice(0, 4).join(' ')); }
  finally { if (W) await W.close().catch(() => {}); }
  R.report(NAME, ok, why);
})();
