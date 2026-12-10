// Owner, Dec 8 2026: a box's piece count (asked as it starts, or set on its card) is where its numbered labels start:
//  1) A box of 1 piece: "Print label" is as before (1 label, 1 / 1, not numbered).
//  2) A box of 3 pieces: "Print label" opens numbered with 3 ("Print 1 / 3 … 3 / 3") and prints 1 / 3, 2 / 3, 3 / 3.
//  3) "Print 1/N…" starts from its 3 too (not the 12 printed before). 4) Pieces 5 on the card: Print label opens with 5.
//  5) Automatic printing (2 labels per box): a box of 3 pieces sent prints 1 / 3 … 3 / 3, 2 of each (review 3: "Labels
//     per box" counts for each number — before, one each); a box of 1 piece prints 1 / 1 ×2 as before. At 360 px. No page
//     errors.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_pieces_print';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ctl = { bodies: [] };
  const backend = async (op, body) => {
    if (op !== 'printAdd') return null;
    await sleep(40);
    ctl.bodies.push({ name: body.name, piece: body.piece, copies: body.copies });
    return { ok: true, id: 'j' + ctl.bodies.length, waiting: 1, max: 200, printerOnline: true };
  };
  const t = await start({ backend });
  const page = t.page;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const text = sel => page.locator(sel).textContent().then(s => (s || '').trim());
  const DONE = '!S.printing.size && !S.pp && !document.querySelector("#notice").hidden && /sent to the printer\\./.test(document.querySelector("#notice").textContent)';
  const go = async () => { const from = ctl.bodies.length; await t.ev('notice(null); 1'); await page.locator('#ppGo').click(); await L.waitFor(t, DONE, 15000); return ctl.bodies.slice(from); };
  const jobs = js => js.map(j => `${j.name} ${j.piece} x${j.copies}`).sort().join(', ');
  const pop = async () => ({ numbered: await page.locator('#ppNumber').isChecked(), n: await page.locator('#ppN').inputValue(), go: await text('#ppGo'), name: await text('#ppName') });
  try {
    await page.route('https://script.google.com/**', r => r.abort());
    await page.setViewportSize({ width: 360, height: 780 });
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev(`(() => {
      S.boxes.clear(); S.photos.clear(); S.readQ = []; S.current = null; S.watch = [];
      S.active.clear(); S.sending.clear(); S.autoSend = false; S.autoPrint = false; S.busy = false;
      const mk = (id, seq, name, trk, pieces) => ({ id, seq, day: TODAY(), createdAt: Date.now(), status: 'read', ok: true, imported: false, noTotals: false,
        row: { customer: name, tracking: trk, pieces, weight: '1', shipper: 'UPS', invoice: false, contents: 'WIDGET (1 TOTAL)' }, note: '', photos: [],
        proof: [{ line: 'WIDGET (1 TOTAL)', photos: [] }], flags: [], badges: [], edited: {}, sheetRow: null, sentCells: null, trk4s: [] });
      for (const b of [mk('pc-one', 1, 'BETA ONE', 'DELIVERED BY BETACO', 1), mk('pc-three', 2, 'ACME THREE', 'DELIVERED BY ACMECO', 3)]) S.boxes.set(b.id, b);
      S.boxes.get('pc-three').lastPrintTotal = 12;
      S.expanded = new Set(['pc-one', 'pc-three']); render(); return 1;
    })()`);

    // 1) 1 piece: as before
    await page.locator('[data-id="pc-one"] [data-act="print"]').click();
    const p1 = await pop();
    if (p1.numbered || p1.n !== '1' || p1.go !== 'Print 1 label' || p1.name !== 'BETA ONE · 1 / 1') fail('1 piece: ' + JSON.stringify(p1));
    const j1 = await go();
    if (jobs(j1) !== 'BETA ONE 1 / 1 x1') fail('1 piece printed ' + jobs(j1));

    // 2) 3 pieces: numbered with 3
    await page.locator('[data-id="pc-three"] [data-act="print"]').click();
    const p3 = await pop();
    if (!p3.numbered || p3.n !== '3' || p3.go !== 'Print 1 / 3 … 3 / 3' || !/3 pieces/.test(p3.name)) fail('3 pieces, Print label: ' + JSON.stringify(p3));
    const fit = await t.ev(`(() => { const w = document.documentElement.clientWidth, out = []; if (document.documentElement.scrollWidth > w) out.push('page scrolls sideways');
      for (const id of ['ppMinus', 'ppN', 'ppPlus', 'ppGo', 'ppCancel']) { const r = document.getElementById(id).getBoundingClientRect(); if (r.left < 0 || r.right > w) out.push(id + ' off screen'); } return out.join(', '); })()`);
    if (fit) fail('at 360 px: ' + fit);
    const j3 = await go();
    if (jobs(j3) !== 'ACME THREE 1 / 3 x1, ACME THREE 2 / 3 x1, ACME THREE 3 / 3 x1') fail('3 pieces printed ' + jobs(j3));

    // 3) Print 1/N… starts from its pieces
    await t.ev(`(S.boxes.get('pc-three').lastPrintTotal = 12, 1)`);
    await page.locator('[data-id="pc-three"] [data-act="printn"]').click();
    const pn = await pop();
    if (!pn.numbered || pn.n !== '3') fail('3 pieces, Print 1/N…: ' + JSON.stringify(pn));
    await page.locator('#ppCancel').click();

    // 4) the card's Pieces to 5: Print label opens with 5
    await page.locator('[data-id="pc-three"] [data-act="pcs"][data-d="1"]').click(); await page.waitForTimeout(200);
    await page.locator('[data-id="pc-three"] [data-act="pcs"][data-d="1"]').click(); await page.waitForTimeout(300);
    await page.locator('[data-id="pc-three"] [data-act="print"]').click();
    const p5 = await pop();
    if (!p5.numbered || p5.n !== '5' || p5.go !== 'Print 1 / 5 … 5 / 5') fail('Pieces 5 on the card, Print label: ' + JSON.stringify(p5));
    await page.locator('#ppCancel').click();

    // 5) automatic printing, 2 labels per box: 3 pieces → 1 / 3 … 3 / 3 2 of each; 1 piece → 1 / 1 ×2
    await t.ev(`(() => { S.autoPrint = true; S.autoPrintN = 2;
      for (const [id, seq, name, trk, pieces] of [['au-three', 3, 'CY AUTO', 'DELIVERED BY CYCO', 3], ['au-one', 4, 'DEE AUTO', 'DELIVERED BY DEECO', 1]])
        S.boxes.set(id, Object.assign(JSON.parse(JSON.stringify(S.boxes.get('pc-one'))), { id, seq, row: { customer: name, tracking: trk, pieces, weight: '2', shipper: 'UPS', invoice: false, contents: 'WIDGET (1 TOTAL)' } }));
      render(); return 1; })()`);
    const from = ctl.bodies.length;
    await t.ev(`planSend([S.boxes.get('au-three'), S.boxes.get('au-one')]).then(() => 1)`);
    await L.waitFor(t, `S.boxes.get('au-three').sheetRow && S.boxes.get('au-one').sheetRow && !S.printing.size`, 20000);
    await page.waitForTimeout(500);
    const ja = jobs(ctl.bodies.slice(from));
    if (ja !== 'CY AUTO 1 / 3 x2, CY AUTO 2 / 3 x2, CY AUTO 3 / 3 x2, DEE AUTO 1 / 1 x2') fail('automatic prints: ' + ja);
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
