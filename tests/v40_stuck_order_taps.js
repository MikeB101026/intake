// In order for taps and holds too (review of f98d278, Dec 9 2026). Against Code.gs (box codes, holds), the fake Claude of
// lib_g1. Box #1's read hangs. (a) The bar's Send to sheet (Ready #2 and #4): nothing is written while #1 is read; the notice
// says they wait. (b) Park for office on Check #3: nothing is written; its hold panel says it waits for box #1. (c) #1 reads
// Ready (auto-send off: it waits for a tap, as a Ready box does): #2, #3 (red), #4 and #6 then go by themselves, in order.
// (Ready #6, behind #1 too, waits with them and goes last.) (d) Auto-send on: #5's read hangs, Send is tapped on a new Ready
// #7 — #7 waits; #5 reads Ready and goes first (auto-send), then #7.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, L } = I;
const NAME = 'v40_stuck_order_taps';
const row = seq => ({ customer: 'CUSTOMER ' + seq, tracking: '1Z00000000000070' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' });
const reading = (id, seq, shapes) => Object.assign(G.readyBox({ id, seq, status: 'error', readError: 'Reading failed. Tap Read again.', read: null, ok: false, row: { customer: '', tracking: '', weight: '', shipper: '', contents: '' } }), { _shapes: shapes });
(async () => {
  let ok = true, why = '', T, open1, open5;
  const fail = m => { ok = false; why += m + '; '; };
  const appends = from => T.ctl.bodies.slice(from).filter(b => b.op === 'append').map(b => (b.rows || []).map(r => r.id));
  try {
    T = await I.open();
    const g1 = new Promise(r => { open1 = r; }), g5 = new Promise(r => { open5 = r; });
    T.ctl.hook = async (op, body) => {
      if (op !== 'claude') return;
      const ids = (body.images || []).map(L.idOf);
      if (ids.includes('L2')) await g1; else if (ids.includes('L3')) await g5;
    };
    await G.seed(T.t, [reading('orda0001', 1, ['L2', 'B']), G.readyBox({ id: 'ordb0001', seq: 2, row: row(2) }), G.readyBox({ id: 'ordc0001', seq: 3, ok: false, row: Object.assign(row(3), { weight: '' }) }),
      G.readyBox({ id: 'ordd0001', seq: 4, row: row(4) }), reading('orde0001', 5, ['L3', 'C']), G.readyBox({ id: 'ordf0001', seq: 6, row: row(6) })]);   // (#6: behind #1 too)
    await T.t.ev('(window.__said = [], (n0 => { notice = (m, ...x) => { if (m) window.__said.push(m); return n0(m, ...x); }; })(notice), 1)');
    await T.t.ev('queueRead("orda0001"), 1');
    await L.waitFor(T.t, 'S.active.has("orda0001")', 10000);
    // (a) the bar's Send
    let from = I.mark(T);
    if (await T.t.ev('document.querySelector("#sendBtn").dataset.mode') !== 'send') throw new Error('setup: the bar is not on Send: ' + await T.t.page.textContent('#sendBtn'));
    await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(800);
    if (appends(from).length) fail('(a) written while #1 is read: ' + JSON.stringify(appends(from)));
    const said = await T.t.ev('JSON.stringify(window.__said)').then(JSON.parse);
    if (!said.includes('Boxes #2, #4, #6 wait for the boxes before them to finish reading, then go in.')) fail('(a) notices: ' + JSON.stringify(said));
    // (b) Park on #3
    await H.openCard(T, 'ordc0001');
    await T.t.page.click('[data-id="ordc0001"] [data-act="park"]'); await T.t.page.waitForTimeout(800);
    if (appends(from).length) fail('(b) written while #1 is read: ' + JSON.stringify(appends(from)));
    const pc = (await H.app(T.t, 'ordc0001')).card.panel;
    if (!pc.includes('Waits for box #1 to finish reading, then goes in red.')) fail('(b) hold panel: ' + JSON.stringify(pc));
    // (c) #1's read ends
    open1();
    await L.waitFor(T.t, '["ordb0001", "ordc0001", "ordd0001", "ordf0001"].every(id => S.boxes.get(id).sheetRow)', 20000).catch(() => {});
    await H.idle(T);
    const r = {}; for (const id of ['orda0001', 'ordb0001', 'ordc0001', 'ordd0001', 'ordf0001']) r[id] = (await I.st(T.t, id)).row;
    if (r.orda0001 || !r.ordb0001 || !(r.ordb0001 < r.ordc0001 && r.ordc0001 < r.ordd0001 && r.ordd0001 < r.ordf0001) || !H.allRed(T.sh, r.ordc0001)) fail('(c) rows: ' + JSON.stringify(r));
    // (d) auto-send on
    await G.setLs(T.t, { autoSend: '1' }); await T.t.ev('S.autoSend = true, 1');
    await T.t.ev('queueRead("orde0001"), 1');
    await L.waitFor(T.t, 'S.active.has("orde0001")', 10000);
    await T.t.ev(`saveBox(Object.assign(structuredClone(S.boxes.get('ordd0001')), { id: 'ordg0001', seq: 7, row: Object.assign({}, S.boxes.get('ordd0001').row, { customer: 'CUSTOMER 7', tracking: '1Z0000000000007007' }), sheetRow: null, sentCells: null, sentAt: null, rid: undefined, rowState: undefined, accepted: undefined, wrote: undefined, status: 'read', ok: true, photosLinked: false, sendTry: undefined })).then(() => 1)`);
    from = I.mark(T);
    await I.tap(T, 'ordg0001', 'send1').catch(() => {});
    await T.t.page.waitForTimeout(500);
    if (appends(from).length) fail('(d) written while #5 is read: ' + JSON.stringify(appends(from)));
    open5();
    await L.waitFor(T.t, 'S.boxes.get("orde0001").sheetRow && S.boxes.get("ordg0001").sheetRow', 20000).catch(() => {});
    const e = (await I.st(T.t, 'orde0001')).row, f = (await I.st(T.t, 'ordg0001')).row;
    if (!e || !f || e > f) fail('(d) rows #5 ' + e + ', #7 ' + f + ': ' + JSON.stringify(appends(from)));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (open1) open1(); if (open5) open5(); if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
