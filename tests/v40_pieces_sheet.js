// Owner, Dec 8 2026: the piece count entered as a box starts is the box's Pieces: the sheet's PIECES (column C), on the
// real backend v11 (backend/Code.gs, box codes on) — on Send, and on Update sheet row like any field edited on the card.
//  1) PHONE CAMERA asks; 3 → the box is shot, read, sent: its row's C is 3.
//  2) The card's Pieces: + makes 4 → the card shows "Changed" and Update sheet row writes C = 4; typed 7 → Update = 7;
//     − (6) → the bar's Update writes 6. 3) Read again (a Claude read) never changes a piece count set by the worker.
//  4) The office types 2 into C: the card takes it (the sheet is right, nothing unsent here).
//  5) Another phone's row (C = 2) comes in as a card of 2 pieces; it never asks how many pieces. No page errors.
const R = require('./lib_loop_reads.js');
const { I, G, L } = R;
const NAME = 'v40_pieces_sheet';
(async () => {
  const { T, t } = await R.open({});
  const page = t.page;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const pb = id => t.ev(`JSON.stringify((b => b && { pieces: b.row.pieces, view: viewStatus(b), row: b.sheetRow || 0, edited: !!(b.edited || {}).pieces, imported: !!b.imported })(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
  const colC = row => String(T.sh.get(row, 3) ?? '');
  try {
    await page.route('https://script.google.com/**', r => r.abort());
    await G.setLs(t, { askPieces: '1' }); await t.ev('S.askPieces = true, 1');   // (on for workers: R.open's phone has it off)

    // 1) asked as it starts: 3; shot, read, sent
    await page.click('.start label[for="nativeCam"]');
    await L.waitFor(t, '!document.querySelector("#pcPrompt").hidden', 5000);
    await page.click('#pcPlus'); await page.click('#pcPlus');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click('#pcGo')]);
    await chooser.setFiles({ name: 'L1.jpg', mimeType: 'image/jpeg', buffer: await L.jpeg(page, 'L1') });
    await L.waitFor(t, 'S.photos.size === 1 && !(S.saving > 0) && !S.sortP.size', 15000);
    const id = await R.shootBox(t, ['A']);
    const b0 = await pb(id);
    if (!b0 || b0.pieces !== 3 || b0.view !== 'ready') throw new Error('setup: the box shot after 3 was picked: ' + JSON.stringify(b0));
    await I.tap(T, id, 'send1');
    const b1 = await pb(id);
    if (!b1.row) throw new Error('setup: the box did not go into the sheet: ' + JSON.stringify(b1));
    if (colC(b1.row) !== '3') fail(`sent: column C of row ${b1.row} is "${colC(b1.row)}" (want 3)`);
    if (b1.view !== 'sent') fail('sent box shows ' + b1.view);

    // 2) the card's Pieces: + (4) → Changed → Update sheet row; typed 7 → Update; − (6) → the bar's Update
    await t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), 1)`);
    const card = page.locator(`[data-id="${id}"]`), input = card.locator('[data-field="pieces"]');
    if (await input.inputValue() !== '3') fail('the card\'s Pieces shows ' + await input.inputValue() + ' (want 3)');
    await card.locator('[data-act="pcs"][data-d="1"]').click(); await page.waitForTimeout(300);
    const b2 = await pb(id);
    if (b2.pieces !== 4 || b2.view !== 'dirty' || !b2.edited) fail('+ on the card: ' + JSON.stringify(b2) + ' (want 4, Changed)');
    if (!await card.locator('[data-act="upd"]').count()) fail('no Update sheet row after +');
    else { await I.tap(T, id, 'upd'); if (colC(b1.row) !== '4' || (await pb(id)).view !== 'sent') fail(`Update after +: C = "${colC(b1.row)}", card ${(await pb(id)).view}`); }
    await input.fill('7'); await input.press('Tab'); await page.waitForTimeout(400);
    const b3 = await pb(id);
    if (b3.pieces !== 7 || b3.view !== 'dirty') fail('typed 7: ' + JSON.stringify(b3));
    await I.tap(T, id, 'upd');
    if (colC(b1.row) !== '7') fail(`Update after typing 7: C = "${colC(b1.row)}"`);
    await card.locator('[data-act="pcs"][data-d="-1"]').click(); await page.waitForTimeout(300);
    if (await page.getAttribute('#sendBtn', 'data-mode') !== 'update') fail('the bar does not offer Update after −: ' + await page.getAttribute('#sendBtn', 'data-mode'));
    else { await page.click('#sendBtn'); await page.waitForTimeout(300); await G.idle(t, 60000); }
    if (colC(b1.row) !== '6' || (await pb(id)).pieces !== 6 || (await pb(id)).view !== 'sent') fail(`the bar's Update after −: C = "${colC(b1.row)}", box ${JSON.stringify(await pb(id))}`);

    // 3) Read again: the piece count stays
    await I.tap(T, id, 'reread'); await G.idle(t, 60000);
    const b4 = await pb(id);
    if (b4.pieces !== 6 || colC(b1.row) !== '6') fail('Read again changed the piece count: ' + JSON.stringify(b4) + ' C = ' + colC(b1.row));

    // 4) the office types 2 into C: the card takes it
    T.sh.set(b1.row, 3, 2);
    await I.sync(T);
    const b5 = await pb(id);
    if (b5.pieces !== 2 || b5.view !== 'sent') fail('the office\'s 2 in C: ' + JSON.stringify(b5));

    // 5) another phone's row, 2 pieces: a card of 2 pieces, never asked
    I.other(T, { id: 'pcsother01', cells: ['OTTO OTHER', 'DELIVERED BY OTHERCO', '2', '6', 'UPS', 'NO INVOICE', 'THING (1 TOTAL)'], photo: false });
    await I.sync(T);
    const imp = await t.ev(`JSON.stringify(allBoxes().filter(b => b.row.customer === 'OTTO OTHER').map(b => ({ pieces: b.row.pieces, imported: !!b.imported, cur: b.id === S.current })))`).then(JSON.parse);
    if (imp.length !== 1 || imp[0].pieces !== 2 || !imp[0].imported || imp[0].cur) fail('another phone\'s row: ' + JSON.stringify(imp));
    if (await t.ev('!document.querySelector("#pcPrompt").hidden || PC.open')) fail('an imported row asked how many pieces');
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception: ' + String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
