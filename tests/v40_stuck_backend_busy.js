// The backend busy on a send is no fault of the box (owner, Dec 9 2026). Against Code.gs (box codes on). (a) Auto-send: the
// backend answers busy, then Apps Script's "Lock timeout…", then busy again: the box is never held, shows no error, nothing
// counts towards the pause, and it goes in by itself once the backend takes it (one row). (b) A tapped Send answered busy
// goes again by itself, no second tap. (c) Three real refusals in a row still pause auto-send; the bar shows "Resume
// auto-send", and a tap on it sends again at once (the refused boxes stay waiting for a tap). (d) Paused again, it starts
// again by itself after PAUSE_MS (5 min; 1.5 s here).
'use strict';
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_stuck_backend_busy';
const BUSY = 'The backend is busy. Try again in a moment.', LOCK = 'Lock timeout: another process was holding the lock for too long.';
const box = (id, seq, name) => G.readyBox({ id, seq, row: { customer: name || 'CUSTOMER ' + seq, tracking: '1Z00000000000050' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' } });
const FAST = '(() => { try { BUSY_SEND_MS = 400; PAUSE_MS = 1500; } catch (e) {} return 1; })()';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const appends = from => T.ctl.bodies.slice(from).filter(b => b.op === 'append');
  const state = id => T.t.ev(`JSON.stringify((b => ({ row: b.sheetRow || 0, held: S.held.has(b.id), fails: S.autoSendFails || 0, paused: !!S.autoSendPaused, err: b.sendError || '' }))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
  try {
    T = await I.open();
    const answers = [], refuse = new Set();
    T.ctl.hook = async (op, body) => {
      if (op !== 'append') return;
      if ((body.rows || []).some(r => refuse.has(r.cells[0]))) return { error: 'The sheet refused this (test).' };
      if (answers.length) return { error: answers.shift() };
    };
    // (a) auto-send: busy, lock timeout, busy
    answers.push(BUSY, LOCK, BUSY);
    let from = I.mark(T);
    await G.seed(T.t, [box('busya001', 1)]); await T.t.ev(FAST);
    await G.setLs(T.t, { autoSend: '1' }); await T.t.ev('S.autoSend = true, autoSend(), 1');
    await L.waitFor(T.t, 'S.boxes.get("busya001").sheetRow', 20000).catch(() => {});
    const a = await state('busya001'), ra = await I.st(T.t, 'busya001');
    if (!a.row || a.held || a.fails || a.paused || a.err || appends(from).length !== 4 || I.rowOf(T.sh, ra.rid).length !== 1) fail('(a) ' + JSON.stringify(Object.assign(a, { appends: appends(from).length })));
    // (b) a tapped Send answered busy
    await G.setLs(T.t, { autoSend: '0' });
    answers.push(BUSY); from = I.mark(T);
    await G.seed(T.t, [box('busyb001', 2)]); await T.t.ev(FAST);
    await I.tap(T, 'busyb001', 'send1');
    await L.waitFor(T.t, 'S.boxes.get("busyb001").sheetRow', 15000).catch(() => {});
    const b = await state('busyb001');
    if (!b.row || b.held || b.err || appends(from).length !== 2) fail('(b) ' + JSON.stringify(Object.assign(b, { appends: appends(from).length })));
    // (c) three real refusals pause auto-send; Resume auto-send
    for (const n of ['DAN', 'EVE', 'FAY']) refuse.add(n + ' REFUSED');
    await G.seed(T.t, [box('busyd001', 4, 'DAN REFUSED'), box('busye001', 5, 'EVE REFUSED'), box('busyf001', 6, 'FAY REFUSED')]);
    await T.t.ev('(() => { try { BUSY_SEND_MS = 400; PAUSE_MS = 600000; } catch (e) {} return 1; })()');
    await G.setLs(T.t, { autoSend: '1' }); await T.t.ev('S.autoSend = true, autoSend(), 1');
    await L.waitFor(T.t, 'S.autoSendPaused', 20000).catch(() => {});
    await G.idle(T.t);
    if (!(await T.t.ev('!!S.autoSendPaused'))) fail('(c) not paused after three refusals');
    const resume = await T.t.ev(`(e => e && !e.hidden && !e.closest('[hidden]') ? e.textContent : '')(document.querySelector('#resumeBtn'))`);
    if (resume !== 'Resume auto-send') fail('(c) the bar\'s Resume button: ' + JSON.stringify(resume));
    refuse.clear();
    await T.t.ev(`saveBox(Object.assign(structuredClone(S.boxes.get('busyd001')), { id: 'busyg001', seq: 7, row: Object.assign({}, S.boxes.get('busyd001').row, { customer: 'GUS CLEAN', tracking: '1Z0000000000005007' }), sendError: undefined, sendTry: undefined })).then(() => 1)`);
    await T.t.page.waitForTimeout(800);
    if ((await state('busyg001')).row) fail('(c) a box went in while paused');
    await T.t.page.click('#resumeBtn');
    await L.waitFor(T.t, 'S.boxes.get("busyg001").sheetRow', 15000).catch(() => {});
    const g = await state('busyg001');
    if (!g.row || g.paused) fail('(c) after Resume auto-send: ' + JSON.stringify(g));
    if ((await state('busyd001')).row || !(await state('busyd001')).held) fail('(c) a refused box went in by itself: ' + JSON.stringify(await state('busyd001')));
    if (!(await T.t.ev(`document.querySelector('#resumeBtn').hidden`))) fail('(c) Resume still shown');
    // (d) paused again: it starts again by itself
    await T.t.ev('(() => { try { PAUSE_MS = 1500; } catch (e) {} return 1; })()');
    for (const n of ['HAL', 'IDA', 'JOE']) refuse.add(n + ' REFUSED');
    await T.t.ev(`Promise.all([['busyh001', 8, 'HAL REFUSED'], ['busyi001', 9, 'IDA REFUSED'], ['busyj001', 10, 'JOE REFUSED']].map(([id, seq, customer]) => saveBox(Object.assign(structuredClone(S.boxes.get('busyd001')), { id, seq, row: Object.assign({}, S.boxes.get('busyd001').row, { customer, tracking: '1Z00000000000050' + String(seq).padStart(2, '0') }), sendError: undefined, sendTry: undefined })))).then(() => { autoSend(); return 1; })`);
    await L.waitFor(T.t, 'S.autoSendPaused', 20000).catch(() => {});
    if (!(await T.t.ev('!!S.autoSendPaused'))) fail('(d) not paused again: ' + await T.t.ev('JSON.stringify({ fails: S.autoSendFails, one: S.autoOne, held: [...S.held], ap: T_AP })'.replace('T_AP', JSON.stringify(appends(0).slice(-8).map(b => (b.rows || []).map(r => r.cells[0]))))));
    refuse.clear();
    await T.t.ev(`saveBox(Object.assign(structuredClone(S.boxes.get('busyd001')), { id: 'busyk001', seq: 11, row: Object.assign({}, S.boxes.get('busyd001').row, { customer: 'KIM CLEAN', tracking: '1Z0000000000005011' }), sendError: undefined, sendTry: undefined })).then(() => 1)`);
    await L.waitFor(T.t, '!S.autoSendPaused && S.boxes.get("busyk001").sheetRow', 15000).catch(() => {});
    if (!(await state('busyk001')).row) fail('(d) auto-send did not start again by itself: ' + JSON.stringify(await state('busyk001')));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
