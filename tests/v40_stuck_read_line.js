// The reading line (owner, Dec 9 2026). Against Code.gs (box codes on), the fake Claude of lib_g1. (a) "Read one box at a
// time" on (the default): box #1's read hangs; #2 and #3 wait. Once #1 has taken SLOW_READ_MS (60 s; 1.5 s here) #2 starts
// beside it — never #3 too (2 at most). #2 reads Ready first, but auto-send never sends it ahead of #1: it waits, and once #1
// reads Ready both go in, #1 first. (b) Settings → FEATURES "Read one box at a time" off (saved on the phone): 3 boxes read
// at once from the start.
'use strict';
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_stuck_read_line';
const box = (id, seq, shapes) => Object.assign(G.readyBox({ id, seq, status: 'error', readError: 'Reading failed. Tap Read again.', read: null, ok: false, row: { customer: '', tracking: '', weight: '', shipper: '', contents: '' } }), { _shapes: shapes });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  const active = () => T.t.ev('JSON.stringify([...S.active].map(id => S.boxes.get(id).seq).sort())').then(JSON.parse);
  try {
    T = await I.open();
    let open1, open2; const gate1 = new Promise(r => { open1 = r; }), gate2 = new Promise(r => { open2 = r; });
    let all = false;
    T.ctl.hook = async (op, body) => {
      if (op !== 'claude') return;
      if (all) await gate2;
      else if ((body.images || []).some(im => L.idOf(im) === 'L2')) await gate1;   // box #1's label (and its tracking check)
    };
    await G.seed(T.t, [box('linea001', 1, ['L2', 'B']), box('lineb001', 2, ['L3', 'C']), box('linec001', 3, ['L4', 'D'])]);
    await T.t.ev('(() => { try { SLOW_READ_MS = 1500; } catch (e) {} return 1; })()');
    await G.setLs(T.t, { autoSend: '1' }); await T.t.ev('S.autoSend = true, 1');
    // (a)
    if (!(await T.t.ev('S.oneRead && document.querySelector("#setOneRead").checked'))) fail('(a) "Read one box at a time" is not on by default');
    await T.t.ev('queueRead("linea001"), queueRead("lineb001"), queueRead("linec001"), 1');
    await T.t.page.waitForTimeout(700);
    const a0 = await active();
    if (JSON.stringify(a0) !== '[1]') fail('(a) before 1.5 s: reading ' + JSON.stringify(a0));
    await L.waitFor(T.t, 'S.active.has("lineb001")', 5000).catch(() => {});
    const a1 = await active();
    if (JSON.stringify(a1) !== '[1,2]') fail('(a) after 1.5 s: reading ' + JSON.stringify(a1));
    await L.waitFor(T.t, 'S.boxes.get("lineb001").status === "read" && S.active.size === 2', 10000).catch(() => {});   // #2 done; #3 started in its place? never: #1 still slow → 2 at most
    await T.t.page.waitForTimeout(1500);
    const mid = await T.t.ev('JSON.stringify({ b: viewStatus(S.boxes.get("lineb001")), row: S.boxes.get("lineb001").sheetRow || 0, act: [...S.active].map(id => S.boxes.get(id).seq).sort() })').then(JSON.parse);
    if (mid.b !== 'ready' || mid.row) fail('(a) #2 while #1 still reads: ' + JSON.stringify(mid));
    if (mid.act.length > 2) fail('(a) more than 2 at once: ' + JSON.stringify(mid.act));
    open1();
    await L.waitFor(T.t, 'S.boxes.get("linea001").sheetRow && S.boxes.get("lineb001").sheetRow', 20000).catch(() => {});
    await G.idle(T.t, 60000);
    const r1 = await I.st(T.t, 'linea001'), r2 = await I.st(T.t, 'lineb001');
    if (!r1.row || !r2.row || r1.row > r2.row) fail('(a) sheet order: #1 row ' + r1.row + ', #2 row ' + r2.row);
    // (b) off: 3 at once
    await G.setLs(T.t, { autoSend: '0' }); await T.t.ev('S.autoSend = false, 1');
    await T.t.page.click('#gearBtn'); await T.t.page.click('#setOneRead'); await T.t.page.click('#setBack');
    if (await T.t.page.evaluate(() => localStorage.getItem('oneRead')) !== '0' || await T.t.ev('S.oneRead')) fail('(b) the switch did not turn off and save');
    all = true;
    await T.t.ev('["linea001", "lineb001", "linec001"].forEach(id => queueRead(id, { effort: "high", careful: true })), 1');
    await T.t.page.waitForTimeout(800);
    const b0 = await active();
    if (JSON.stringify(b0) !== '[1,2,3]') fail('(b) reading ' + JSON.stringify(b0));
    open2(); await G.idle(T.t, 60000);
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
