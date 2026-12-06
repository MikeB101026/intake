// recheck-4 #30: a read asked for a box already in the sheet — its card note changed, or + Camera shots then DONE — is
// read after the app was closed (killed, reloaded) before that read ended. Its status stays 'sent', so before this fix
// nothing stored said a read was owed: the card stayed "✓ Row" and the row never got the note's or the shots' items.
// Box 1: the note's read was running (Claude held) when the page reloaded. Box 2: + Camera shot, DONE, its read waiting
// behind box 1's. After the reload both are read once (the note's line / the shot's item join the contents, "Changed"),
// and nothing stays marked as owed.
const { G, G2, L, makeBackend5, typeField, view } = require('./lib_g5.js');
const NAME = 'v40_reads_sent_resume';
(async () => {
  const ctl = {};
  const t = await G.start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: makeBackend5(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const old = { at: Date.now() - 3600e3, effort: 'medium', note: '', verify: { match: true, by: 'barcode' } };
    const mk = (id, seq, sheetRow, r, shapes) => G2.sentBox({ id, seq, sheetRow, photosLinked: true, linkedBv: 10, row: r, _shapes: shapes, proof: [], read: old });
    const boxes = [
      mk('s1', 1, 107, { customer: 'JOHN SMITH', tracking: 'TBA111111111111', weight: '4', contents: 'ALPHA SHOE (1 TOTAL)' }, ['L1', 'A']),
      mk('s2', 2, 108, { customer: 'MARY JONES', tracking: 'TBA222222222222', weight: '7', contents: 'BRAVO SOCK (1 TOTAL)' }, ['L2', 'B']),
    ];
    for (const x of boxes) ctl.sheet.set(x.sheetRow, G.sheetRow(G.today(), x.sentCells.slice(0, 7), []));
    await G.setLs(t, { nextRowSeen: '109', autoSend: '0' });
    await G.seed(t, boxes);
    ctl.gate = { claude: new Promise(() => {}) };     // Claude never answers before the reload
    await typeField(t, 's1', 'note', 'ALSO 2 PHONE CASE');
    await L.waitFor(t, `S.active.has('s1')`, 10000);
    await G2.camOnCard(t, 's2', 1);
    await t.page.click('#camDone');
    await L.waitFor(t, `document.querySelector('#cam').hidden && S.readQ.some(j => j.id === 's2')`, 15000);
    await t.page.waitForTimeout(600);                 // its photo and box records are written
    ctl.gate = null;
    await t.page.reload({ waitUntil: 'load' });
    await t.page.waitForFunction(() => typeof window.__ev === 'function');
    await L.waitFor(t, 'S.ready && S.boxes.has("s1")', 15000);
    try { await L.waitFor(t, `(S.boxes.get('s1').read || {}).note === 'ALSO 2 PHONE CASE' && S.boxes.get('s2').row.contents.includes('CAMERA ITEM')`, 20000); } catch (e) {}
    await G.idle(t); await t.page.waitForTimeout(500); await G.idle(t);
    const a = await view(t, 's1'), b = await view(t, 's2');
    if (a.readNote !== 'ALSO 2 PHONE CASE' || !/PHONE CASE/.test(a.contents) || a.view !== 'dirty') fail('box 1: the note’s read cut off by the reload never ran: ' + JSON.stringify(a));
    if (!/CAMERA ITEM/.test(b.contents) || b.view !== 'dirty') fail('box 2: the + Camera shot’s read cut off by the reload never ran: ' + JSON.stringify(b));
    const pend = await t.ev(`JSON.stringify(['s1', 's2'].map(id => S.boxes.get(id).readPending || null))`);
    if (pend !== '[null,null]') fail('still marked as owed a read: ' + pend);
    // nothing reads them again: a return to the screen and the 30-second sheet check
    const n1 = ctl.log.length;
    await t.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await t.ev('syncDay(), 1'); await t.page.waitForTimeout(800); await G.idle(t);
    if (ctl.log.length !== n1) fail('read again afterwards: ' + ctl.log.slice(n1).map(x => x.kind).join(','));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
