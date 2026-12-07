// SPEC-HOLD 7.3 A2 (3.3): a box held before it is in the sheet goes in at once, as if Send were tapped the moment it is
// Ready, and the hold follows the append's answer. Auto-send is off. (a) Ready: one append, then one hold — no Send tap;
// its two quick reasons and typed text reach the red row's note. (b) Being read: nothing goes while it reads; the card
// says so; the read ends Ready → append + hold. (c) Warnings: nothing goes; the card says what to do; the bar counts it
// and opens it; fixed and "Looks good" → append + hold. (d) A repeat: the repeat bar opens (no hold); Skip → the card
// says to tap Send, and no repeat bar comes back by itself — (d2) nor when it was the box in progress and the operator's
// own Send tap found the repeat. (e) A watch-list name that appeared after the hold stops its send with a notice. (f)
// Released before it was sent: no request at all. (g) A count being fixed (+ / −) holds the send until the 2-second pause
// ends; the append has the final count.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, L } = I;
const NAME = 'v40_hold_app_before_send';
const COUNT = 'COUNT UNSURE — ALPHA SHOE: SAME ITEM OR MORE?';
const box = (id, seq, o = {}) => G.readyBox(Object.assign({ id, seq }, o, { row: Object.assign({ customer: 'CUSTOMER ' + seq, tracking: '1Z00000000000020' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' }, o.row || {}) }));
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const ops = from => T.ctl.bodies.slice(from).filter(b => b.op === 'append' || b.op === 'hold').map(b => b.op);
  const panel = async id => (await H.app(T.t, id)).card.panel;
  try {
    T = await I.open();
    await G.seed(T.t, [box('readya01', 1), box('readyb01', 2, { row: { customer: 'JOHN SMITH', tracking: 'TBA111111111111' } }),
      box('checkc01', 3, { ok: false, row: { weight: '' }, flags: [COUNT] }), box('watche01', 5, { ok: false, row: { customer: 'WATCH ME', weight: '' } }),
      box('relf0001', 6, { ok: false, row: { weight: '' } }), box('countg01', 7, { ok: false, flags: [COUNT] })]);
    await H.idle(T);
    // (a) Ready: two quick reasons and typed text, all in the red row's note
    let from = I.mark(T);
    await H.holdTap(T, 'readya01', { why: ['Damaged', 'Wrong count'], text: 'corner crushed' });
    const a = await I.st(T.t, 'readya01');
    if (JSON.stringify(ops(from)) !== '["append","hold"]') fail('(a) requests: ' + JSON.stringify(ops(from)));
    if (!a.row || !H.allRed(T.sh, a.row) || !(await H.app(T.t, 'readya01')).held) fail('(a) row ' + a.row + ' red ' + (a.row && H.allRed(T.sh, a.row)));
    const ha = H.holdOps(T, from)[0] || {};
    if (JSON.stringify([ha.why, ha.text]) !== '[["Damaged","Wrong count"],"corner crushed"]') fail('(a) the hold request\'s reason: ' + JSON.stringify([ha.why, ha.text]));
    if (!a.row || !/^HELD [^\n]+ · main code · 1Z0000000000002001\nDamaged, Wrong count: corner crushed$/.test(H.noteAt(T.sh, a.row))) fail('(a) the note: ' + JSON.stringify(a.row && H.noteAt(T.sh, a.row)));
    // (b) being read
    let open; const gate = new Promise(r => { open = r; });
    T.ctl.hook = async op => { if (op === 'claude') await gate; };
    await T.t.ev("queueRead('readyb01', { effort: 'high', careful: true, waiting: true }), 1");
    await L.waitFor(T.t, "S.active.has('readyb01')", 10000);
    from = I.mark(T);
    await H.holdTap(T, 'readyb01', { wait: false });
    await T.t.page.waitForTimeout(400);
    if (ops(from).length) fail('(b) sent while reading: ' + JSON.stringify(ops(from)));
    if (!(await panel('readyb01')).includes('Not in the sheet yet. It goes in red as soon as it is read.')) fail('(b) panel: ' + await panel('readyb01'));
    open(); T.ctl.hook = null;
    await H.idle(T);
    const b = await I.st(T.t, 'readyb01');
    if (JSON.stringify(ops(from)) !== '["append","hold"]' || !b.row || !H.allRed(T.sh, b.row)) fail('(b) after the read: ' + JSON.stringify(ops(from)) + ' row ' + b.row);
    // (c) warnings
    from = I.mark(T);
    await H.holdTap(T, 'checkc01');
    if (ops(from).length) fail('(c) sent with warnings: ' + JSON.stringify(ops(from)));
    const c = await H.app(T.t, 'checkc01');
    if (!c.card.panel.includes('Not in the sheet: fix what the card asks below and tap Looks good (or Read again). Then it goes in red.')) fail('(c) panel: ' + c.card.panel);
    if (JSON.stringify(c.card.badges) !== '["HELD","Check"]') fail('(c) badges: ' + JSON.stringify(c.card.badges));
    const bar = (await T.t.page.textContent('#sendBtn')).trim();
    if (bar !== '1 hold not in the sheet yet — tap to see') fail('(c) bar: ' + bar);
    await T.t.ev("S.expanded.clear(), S.day = TODAY(), render(), 1");
    await T.t.page.click('#sendBtn'); await T.t.page.waitForTimeout(300);
    const after = await T.t.ev("JSON.stringify({ ex: S.expanded.has('checkc01'), filter: (document.querySelector('#dayChips .active') || {}).dataset ? document.querySelector('#dayChips .active').dataset.statusFilter : '', shown: [...document.querySelectorAll('#boxes > .card')].map(e => e.dataset.id) })").then(JSON.parse);
    if (!after.ex || after.filter !== 'onhold' || !after.shown.includes('checkc01')) fail('(c) bar tap: ' + JSON.stringify(after));
    await H.idle(T);
    await T.t.page.fill('[data-id="checkc01"] [data-field="weight"]', '5'); await T.t.page.press('[data-id="checkc01"] [data-field="weight"]', 'Tab');
    await T.t.page.waitForTimeout(900);
    if (ops(from).length) fail('(c) sent before Looks good: ' + JSON.stringify(ops(from)));
    await I.tap(T, 'checkc01', 'ok');
    await T.t.page.waitForTimeout(2500); await H.idle(T);
    const cc = await I.st(T.t, 'checkc01');
    if (JSON.stringify(ops(from)) !== '["append","hold"]' || !cc.row || !H.allRed(T.sh, cc.row)) fail('(c) after Looks good: ' + JSON.stringify(ops(from)) + ' row ' + cc.row);
    await T.t.ev("statusFilter = '', render(), 1");
    // (d) a repeat
    await G.seed(T.t, [box('repeatd1', 4, { row: { customer: 'DELTA', tracking: '1Z0000000000002099' } })]);
    await H.idle(T);
    I.other(T, { id: 'otherd01', cells: ['DELTA', '1Z0000000000002099', '1', '4', 'UPS', 'NO INVOICE', 'X (1 TOTAL)'], photo: false });
    from = I.mark(T);
    await H.holdTap(T, 'repeatd1');
    const planOpen = await T.t.ev("!!S.plan && !document.querySelector('#plan').hidden");
    if (!planOpen || H.holdOps(T, from).length) fail('(d) repeat bar ' + planOpen + ', holds ' + H.holdOps(T, from).length);
    await T.t.page.click('#planSkip'); await H.idle(T);
    if (!(await panel('repeatd1')).includes('Not in the sheet. Tap Send to sheet to put it in (red).')) fail('(d) panel after Skip: ' + await panel('repeatd1'));
    from = I.mark(T);
    for (let i = 0; i < 3; i++) { await T.t.ev('autoSend(), 1'); await T.t.page.waitForTimeout(300); }
    if (ops(from).length || await T.t.ev('!!S.plan')) fail('(d) a repeat bar came back: ' + JSON.stringify(ops(from)));
    // (d2) the box in progress held (it goes in once it is finished), then the operator's own Send tap on it finds a
    // repeat: Skip — the repeat bar never comes back by itself, and nothing more is sent
    await G.seed(T.t, [box('curbox08', 8, { row: { customer: 'ECHO', tracking: '1Z0000000000002098' } })]);
    await H.idle(T);
    I.other(T, { id: 'otherd08', cells: ['ECHO', '1Z0000000000002098', '1', '4', 'UPS', 'NO INVOICE', 'X (1 TOTAL)'], photo: false });
    await T.t.ev("S.current = 'curbox08', ls.set('curBox', 'curbox08'), render(), 1");
    from = I.mark(T);
    await H.holdTap(T, 'curbox08');
    if (ops(from).length) fail('(d2) sent while it was the box in progress: ' + JSON.stringify(ops(from)));
    await I.tap(T, 'curbox08', 'send1'); await T.t.page.waitForTimeout(800);
    if (!(await T.t.ev("!!S.plan && !document.querySelector('#plan').hidden"))) fail('(d2) no repeat bar after the Send tap');
    await T.t.page.click('#planSkip'); await T.t.page.waitForTimeout(800); await H.idle(T);
    if (await T.t.ev('!!S.plan')) fail('(d2) the repeat bar came back by itself after Skip');
    for (let i = 0; i < 3; i++) { await T.t.ev('autoSend(), 1'); await T.t.page.waitForTimeout(300); }
    const d2 = await H.app(T.t, 'curbox08');
    if (await T.t.ev('!!S.plan') || ops(from).filter(o => o === 'append').length !== 1 || H.holdOps(T, from).length) fail('(d2) after Skip: ' + JSON.stringify(ops(from)));
    if (!d2.held || !d2.card.panel.includes('Not in the sheet. Tap Send to sheet to put it in (red).')) fail('(d2) panel after Skip: ' + d2.card.panel);
    // (d3) Send tapped, the repeat bar open, and THEN Hold: the notice never says it goes in now (the bar waits for the
    // operator); Skip — nothing more is sent by itself and the repeat bar never comes back
    await G.seed(T.t, [box('planbx09', 9, { row: { customer: 'FOXTROT', tracking: '1Z0000000000002097' } })]);
    await H.idle(T);
    const rep9 = I.other(T, { id: 'otherd09', cells: ['FOXTROT', '1Z0000000000002097', '1', '4', 'UPS', 'NO INVOICE', 'X (1 TOTAL)'], photo: false });
    from = I.mark(T);
    await I.tap(T, 'planbx09', 'send1'); await T.t.page.waitForTimeout(600);
    if (!(await T.t.ev("!!S.plan && !document.querySelector('#plan').hidden"))) fail('(d3) no repeat bar after the Send tap');
    await H.holdTap(T, 'planbx09', { wait: false }); await T.t.page.waitForTimeout(400);
    const n3 = await H.notice(T.t);
    if (n3 !== 'Box #9 is on hold on this phone. It goes into the sheet in red when you send it.') fail('(d3) notice with the repeat bar open: ' + n3);
    await T.t.page.click('#planSkip'); await T.t.page.waitForTimeout(800); await H.idle(T);
    for (let i = 0; i < 3; i++) { await T.t.ev('autoSend(), 1'); await T.t.page.waitForTimeout(300); }
    await H.idle(T);
    const d3 = await H.app(T.t, 'planbx09');
    if (await T.t.ev('!!S.plan') || ops(from).filter(o => o === 'append').length !== 1 || H.holdOps(T, from).length) fail('(d3) after Skip: ' + JSON.stringify(ops(from)) + ' bar ' + await T.t.ev('!!S.plan'));
    if (!d3.held || !d3.card.panel.includes('Not in the sheet. Tap Send to sheet to put it in (red).')) fail('(d3) panel after Skip: ' + d3.card.panel);
    if (await T.t.ev('!!S.plan')) { await T.t.page.click('#planSkip'); await T.t.page.waitForTimeout(500); await H.idle(T); }
    // (d3, then) the repeat row goes; the operator taps Send and gets no answer: that tap is its hold's send — it goes
    // again at the next sheet check that answers, and the hold follows
    T.sh.deleteRows(rep9.row, 1);
    T.ctl.hook = async op => (op === 'append' ? 'ABORT' : undefined);
    from = I.mark(T);
    await I.tap(T, 'planbx09', 'send1'); await T.t.page.waitForTimeout(400);
    T.ctl.hook = null;
    await I.sync(T); await H.idle(T);
    const d3b = await I.st(T.t, 'planbx09');
    if (JSON.stringify(ops(from)) !== '["append","append","hold"]' || !d3b.row || !H.allRed(T.sh, d3b.row)) fail('(d3) Send with no answer, then the sheet check: ' + JSON.stringify(ops(from)) + ' row ' + d3b.row);
    // (d4) Hold tapped while its own send is on its way, and the backend refuses that send: it is the operator's (Send),
    // never sent again by itself
    await G.seed(T.t, [box('flybx010', 10, { row: { customer: 'GOLF' } })]);
    await H.idle(T);
    let go4; const gate4 = new Promise(r => { go4 = r; });
    T.ctl.hook = async op => { if (op === 'append') { await gate4; return { error: 'The sheet refused this send (test).' }; } };
    from = I.mark(T);
    await T.t.ev("planSend([S.boxes.get('flybx010')]), 1");
    await L.waitFor(T.t, "S.sending.has('flybx010')", 5000);
    await H.holdTap(T, 'flybx010', { wait: false });
    const n4 = await H.notice(T.t);
    if (/in red now|once it is ready/.test(n4)) fail('(d4) notice while its send is on its way: ' + n4);
    go4(); await T.t.page.waitForTimeout(500); T.ctl.hook = null; await H.idle(T);
    for (let i = 0; i < 3; i++) { await T.t.ev('autoSend(), 1'); await T.t.page.waitForTimeout(300); }
    await H.idle(T);
    const d4 = await H.app(T.t, 'flybx010');
    if (ops(from).filter(o => o === 'append').length !== 1 || H.holdOps(T, from).length || d4.row) fail('(d4) a refused send went again by itself: ' + JSON.stringify(ops(from)));
    if (!d4.held || !d4.card.panel.includes('Not in the sheet. Tap Send to sheet to put it in (red).')) fail('(d4) panel: ' + d4.card.panel);
    // (d5) the same, but the send gets no answer (no signal): it is the hold's send now — it goes again once the sheet
    // answers (the next sheet check), and the hold follows
    await G.seed(T.t, [box('flybx011', 11, { row: { customer: 'HOTEL' } })]);
    await H.idle(T);
    let go5; const gate5 = new Promise(r => { go5 = r; });
    T.ctl.hook = async op => { if (op === 'append') { await gate5; return 'ABORT'; } };
    from = I.mark(T);
    await T.t.ev("planSend([S.boxes.get('flybx011')]), 1");
    await L.waitFor(T.t, "S.sending.has('flybx011')", 5000);
    await H.holdTap(T, 'flybx011', { wait: false });
    go5(); await T.t.page.waitForTimeout(500); T.ctl.hook = null; await H.idle(T);
    await I.sync(T); await H.idle(T);
    const d5 = await I.st(T.t, 'flybx011');
    if (JSON.stringify(ops(from)) !== '["append","append","hold"]' || !d5.row || !H.allRed(T.sh, d5.row)) fail('(d5) no answer, then the sheet check: ' + JSON.stringify(ops(from)) + ' row ' + d5.row);
    // (e) a watch-list name that appeared after the hold
    from = I.mark(T);
    await H.holdTap(T, 'watche01');
    await T.t.ev("S.watch = parseWatch(['WATCH ME (call the office)']), 1");
    await T.t.page.fill('[data-id="watche01"] [data-field="weight"]', '5'); await T.t.page.press('[data-id="watche01"] [data-field="weight"]', 'Tab');
    await T.t.page.waitForTimeout(2200); await H.idle(T);
    const n = await H.notice(T.t);
    if (ops(from).length || !/^Box #5: WATCH LIST: CALL THE OFFICE — check it, then tap Send\./.test(n)) fail('(e) ' + JSON.stringify(ops(from)) + ' notice ' + n);
    await T.t.ev("S.watch = [], 1");
    // (f) released before it was sent
    from = I.mark(T);
    await H.holdTap(T, 'relf0001');
    await H.releaseTap(T, 'relf0001');
    const f = await H.app(T.t, 'relf0001');
    if (T.ctl.bodies.length !== from && T.ctl.bodies.slice(from).some(q => q.op === 'append' || q.op === 'hold')) fail('(f) requests: ' + JSON.stringify(ops(from)));
    if (f.onHold || f.held || f.row) fail('(f) after release: ' + JSON.stringify(f.onHold));
    // (g) the count pause
    from = I.mark(T);
    await H.holdTap(T, 'countg01');
    await H.openCard(T, 'countg01');
    await T.t.page.click('[data-id="countg01"] [data-act="lineqty"][data-d="1"]');
    await T.t.page.waitForTimeout(100);
    if ((await I.st(T.t, 'countg01')).view !== 'ready') fail('(g) not Ready after +');
    await T.t.ev('autoSend(), 1'); await T.t.page.waitForTimeout(400);
    if (ops(from).length) fail('(g) sent during the count pause: ' + JSON.stringify(ops(from)));
    for (let i = 0; i < 2; i++) { await T.t.page.click('[data-id="countg01"] [data-act="lineqty"][data-d="1"]'); await T.t.page.waitForTimeout(250); }
    if (ops(from).length) fail('(g) sent during the count pause (2): ' + JSON.stringify(ops(from)));
    await T.t.page.waitForTimeout(4500); await H.idle(T);
    const app0 = T.ctl.bodies.slice(from).find(q => q.op === 'append'), g = await I.st(T.t, 'countg01');
    if (!app0 || !/\(4 TOTAL\)/.test(app0.rows[0].cells[6]) || JSON.stringify(ops(from)) !== '["append","hold"]' || !H.allRed(T.sh, g.row)) fail('(g) ' + JSON.stringify(ops(from)) + ' ' + (app0 && app0.rows[0].cells[6]));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
