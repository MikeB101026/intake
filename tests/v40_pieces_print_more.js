// Review 3, Dec 8 2026 — piece counts and labels:
//  1) A row with 150 pieces (freight; typed in the sheet): the card shows 150 (not 99); − makes 149 (not 98); typed 1500 on
//     the card is 999 at most. Print label: numbered up to 99, and the pop-up says so ("150 pieces, but labels go up to 99").
//  2) A print where some labels didn't go ("Tap the same Print again"): the 3-piece box printed as 4 (+1), 3 / 4 fails.
//     Print label opens as that print (4, numbered) and sends only 3 / 4 — not 1 / 3 … 3 / 3 again.
//  3) Automatic printing of a box of 12 pieces: no "Sending labels…" line over the box's "✓ … is in the sheet", which stays.
//  4) Settings → "Labels per box when printing automatically" above 5: says up to 5 of each number on boxes of several
//     pieces; 7 set → a 2-piece box prints 1 / 2 ×5, 2 / 2 ×5. "Labels of each number" off: it says 1 of each, and prints so.
//  5) Review 4: automatic printing of a box of 150 pieces prints nothing (1 / 99 … 99 / 99 would all be wrong) and says
//     "Box #N has 150 pieces: print its labels from the card (labels go up to 99)."
//  6) Review 4: a print where 3 / 3 didn't go, then Pieces 4 on the card: Print label is a new print of the new count —
//     "Print 1 / 4 … 4 / 4", all 4 sent — not the old 3 / 3; the old "Only some labels" message goes.
//  7) Review 5: Error flag off (only the newest message shows): automatic printing of a box of 150 pieces — its "print its
//     labels from the card" message is the one left after the send's ✓ (before: the ✓ took its place at once, then went).
// At 360 px. No page errors.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_pieces_print_more';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ctl = { bodies: [], fail: new Set() };
  const backend = async (op, body) => {
    if (op !== 'printAdd') return null;
    await sleep(40);
    if (ctl.fail.has(body.name + '|' + body.piece)) { ctl.fail.delete(body.name + '|' + body.piece); return { error: 'The backend is busy. Try again in a moment.' }; }
    ctl.bodies.push({ name: body.name, piece: body.piece, copies: body.copies });
    return { ok: true, id: 'j' + ctl.bodies.length, waiting: 1, max: 200, printerOnline: true };
  };
  const t = await start({ backend });
  const page = t.page;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const text = sel => page.locator(sel).textContent().then(s => (s || '').trim());
  const jobs = js => js.map(j => `${j.name} ${j.piece} x${j.copies}`).sort().join(', ');
  const pop = async () => ({ numbered: await page.locator('#ppNumber').isChecked(), n: await page.locator('#ppN').inputValue(), go: await text('#ppGo'), name: await text('#ppName') });
  const pcs = id => t.ev(`S.boxes.get(${JSON.stringify(id)}).row.pieces`);
  const card = id => `[data-id="${id}"]`;
  try {
    await page.route('https://script.google.com/**', r => r.abort());
    await page.setViewportSize({ width: 360, height: 780 });
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev(`(() => {
      S.boxes.clear(); S.photos.clear(); S.readQ = []; S.current = null; S.watch = [];
      S.active.clear(); S.sending.clear(); S.autoSend = false; S.autoPrint = false; S.busy = false;
      window.__mk = (id, seq, name, trk, pieces) => ({ id, seq, day: TODAY(), createdAt: Date.now(), status: 'read', ok: true, imported: false, noTotals: false,
        row: { customer: name, tracking: trk, pieces, weight: '1', shipper: 'UPS', invoice: false, contents: 'WIDGET (1 TOTAL)' }, note: '', photos: [],
        proof: [{ line: 'WIDGET (1 TOTAL)', photos: [] }], flags: [], badges: [], edited: {}, sheetRow: null, sentCells: null, trk4s: [] });
      for (const b of [__mk('big', 1, 'FREIGHT CO', 'DELIVERED BY RLCO', 150), __mk('part', 2, 'ACME PART', 'DELIVERED BY ACMECO', 3)]) S.boxes.set(b.id, b);
      S.expanded = new Set(['big', 'part']); render(); return 1;
    })()`);

    // 1) 150 pieces: shown, stepped and printed as the sheet has it
    const shown = await page.locator(`${card('big')} [data-field="pieces"]`).inputValue();
    if (shown !== '150') fail('a box of 150 pieces shows ' + shown + ' on its card');
    await page.locator(`${card('big')} [data-act="pcs"][data-d="-1"]`).click(); await page.waitForTimeout(300);
    if (await pcs('big') !== 149) fail('− on a box of 150 pieces made ' + await pcs('big') + ' (want 149)');
    await page.locator(`${card('big')} [data-field="pieces"]`).fill('1500'); await page.locator(`${card('big')} [data-field="pieces"]`).blur(); await page.waitForTimeout(400);
    if (await pcs('big') !== 999) fail('1500 typed on the card made ' + await pcs('big') + ' (want 999 at most)');
    await t.ev(`(S.boxes.get('big').row.pieces = 150, render(), 1)`);
    await page.locator(`${card('big')} [data-act="print"]`).click();
    const pb = await pop();
    if (!pb.numbered || pb.n !== '99' || pb.go !== 'Print 1 / 99 … 99 / 99' || !/150 pieces, but labels go up to 99/.test(pb.name)) fail('Print label on 150 pieces: ' + JSON.stringify(pb));
    await page.locator('#ppCancel').click();

    // 2) 3 pieces printed as 4, 3 / 4 didn't go: Print label opens as that print and sends only 3 / 4
    ctl.fail.add('ACME PART|3 / 4');
    await page.locator(`${card('part')} [data-act="print"]`).click();
    await page.locator('#ppPlus').click();
    await page.locator('#ppGo').click();
    await L.waitFor(t, `!S.printing.size && FLAG.errs.some(e => /^Only some labels for ACME PART/.test(e.msg))`, 15000);
    const from = ctl.bodies.length;
    await page.locator(`${card('part')} [data-act="print"]`).click();
    const pr = await pop();
    if (!pr.numbered || pr.n !== '4' || !/didn’t go/.test(pr.go) || !/3 of 4/.test(pr.name)) fail('Print label after "only some labels went": ' + JSON.stringify(pr));
    await page.locator('#ppGo').click();
    await L.waitFor(t, '!S.printing.size', 15000); await page.waitForTimeout(200);
    const jr = jobs(ctl.bodies.slice(from));
    if (jr !== 'ACME PART 3 / 4 x1') fail('the same print again sent ' + (jr || 'nothing') + ' (want only ACME PART 3 / 4)');
    if (await t.ev('FLAG.errs.some(e => /Only some labels for ACME PART/.test(e.msg))')) fail('the set went and "Only some labels" stayed');

    // 3) automatic printing of 12 pieces: its "✓ … in the sheet" stays, no progress line
    await t.ev(`(() => { S.autoPrint = true; S.autoPrintN = 1; S.boxes.set('twelve', __mk('twelve', 3, 'TWELVE CO', 'DELIVERED BY TWCO', 12)); render(); return 1; })()`);
    const seen = t.ev(`new Promise(res => { const seen = new Set(), n = document.querySelector('#notice'), o = new MutationObserver(() => { if (!n.hidden) seen.add(n.textContent); });
      o.observe(n, { childList: true, characterData: true, subtree: true, attributes: true }); window.__seenStop = () => { o.disconnect(); res([...seen]); }; })`);
    const f12 = ctl.bodies.length;
    await t.ev(`planSend([S.boxes.get('twelve')]).then(() => 1)`);
    await L.waitFor(t, `S.boxes.get('twelve').sheetRow`, 20000);
    await L.waitFor(t, `!S.printing.size && S.boxes.get('twelve').autoLabel`, 20000); await page.waitForTimeout(400);
    await t.ev('(window.__seenStop(), 1)');
    const during = await seen, after = await t.ev('FLAG.info ? FLAG.info.msg : ""');
    if (ctl.bodies.length - f12 !== 12) fail('setup: the 12-piece box printed ' + (ctl.bodies.length - f12) + ' jobs');
    if (during.some(s => /Sending labels/.test(s))) fail('an automatic print of 12 labels showed its progress: ' + JSON.stringify(during.filter(s => /Sending/.test(s)).slice(0, 2)));
    if (!/^✓ Box #?3 is in the sheet/.test(after)) fail('after the automatic print the box\'s ✓ message is gone: ' + JSON.stringify(after));

    // 4) Settings: above 5 labels per box; 7 → a 2-piece box prints ×5 of each; Labels of each number off → 1 of each
    await page.click('#gearBtn'); await L.waitFor(t, '!document.querySelector("#settings").hidden', 5000);
    for (let i = 0; i < 6; i++) await page.click('#apPlus');
    const n7 = await text('#apN'), note7 = await t.ev('(e => e && !e.hidden ? e.textContent : "")(document.querySelector("#apNote"))');
    if (n7 !== '7' || note7 !== '(up to 5 of each number on boxes of several pieces)') fail('Labels per box at 7: ' + JSON.stringify({ n7, note7 }));
    const fit = await t.ev(`(() => { const e = document.querySelector('#apNote'); if (!e) return false; const r = e.getBoundingClientRect(), w = document.documentElement.clientWidth; return r.width > 0 && r.left >= 0 && r.right <= w && document.querySelector('#settings').scrollWidth <= document.querySelector('#settings').clientWidth; })()`);
    if (!fit) fail('the Labels per box note does not fit at 360 px');
    await page.locator('#setPrintEach').uncheck();
    const noteOff = await t.ev('(e => e && !e.hidden ? e.textContent : "")(document.querySelector("#apNote"))');
    if (!/1 of each number/.test(noteOff)) fail('Labels of each number off: the Labels per box line says ' + JSON.stringify(noteOff));
    await page.locator('#setPrintEach').check();
    await page.click('#setBack'); await L.waitFor(t, 'document.querySelector("#settings").hidden', 5000);
    await t.ev(`(() => { for (const [id, seq, name, trk, p] of [['two7', 4, 'SEVEN CO', 'DELIVERED BY SVCO', 2], ['two1', 5, 'EACHOFF CO', 'DELIVERED BY EOCO', 2]]) S.boxes.set(id, __mk(id, seq, name, trk, p)); render(); return 1; })()`);
    const f7 = ctl.bodies.length;
    await t.ev(`planSend([S.boxes.get('two7')]).then(() => 1)`);
    await L.waitFor(t, `S.boxes.get('two7').sheetRow && !S.printing.size`, 20000); await page.waitForTimeout(400);
    const j7 = jobs(ctl.bodies.slice(f7));
    if (j7 !== 'SEVEN CO 1 / 2 x5, SEVEN CO 2 / 2 x5') fail('automatic print, 7 labels per box, 2 pieces: ' + j7);
    await t.ev('(S.printEach = false, 1)');
    const f1 = ctl.bodies.length;
    await t.ev(`planSend([S.boxes.get('two1')]).then(() => 1)`);
    await L.waitFor(t, `S.boxes.get('two1').sheetRow && !S.printing.size`, 20000); await page.waitForTimeout(400);
    const j1 = jobs(ctl.bodies.slice(f1));
    if (j1 !== 'EACHOFF CO 1 / 2 x1, EACHOFF CO 2 / 2 x1') fail('automatic print, Labels of each number off: ' + j1);

    // 5) automatic printing of 150 pieces: nothing printed, said
    await t.ev(`(() => { S.printEach = true; S.autoPrint = true; S.autoPrintN = 1; S.boxes.set('big2', __mk('big2', 6, 'BIGFREIGHT CO', 'DELIVERED BY BGCO', 150)); render(); return 1; })()`);
    const f150 = ctl.bodies.length;
    await t.ev(`planSend([S.boxes.get('big2')]).then(() => 1)`);
    await L.waitFor(t, `S.boxes.get('big2').sheetRow && S.boxes.get('big2').autoLabel && !S.printing.size`, 20000); await page.waitForTimeout(600);
    const j150 = ctl.bodies.slice(f150).filter(j => j.name === 'BIGFREIGHT CO');
    if (j150.length) fail(`automatic printing of a box of 150 pieces sent ${j150.length} labels (${j150[0].piece} …): want none`);
    const say150 = await t.ev(`FLAG.errs.map(e => e.msg).find(m => /BIGFREIGHT|Box #6 /.test(m)) || ''`);
    if (say150 !== 'Box #6 has 150 pieces: print its labels from the card (labels go up to 99).') fail('automatic printing of 150 pieces says ' + JSON.stringify(say150));
    await t.ev('(S.autoPrint = false, 1)');

    // 6) 3 / 3 didn't go; Pieces 4 on the card; Print label: a new print 1 / 4 … 4 / 4
    await t.ev(`(() => { S.boxes.set('part4', __mk('part4', 7, 'FOURTH CO', 'DELIVERED BY FOCO', 3)); S.expanded.add('part4'); render(); return 1; })()`);
    ctl.fail.add('FOURTH CO|3 / 3');
    await page.locator(`${card('part4')} [data-act="print"]`).click();
    await page.locator('#ppGo').click();
    await L.waitFor(t, `!S.printing.size && FLAG.errs.some(e => /^Only some labels for FOURTH CO/.test(e.msg))`, 15000);
    await page.locator(`${card('part4')} [data-act="pcs"][data-d="1"]`).click(); await page.waitForTimeout(400);
    if (await pcs('part4') !== 4) fail('setup: + on the card made ' + await pcs('part4'));
    await page.locator(`${card('part4')} [data-act="print"]`).click();
    const p4 = await pop();
    if (!p4.numbered || p4.n !== '4' || p4.go !== 'Print 1 / 4 … 4 / 4') fail('Print label after a partial print of 3 and Pieces 4: ' + JSON.stringify(p4) + ' (want Print 1 / 4 … 4 / 4)');
    if (await t.ev('FLAG.errs.some(e => /Only some labels for FOURTH CO/.test(e.msg))')) fail('a new print of the new count: the old "Only some labels" message stayed');
    const f4 = ctl.bodies.length;
    await page.locator('#ppGo').click();
    await L.waitFor(t, '!S.printing.size', 15000); await page.waitForTimeout(200);
    const j4 = jobs(ctl.bodies.slice(f4));
    if (j4 !== 'FOURTH CO 1 / 4 x1, FOURTH CO 2 / 4 x1, FOURTH CO 3 / 4 x1, FOURTH CO 4 / 4 x1') fail('Print label after Pieces 3 → 4 sent ' + (j4 || 'nothing') + ' (want 1 / 4 … 4 / 4)');

    // 7) Error flag off: automatic printing of 150 pieces — the message is the one shown after the send's ✓, and stays
    await t.ev(`(() => { S.errFlag = false; flagFeature(); S.autoPrint = true; S.autoPrintN = 1; S.boxes.set('big3', __mk('big3', 8, 'HUGEFREIGHT CO', 'DELIVERED BY HFCO', 150)); render(); return 1; })()`);
    const f7o = ctl.bodies.length;
    await t.ev(`planSend([S.boxes.get('big3')]).then(() => 1)`);
    await L.waitFor(t, `S.boxes.get('big3').sheetRow && S.boxes.get('big3').autoLabel && !S.printing.size`, 20000); await page.waitForTimeout(600);
    const shownOff = async () => (await page.locator('#notice').isVisible()) ? (await text('#notice')).replace(/Dismiss$/, '') : '';
    const want7 = 'Box #8 has 150 pieces: print its labels from the card (labels go up to 99).';
    const s7a = await shownOff();
    if (s7a !== want7) fail('Error flag off, automatic printing of 150 pieces: the message shown is ' + JSON.stringify(s7a) + ' (want "' + want7 + '")');
    await page.waitForTimeout(6400);
    const s7b = await shownOff();
    if (s7a === want7 && s7b !== want7) fail('Error flag off: the 150 pieces message went after 6 s: ' + JSON.stringify(s7b));
    if (ctl.bodies.length - f7o) fail('Error flag off: automatic printing of 150 pieces sent ' + (ctl.bodies.length - f7o) + ' labels');
    // 7b) …but a send error said right after it (same tick: "not written again", a lost send result) is never covered by it
    const err7 = 'Box #9 was not written again: see its card.';
    await t.ev(`(() => { S.boxes.set('big4', __mk('big4', 10, 'HUGEFREIGHT TWO', 'DELIVERED BY HFC2', 150)); autoLabel(['big4']); notice(${JSON.stringify(err7)}, true); return 1; })()`);
    await page.waitForTimeout(400);
    const s7c = await shownOff();
    if (s7c !== err7) fail('Error flag off: the 150 pieces message covered the send error said after it: ' + JSON.stringify(s7c));
    await t.ev('(S.errFlag = true, flagFeature(), S.autoPrint = false, 1)');
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
