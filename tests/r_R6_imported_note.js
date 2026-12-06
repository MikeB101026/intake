// R6: another phone logged this box and corrected its customer in the sheet. A note edit here rereads the box's contents
// but preserves the corrected customer, tracking, and weight before Update sheet row writes the added contents.
const { G, G2, L, makeBackend5, typeField, view } = require('./lib_g5.js');
const NAME = 'r_R6_imported_note';
const PORT = +process.env.PORT || 10620;
(async () => {
  L.LABELS.L1 = { customer: 'JOHN SMTIH', tracking: 'TBA111111111111', weight: '4' };   // what Claude reads off the label
  const ctl = { start: 149, v: 11 };                  // (Update needs backend v11 with box codes: Code.gs itself)
  const t = await G.start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), port: PORT, backend: makeBackend5(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const claudeN = () => ctl.ops.filter(o => o === 'claude').length;
  try {
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const pics = [];
    for (const [i, s] of ['L1', 'A'].entries()) {
      const fid = `R6Tx${i}xxxxxxxxxxxxxxxxxxxxxxx`, lab = /^L/.test(s) ? 'LABEL 1' : `INSIDE ${i}`;
      ctl.drive.set(fid, { b64: (await L.jpeg(t.page, s)).toString('base64'), label: lab }); pics.push({ id: fid, label: lab });
    }
    ctl.sheet.set(150, G.sheetRow(G.today(), ['JOHN SMITH', 'TBA111111111111', '1', '4', 'AMAZON', 'NO INVOICE', 'ALPHA SHOE (1 TOTAL)'], pics, 'phonetwobox1.beef'));   // (another phone's box: its code)
    await t.ev('syncDay()'); await G.idle(t);
    const id = await t.ev(`(allBoxes().find(b => b.imported) || {}).id`);
    if (!id) throw new Error('setup: no imported card');
    await G2.expand(t, id);                                          // its photos load from Drive
    await L.waitFor(t, `S.boxes.get(${JSON.stringify(id)}).photos.length === 2 && !picsLoading.size`, 20000);
    await t.page.waitForTimeout(300);
    const c0 = claudeN();
    await typeField(t, id, 'note', 'ALSO 2 PHONE CASE');
    await t.page.waitForTimeout(1000); await G.idle(t);
    const n = await G.noticeText(t);
    if (claudeN() <= c0) fail('note edit did not start another read');
    let b = await view(t, id);
    if (b.view !== 'dirty' || await t.ev(`S.boxes.get(${JSON.stringify(id)}).row.customer`) !== 'JOHN SMITH' || !/PHONE CASE/.test(b.contents)) fail('note reread changed other fields or missed its item: ' + JSON.stringify(b) + ' ' + n);
    if (await t.ev(`!!document.querySelector('[data-id="${id}"] [data-act="upd"]')`)) { await t.page.click(`[data-id="${id}"] [data-act="upd"]`); await t.page.waitForTimeout(500); await G.idle(t); }
    const row = ctl.sheet.get(150).cells;
    if (row[0] !== 'JOHN SMITH' || row[6] !== 'ALPHA SHOE (1 TOTAL) ///\nPHONE CASE (2 TOTAL)') fail('row 150: ' + JSON.stringify(row));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
