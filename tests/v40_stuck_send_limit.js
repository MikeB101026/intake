// A send that hangs (owner, Dec 9 2026): with box codes on, an append gives up after SEND_MS (90 s; 1.5 s here) and counts
// as no answer. Against Code.gs (box codes on). The hung request DID write its row (its answer comes 4 s late).
// (a) Auto-send: the box isn't held, nothing counts towards the pause, the sending lock is free again at once (the sheet
// check and other sends aren't blocked); the next sheet check that answers finds the row the first try wrote by its code
// (or sends it again marked as a retry, and the backend finds it so): one row, the box on it. (b) A tapped Send: "took too long", the
// box waits; Send again → the same row, never a second. (c) Without box codes there is no limit (appendMs).
'use strict';
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_stuck_send_limit';
const box = (id, seq) => G.readyBox({ id, seq, row: { customer: 'CUSTOMER ' + seq, tracking: '1Z00000000000040' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' } });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const appends = from => T.ctl.bodies.slice(from).filter(b => b.op === 'append');
  try {
    T = await I.open();
    let hang = 0;
    T.ctl.hook = async (op, body) => { if (op === 'append' && hang) { hang--; const out = T.be.call(body); await L.sleep(4000); return out; } };
    // (a) auto-send
    hang = 1;
    let from = I.mark(T);
    await G.seed(T.t, [box('lima0001', 1)]);
    await T.t.ev('(() => { try { SEND_MS = 1500; } catch (e) {} return 1; })()');                   // (after the reload)
    await G.setLs(T.t, { autoSend: '1' }); await T.t.ev('S.autoSend = true, autoSend(), 1');
    await L.waitFor(T.t, 'S.busy', 10000);
    const t0 = Date.now();
    await L.waitFor(T.t, '!S.busy && !S.sending.size', 10000).catch(() => {});
    const freed = Date.now() - t0;
    if (freed > 3000) fail(`(a) the hung send held the sending lock ${freed} ms`);
    const a0 = await T.t.ev('JSON.stringify((b => ({ row: b.sheetRow || 0, held: S.held.has(b.id), fails: S.autoSendFails || 0, paused: !!S.autoSendPaused, err: b.sendError || "" }))(S.boxes.get("lima0001")))').then(JSON.parse);
    if (a0.row || a0.held || a0.fails || a0.paused || a0.err) fail('(a) after the time limit: ' + JSON.stringify(a0));
    await L.sleep(3000);                                  // the late answer of the first try comes and is thrown away
    await I.sync(T); await G.idle(T.t, 60000);
    const a1 = await I.st(T.t, 'lima0001'), ap = appends(from);
    if (!a1.row || a1.state !== 'ok' || I.rowOf(T.sh, a1.rid).length !== 1) fail('(a) after the retry: ' + JSON.stringify({ row: a1.row, state: a1.state, rows: a1.rid && I.rowOf(T.sh, a1.rid) }));
    // (the sheet check finds it by its code, or its send goes again as a retry: never a second row)
    if (!ap.length || ap.length > 2 || (ap[1] && !(ap[1].rows || []).every(r => r.retry))) fail('(a) appends: ' + JSON.stringify(ap.map(b => (b.rows || []).map(r => [r.id, !!r.retry]))));
    // (b) a tapped Send
    await G.setLs(T.t, { autoSend: '0' }); await T.t.ev('S.autoSend = false, 1');
    hang = 1; from = I.mark(T);
    await G.seed(T.t, [box('limb0001', 2)]);
    await T.t.ev('(() => { try { SEND_MS = 1500; } catch (e) {} return 1; })()');
    await I.tap(T, 'limb0001', 'send1');
    const b0 = await I.st(T.t, 'limb0001'), said = await G.noticeText(T.t);
    if (b0.row || !/took too long/.test(said)) fail('(b) after the time limit: ' + JSON.stringify({ row: b0.row, said }));
    await L.sleep(3000);
    await I.tap(T, 'limb0001', 'send1');
    const b1 = await I.st(T.t, 'limb0001');
    if (!b1.row || I.rowOf(T.sh, b1.rid).length !== 1 || appends(from).length !== 2) fail('(b) Send again: ' + JSON.stringify({ row: b1.row, rows: b1.rid && I.rowOf(T.sh, b1.rid), appends: appends(from).length }));
    // (c) no box codes: no limit
    const lim = await T.t.ev('(() => { const was = S.ids; const on = appendMs(); S.ids = 0; const off = appendMs(); S.ids = was; return JSON.stringify([on, off === undefined]); })()').then(JSON.parse);
    if (lim[0] !== 1500 || !lim[1]) fail('(c) appendMs with / without codes: ' + JSON.stringify(lim));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
