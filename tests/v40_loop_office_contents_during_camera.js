// A shot already on the card when the office corrects Contents has yet to be read. Keep the office's correction
// and still flag the newly captured item when the camera closes.
const R = require('./lib_loop_reads.js');
const { G2, I } = R;
const NAME = 'v40_loop_office_contents_during_camera';
(async () => {
  const { T, t } = await R.open({});
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const asked = [];
  try {
    await R.autoSendOn(t);
    const id = await R.shootBox(t, ['L1', 'A']);
    await R.settle(t);
    let b = await R.box(t, id);
    const row = b.sheetRow;
    if (!row || T.sh.row(row)[6] !== 'ALPHA SHOE (1 TOTAL)') throw new Error('setup: the box is not in the sheet: ' + JSON.stringify(R.sheetRows(T)));
    await G2.camOnCard(t, id, 1);
    T.sh.set(row, 7, 'ALPHA SHOE (3 TOTAL)');           // the office fixes the count in column G
    await I.sync(T);
    b = await R.box(t, id);
    if (b.contents !== 'ALPHA SHOE (3 TOTAL)' || b.view !== 'sent') throw new Error('setup: the card did not take the office’s fix: ' + JSON.stringify({ c: b.contents, v: b.view }));
    // the operator adds a forgotten item: + Camera on the card, one shot, DONE
    await t.page.click('#camDone');
    await R.settle(t);
    // whatever the card now offers to write, the operator taps it; a question is answered Cancel (keep the sheet)
    t.page.on('dialog', d => { asked.push(d.message().split('\n')[0]); d.dismiss().catch(() => {}); });
    for (let i = 0; i < 2; i++) {
      await t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), 1)`);
      if (!(await t.ev(`!!document.querySelector('[data-id="${id}"] [data-act="upd"]')`))) break;
      await t.page.click(`[data-id="${id}"] [data-act="upd"]`);
      await R.settle(t, 600);
    }
    const g = T.sh.row(row)[6], card = await R.cardText(t, id);
    if (!/ALPHA SHOE \(3 TOTAL\)/.test(g)) fail(`the office’s "ALPHA SHOE (3 TOTAL)" was overwritten in the sheet by ${JSON.stringify(g)} (questions asked: ${asked.length})`);
    if (!/CAMERA ITEM/.test(card)) fail('the item the new photo shows is nowhere on the card');
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
