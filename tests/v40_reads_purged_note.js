// recheck-4 #5: a box in the sheet whose photos were cleared from this phone (Settings purge) but that still holds one
// photo (a + Camera shot after the purge, or a photo Drive never confirmed): a note typed on its card is not read. A read
// of the one photo left would put only its lines over the row's three (v40 before this fix: Contents became that photo's
// line, the card "Changed", and Update wrote it over column G). The notice says to type what the note adds. Control: the
// same box not purged is read with its note.
const { G, G2, L, makeBackend5, typeField, view } = require('./lib_g5.js');
const NAME = 'v40_reads_purged_note';
(async () => {
  const ctl = {};
  const t = await G.start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: makeBackend5(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const lines = 'ALPHA SHOE (1 TOTAL) ///\nBRAVO SOCK (1 TOTAL) ///\nCHARLIE LAMP (1 TOTAL)';
    const old = { at: Date.now() - 9 * 86400e3, effort: 'medium', note: '', verify: { match: true, by: 'barcode' } };
    const mk = (id, seq, sheetRow, trk, purged) => G2.sentBox({ id, seq, sheetRow, photosLinked: true, linkedBv: 10, photosPurged: purged, createdAt: Date.now() - 9 * 86400e3,
      row: { customer: 'JOHN SMITH', tracking: trk, weight: '4', contents: lines }, _shapes: ['D'], read: old });
    const boxes = [mk('pz', 1, 107, 'TBA111111111111', true), mk('ok', 2, 108, 'TBA222222222222', false)];
    for (const x of boxes) ctl.sheet.set(x.sheetRow, G.sheetRow(G.today(), x.sentCells.slice(0, 7), []));
    await G.setLs(t, { nextRowSeen: '109', autoSend: '0' });
    await G.seed(t, boxes);
    const n0 = ctl.log.length;
    await typeField(t, 'pz', 'note', 'ALSO 2 PHONE CASE');
    await t.page.waitForTimeout(600); await G.idle(t);
    const b = await view(t, 'pz');
    if (ctl.log.length !== n0) fail(`a note on a box whose photos were cleared was read: ${ctl.log.slice(n0).map(x => x.kind).join(',')}`);
    if (b.contents !== lines || b.view !== 'sent') fail('its contents changed: ' + JSON.stringify(b));
    if (!/photos were cleared from this phone, so it isn’t read again/.test(await G.noticeText(t))) fail('notice: ' + JSON.stringify(await G.noticeText(t)));
    if (await t.ev(`!!S.boxes.get('pz').readPending`)) fail('a read is marked as owed to it');
    // control: not purged, the same note is read (its line joins the contents, the card is Changed)
    await typeField(t, 'ok', 'note', 'ALSO 2 PHONE CASE');
    await t.page.waitForTimeout(600); await G.idle(t);
    const c = await view(t, 'ok');
    if (c.readNote !== 'ALSO 2 PHONE CASE' || !/PHONE CASE/.test(c.contents) || c.view !== 'dirty') fail('control box not read with its note: ' + JSON.stringify(c));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
