// recheck-5 #5: a read the phone gave up on (READ_MS: "took too long") is most likely paid for all the same — the
// backend finishes the Anthropic call after the phone stopped waiting, and the answer is lost. Round 5 retried it like a
// read that never left (no signal): up to 3 times per app start, on every 30-second sheet check, and again after every
// app start (the count was kept in memory only), each try paid and none applied. Now a read that took too long goes
// again by itself once only, over app starts too; taking too long again, it is left to the operator (the card says Read
// again), and a read that ends well gives the next slow one its single retry back.
// (A) a sent card's Read again (high, careful) whose read never answers: 1 tap + 1 automatic retry, then nothing on
//     sheet checks, an app start, 'online' or a return to the screen; the read stays owed; Read again later reads it.
// (B) an unsent box stored in Error ("took too long"): one retry at start-up, then nothing (also after another start).
const { G, G2, L, makeBackend5 } = require('./lib_g5.js');
const NAME = 'v40_reads_timeout_once';
(async () => {
  const ctl = {};
  let hang = true;
  const paid = [];                                   // every main read that reached the backend (each one is paid)
  ctl.hook = async (kind, ids, body) => {
    if (!Array.isArray(ids)) return;                 // (lib_g4's own call: op, body)
    if (kind === 'main') paid.push({ ids, waiting: !!(body && body.waiting) });
    if (hang && (kind === 'main' || kind === 'label') && ids.some(x => x === 'L1' || x === 'L3')) await new Promise(() => {});   // never answers
  };
  const mains = shape => paid.filter(x => x.ids.includes(shape)).length;
  const t = await G.start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: makeBackend5(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const settle = async () => { await t.page.waitForTimeout(300); await L.waitFor(t, '!S.active.size && !S.readQ.length && !syncBusy', 20000); await t.page.waitForTimeout(300); };
  // An app start: its first sheet answers are held until the test's short READ_MS is set (a 3-minute wait otherwise)
  const appStart = async () => {
    let open; const held = new Promise(r => { open = r; });
    ctl.gate = { ping: held, dayRows: held };
    await t.page.reload({ waitUntil: 'load' });
    await t.page.waitForFunction(() => typeof window.__ev === 'function');
    await t.ev('READ_MS = 1500, 1');
    ctl.gate = null; open();
    await L.waitFor(t, 'S.ready && S.boxes.has("s1")', 15000);
    await t.page.waitForTimeout(800); await settle();
  };
  const checks = async n => { for (let i = 0; i < n; i++) { await t.ev('syncDay().then(() => 1)'); await settle(); } };   // the 30-second sheet check
  const err = id => t.ev(`S.boxes.get(${JSON.stringify(id)}).readError || ''`);
  const tapReread = async id => { await G2.expand(t, id); await t.page.click(`[data-id="${id}"] [data-act="reread"]`); await settle(); };
  try {
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const old = { at: Date.now() - 3600e3, effort: 'medium', note: '', verify: { match: true, by: 'barcode' } };
    const s1 = G2.sentBox({ id: 's1', seq: 1, sheetRow: 107, photosLinked: true, linkedBv: 10, proof: [], read: old,
      row: { customer: 'JOHN SMITH', tracking: 'TBA111111111111', weight: '4', contents: 'ALPHA SHOE (1 TOTAL)' } });
    ctl.sheet.set(107, G.sheetRow(G.today(), s1.sentCells.slice(0, 7), []));
    const u1 = G.readyBox({ id: 'u1', seq: 2, status: 'error', ok: false, read: null, readError: 'The backend took too long to answer. Try again.',
      row: { customer: '', tracking: '', weight: '', contents: '' }, proof: [] });
    const photos = [];
    for (const [b, shapes] of [[s1, ['L1', 'A']], [u1, ['L3', 'C']]]) {
      b.photos = shapes.map((s, i) => { const id = `${b.id}p${i}`; photos.push({ id, shape: s, kind: /^L/.test(s) ? 'label' : 'item', box: b.id, t: Date.now() - 55000 }); return id; });
    }
    await G.setLs(t, { nextRowSeen: '108', autoSend: '0' });
    await G2.inject(t, photos, [s1, u1]);
    // (B) the app starts with u1 stored in Error after a read that took too long: tried again once
    await appStart();
    await checks(3);
    if (mains('L3') !== 1) fail(`(B) the unsent box's slow read was tried ${mains('L3')} times at start-up and sheet checks (expected 1)`);
    if (!/Read again/.test(await err('u1'))) fail('(B) the card does not leave it to the operator: ' + JSON.stringify(await err('u1')));
    // (A) Read again on the sent card: the read never answers
    await tapReread('s1');
    if (mains('L1') !== 1) fail(`(A) setup: the tap sent ${mains('L1')} reads`);
    if (!/took too long/.test(await err('s1'))) fail('(A) setup: the read did not time out: ' + JSON.stringify(await err('s1')));
    await checks(5);
    if (mains('L1') !== 2) fail(`(A) after the tap and 5 sheet checks: ${mains('L1')} paid reads (expected 2: the tap and one retry)`);
    const e1 = await err('s1');
    if (!/Read again/.test(e1)) fail('(A) after its retry took too long too, the card does not leave it to the operator: ' + JSON.stringify(e1));
    if (!(await G2.cardText(t, 's1')).includes(e1)) fail('(A) the card does not show it');
    if (await t.ev(`!S.boxes.get('s1').readPending`)) fail('(A) the read is no longer marked as owed');
    // an app start (twice), a return to the screen, 'online': nothing is read again by itself
    await appStart(); await checks(2);
    await appStart(); await checks(2);
    await t.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')); });
    await settle();
    if (mains('L1') !== 2) fail(`(A) after app starts: ${mains('L1')} paid reads of the sent card (expected still 2)`);
    if (mains('L3') !== 1) fail(`(B) after app starts: ${mains('L3')} paid reads of the unsent box (expected still 1)`);
    // the operator taps Read again and the backend answers: read, nothing owed any more
    hang = false;
    await tapReread('s1');
    const s = await t.ev(`JSON.stringify((b => ({ e: b.readError, at: (b.read || {}).at || 0, owed: !!b.readPending }))(S.boxes.get('s1')))`).then(JSON.parse);
    if (s.e || s.at <= old.at || s.owed) fail('(A) Read again after the cap did not read the card: ' + JSON.stringify(s));
    // a read that ended well gives the next slow one its single retry back (a stall on weak signal is still retried)
    hang = true;
    const n0 = mains('L1');
    await tapReread('s1');
    await checks(4);
    if (mains('L1') - n0 !== 2) fail(`(A) a slow read after a good one: ${mains('L1') - n0} paid reads (expected 2: the tap and one retry)`);
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
