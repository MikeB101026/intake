// The old version's copy (v39/, Settings → Open old version) shares the phone's access code with the new app, so backend
// v11 sees one device: its photo save by row number (v39's) is not stopped on a row that carries a box code of that
// device, and v39 took over a row of the same tracking as its own lost send ("its send went through but the reply got
// lost") whatever box's code the row carries. Backend v11 (codes on), a v40 phone and the copy on the same access code.
//  1) The v40 phone sends a box (its row carries the box's code, its photos saved there). In the copy a box of the same
//     tracking waits after a send that got no answer. The copy's sheet check sees the row: it must not take it over or
//     save its photos there (owner, Dec 8 2026: the copy must never touch the new app's boxes).
//  2) In the copy another box's send got no answer; the v40 phone then sends a box of that tracking; the copy sends its
//     box again before its sheet check saw the row: the repeat must not be taken as its own row either (it is a repeat
//     the operator decides on).
const R = require('./lib_loop_oldphones.js');
const NAME = 'v40_old_copy_foreign_row';
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    W = R.world({ v: 11 });
    const A = await R.phone(W, { app: 'v40' }), C = await R.phone(W, { app: 'v40' });   // the same access code ('tok')
    for (const X of [A, C]) await X.t.page.route('https://script.google.com/**', r => r.abort());   // never the real backend
    const T1 = '1Z0000000000000F01', T2 = '1Z0000000000000F02';
    const sendNew = async (id, seq, customer, tracking) => {
      await R.seed(A, [R.ready({ id, seq, row: { customer, tracking, weight: '3', contents: 'A (1 TOTAL)' } })]);
      await R.tapCard(A, id, 'send1'); await R.idle(A);
      const r = R.rowsOfCustomer(W.sh, customer)[0];
      if (!r || String(W.sh.id(r)).split('.')[0] !== id || R.linksAt(W.sh, r).length !== 2 || !(await R.box(A, id)).linked)
        throw new Error(`setup: the new app's ${customer}: row ${r}, code ${r && W.sh.id(r)}, links ${r && R.linksAt(W.sh, r).length}`);
      return r;
    };
    // a box of the copy whose send got no answer (it was sent from row `from` on; nothing reached the sheet)
    const lost = (id, customer, tracking, from) => Object.assign(R.ready({ id, seq: 1, row: { customer, tracking, weight: '5', contents: 'B (1 TOTAL)' } }), { sendTry: { at: Date.now() - 120000, from } });
    const inject = async (P, b) => { const photos = ['L1', 'A'].map((s, i) => ({ id: `${b.id}p${i}`, shape: s, kind: i ? 'item' : 'label', box: b.id, t: Date.now() - 150000 })); b.photos = photos.map(p => p.id); await R.G.G2.inject(P.t, photos, [b], 'intake-v39'); };
    const photoWrites = () => C.bodies.filter(b => /^(photos|photosId|update|updateId|claim)$/.test(b.op));

    // 1) the copy's sheet check
    const r1 = await sendNew('newboxaaaa', 1, 'NEW ONE', T1), s1 = R.snap(W.sh, r1);
    await C.t.page.evaluate(() => localStorage.setItem('intake-v39:autoSend', '0'));    // the copy sends by tap here
    await inject(C, lost('oldboxxxxx', 'OLD ONE', T1, r1));
    await C.t.page.goto(new URL('v39/', C.t.page.url()).href, { waitUntil: 'load' });
    C.app = 'v39';
    await C.t.page.waitForFunction(() => typeof window.__ev === 'function');
    await C.t.page.waitForTimeout(900); await R.idle(C); await R.sync(C);
    const x = await R.box(C, 'oldboxxxxx');
    if (!x || x.row) fail(`the copy's box took over the new app's row ${r1}: ${JSON.stringify(x)}`);
    if (R.snap(W.sh, r1) !== s1) fail(`row ${r1} (the new app's box) changed: ${s1} -> ${R.snap(W.sh, r1)}`);
    if (photoWrites().length) fail('the copy wrote to the sheet: ' + JSON.stringify(photoWrites().map(b => [b.op, b.row])));

    // 2) the copy's send again, before its sheet check saw the new app's row
    let appended = false;
    C.hook = op => { if (op === 'append') appended = true; else if (op === 'dayRows' && !appended) return { rows: [] }; };   // (its sheet check: not yet)
    await inject(C, lost('oldboxyyyy', 'OLD TWO', T2, r1 + 1));
    await C.reload();
    const r2 = await sendNew('newboxbbbb', 2, 'NEW TWO', T2), s2 = R.snap(W.sh, r2);
    await R.tapCard(C, 'oldboxyyyy', 'send1'); await R.idle(C);
    C.hook = null; await R.sync(C);
    const y = await R.box(C, 'oldboxyyyy'), plan = await C.t.ev('!!S.plan');
    if (!appended) fail('setup: the copy\'s box was not sent again');
    if (!y || y.row) fail(`the copy's box sent again took over the new app's row ${r2}: ${JSON.stringify(y)}`);
    else if (!plan) fail('the copy\'s box sent again: no repeat for the operator to decide on');
    if (R.snap(W.sh, r2) !== s2) fail(`row ${r2} (the new app's box) changed: ${s2} -> ${R.snap(W.sh, r2)}`);
    if (R.rowsOfCustomer(W.sh, 'OLD TWO').length || R.rowsOfCustomer(W.sh, 'OLD ONE').length) fail('the copy wrote a repeat row');
    if (photoWrites().length) fail('the copy wrote to the sheet: ' + JSON.stringify(photoWrites().map(b => [b.op, b.row])));
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
    if (R.pageErrors(A).length || R.pageErrors(C).length) fail('page errors ' + JSON.stringify([R.pageErrors(A), R.pageErrors(C)]));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (W) await W.close().catch(() => {}); }
  R.report(NAME, ok, why);
})();
