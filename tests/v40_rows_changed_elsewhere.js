// ROWS (recheck 4, item 24): a card of yesterday in the sheet was changed (weight typed over) but not updated before
// the day moved on (midnight, or the next start). The bar must point to it — "1 changed row of <day> not updated — tap
// to open that day" — and a tap opens that day, where Update writes it (v40 before: "Nothing ready to send" / "✓ All
// sent", and nothing pointed to the change; the sheet kept the old weight).
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_changed_elsewhere';
(async () => {
  const ctl = { start: 101 };
  const t = await G.begin(ctl);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const y = G.daysAgo(1), day = G.today();
    const old = G.G2.sentBox({ id: 'old', seq: 41, day: y, sheetRow: 100, photosLinked: true, linkedBv: 10, row: { customer: 'PETER PAN', tracking: 'TBA414141414141', weight: '4' } });
    const sent = G.G2.sentBox({ id: 'sent', seq: 1, day, sheetRow: 101, photosLinked: true, linkedBv: 10, row: { customer: 'KAY MOSS', tracking: 'TBA111222333444', weight: '2' } });
    ctl.sheet.set(100, G.sheetRow(y, old.sentCells.slice(0, 7), []));
    ctl.sheet.set(101, G.sheetRow(day, sent.sentCells.slice(0, 7), []));
    await G.setLs(t, { autoSend: '0', nextRowSeen: '102' });
    await G.seed(t, [Object.assign(old, { photos: [] }), Object.assign(sent, { photos: [] })]);
    await t.ev('patchBox("old", x => { x.row.weight = "77"; x.edited.weight = true; }).then(() => { render(); return 1; })'); await G.idle(t);
    const bar = () => t.ev('JSON.stringify({ text: $("#sendBtn").textContent, mode: $("#sendBtn").dataset.mode, disabled: $("#sendBtn").disabled })').then(JSON.parse);
    let b = await bar();
    if (await t.ev('S.day') !== day) throw new Error('setup: not on today');
    if (b.mode !== 'day' || b.disabled || !/1 changed row of .* not updated/.test(b.text)) fail('bar on today: ' + JSON.stringify(b));
    await t.page.click('#sendBtn'); await G.idle(t);
    if (await t.ev('S.day') !== y) fail('the tap didn\'t open yesterday: ' + await t.ev('S.day'));
    b = await bar();
    if (b.mode !== 'update' || !/Update 1 changed row/.test(b.text)) fail('bar on yesterday: ' + JSON.stringify(b));
    else { await t.page.click('#sendBtn'); await G.idle(t); }
    if (ctl.sheet.get(100).cells[3] !== '77') fail('row 100 weight ' + ctl.sheet.get(100).cells[3]);
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
