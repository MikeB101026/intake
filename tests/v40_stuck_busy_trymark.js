// A send refused before anything was written leaves no try mark (review of f98d278, Dec 9 2026). Against Code.gs with box
// codes NOT set up (WAIT mode: a lost answer can't be found by its code). A box with no real tracking number
// ("DELIVERED BY VENDOR"): (a) a tapped Send the backend answers busy goes again by itself — no "may already be in the
// sheet" question pops up, it isn't marked so, and it goes in once (one row). (b) The same on auto-send: never held as
// "may already be in the sheet". (c) An earlier try's mark stays (a second busy answer on a box tried before).
'use strict';
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_stuck_busy_trymark';
const box = (id, seq) => G.readyBox({ id, seq, row: { customer: 'VENDOR ' + seq, tracking: 'DELIVERED BY VENDOR', weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' } });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const dialogs = [];
  const st = id => T.t.ev(`JSON.stringify((b => ({ row: b.sheetRow || 0, may: b.mayBeIn || '', held: S.held.has(b.id), heldTrk: b.heldTrk || '', tried: !!b.sendTry }))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
  const rowsOf = name => T.sh.findRows((x, n) => String(T.sh.get(n, 1) || '') === name).length;
  try {
    T = await I.open({ v: '11off' });
    T.t.page.on('dialog', d => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
    let busy = 0;
    T.ctl.hook = async op => { if (op === 'append' && busy) { busy--; return { error: 'The backend is busy. Try again in a moment.' }; } };
    // (a) a tap
    await G.seed(T.t, [box('trya0001', 1)]);
    await T.t.ev('(() => { try { BUSY_SEND_MS = 400; } catch (e) {} return 1; })()');
    if (await T.t.ev('idMode()')) throw new Error('setup: box codes are on');
    busy = 1;
    await I.tap(T, 'trya0001', 'send1');
    await L.waitFor(T.t, 'S.boxes.get("trya0001").sheetRow', 15000).catch(() => {});
    await G.idle(T.t);
    const a = await st('trya0001');
    if (!a.row || a.may || dialogs.length || rowsOf('VENDOR 1') !== 1) fail('(a) ' + JSON.stringify(Object.assign(a, { dialogs, rows: rowsOf('VENDOR 1') })));
    // (b) auto-send
    await G.seed(T.t, [box('tryb0001', 2)]);
    await T.t.ev('(() => { try { BUSY_SEND_MS = 400; } catch (e) {} return 1; })()');
    busy = 1;
    await G.setLs(T.t, { autoSend: '1' }); await T.t.ev('S.autoSend = true, autoSend(), 1');
    await L.waitFor(T.t, 'S.boxes.get("tryb0001").sheetRow', 15000).catch(() => {});
    await G.idle(T.t);
    const b = await st('tryb0001');
    if (!b.row || b.may || b.held || b.heldTrk || dialogs.length || rowsOf('VENDOR 2') !== 1) fail('(b) ' + JSON.stringify(Object.assign(b, { dialogs, rows: rowsOf('VENDOR 2') })));
    // (c) tried before: its mark stays
    await G.setLs(T.t, { autoSend: '0' });
    await G.seed(T.t, [Object.assign(box('tryc0001', 3), { sendTry: { at: Date.now() - 60000, bv: 11, trk: 'DELIVERED BY VENDOR', sent: ['VENDOR 3', 'DELIVERED BY VENDOR', '1', '4', 'UPS', 'NO INVOICE', 'ALPHA SHOE (1 TOTAL)'] } })]);
    await T.t.ev('(() => { try { BUSY_SEND_MS = 60000; } catch (e) {} return 1; })()');
    busy = 1;
    await T.t.ev('S.sendAfter.clear(), planSend([S.boxes.get("tryc0001")], true).then(() => 1)');   // (as auto-send: no question)
    await G.idle(T.t);
    const c = await st('tryc0001');
    if (!c.tried) fail('(c) the earlier try\'s mark went: ' + JSON.stringify(c));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
