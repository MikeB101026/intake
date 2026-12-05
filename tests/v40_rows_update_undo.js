const G = require('../review/v40/testkit/lib_g4.js');
const NAME = 'v40_rows_update_undo';
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
(async () => {
  let t;
  try {
    const ctl = { start: 100 }, day = G.today();
    t = await G.begin(ctl);
    const a = G.G2.sentBox({ id: 'a', seq: 1, sheetRow: 101, photos: [], photosLinked: true, row: { tracking: 'TBA111111111111', weight: '5', contents: 'SHOES (1 TOTAL)' } });
    const b = G.G2.sentBox({ id: 'b', seq: 2, sheetRow: 102, photos: [], photosLinked: true, row: { tracking: 'TBA222222222222', weight: '6', contents: 'HATS (1 TOTAL)' } });
    ctl.sheet.set(101, G.sheetRow(day, a.sentCells.slice(0, 7), []));
    ctl.sheet.set(102, G.sheetRow(day, b.sentCells.slice(0, 7), []));
    await G.G2.inject(t, [], [a, b]); await G.reload(t); await G.idle(t);
    ctl.sheet.get(101).cells[3] = '31';             // an office edit since this box was sent
    await t.ev(`Promise.all([
      patchBox('a', x => { x.row.contents = 'SHOES (2 TOTAL)'; x.edited.contents = true; }),
      patchBox('b', x => { x.row.contents = 'HATS (2 TOTAL)'; x.edited.contents = true; })
    ])`);
    await G.G2.expand(t, 'a');
    await t.page.click('[data-id="a"] [data-act="upd"]'); await G.idle(t);
    if (ctl.sheet.get(101).cells[3] !== '31' || ctl.sheet.get(101).cells[6] !== 'SHOES (2 TOTAL)') fail('update did not preserve a hand edit: ' + JSON.stringify(ctl.sheet.get(101)));
    if (ctl.sheet.get(102).cells[6] !== 'HATS (1 TOTAL)' || ctl.writes.filter(w => w.op === 'update').some(w => w.row === 102)) fail('one card updated another box');
    if (!await t.page.locator('[data-id="a"] [data-act="upd-undo"]').count()) fail('Undo update was not offered');
    await t.page.click('[data-id="a"] [data-act="upd-undo"]'); await G.idle(t);
    if (ctl.sheet.get(101).cells[3] !== '31' || ctl.sheet.get(101).cells[6] !== 'SHOES (1 TOTAL)') fail('Undo did not restore the previous row while keeping the hand edit: ' + JSON.stringify(ctl.sheet.get(101)));
    if (await t.page.locator('[data-id="a"] [data-act="upd-undo"]').count()) fail('Undo update reappeared after it was used');
    if (ctl.sheet.get(102).cells[6] !== 'HATS (1 TOTAL)') fail('Undo changed the other box');
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n')[0]); }
  finally { if (t) await t.close(); }
  G.L.report(NAME, ok, why);
})();
