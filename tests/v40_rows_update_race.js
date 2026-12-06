const G = require('../review/v40/testkit/lib_g4.js');
const path = require('path');
const NAME = 'v40_rows_update_race';
const ROOT = path.resolve(__dirname, '..');
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
(async () => {
  let t;
  try {
    const ctl = { start: 100 }, day = G.today(); let armed = false, raced = false;
    const backend = async (op, body) => {
      if (op === 'ping') return { ok: true, v: 11, nextRow: 102 };   // expectCells is checked by backend v11 (v10 ignores it)
      if (op === 'watch') return { names: [] };
      if (op === 'dayRows') return { rows: armed && ctl.row ? [{ row: 101, cells: [...ctl.row.cells, G.disp(day)], pics: [] }] : [] };
      if (op === 'update') {
        if (!raced) { raced = true; ctl.row.cells[3] = '31'; return { error: 'Sheet row 101 changed while it was being checked. Try again.' }; }
        const live = ctl.row.cells.slice(0, 7).map(String);
        if (JSON.stringify(body.expectCells) !== JSON.stringify(live)) return { error: 'Sheet row 101 changed while it was being checked. Try again.' };
        ctl.row.cells = body.cells.slice(0, 7); return { ok: true };
      }
      return { ok: true };
    };
    t = await G.start({ repo: process.env.REPO || ROOT, backend });
    await G.L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const b = G.G2.sentBox({ id: 'a', seq: 1, sheetRow: 101, photos: [], photosLinked: true, row: { tracking: 'TBA111111111111', weight: '4', contents: 'SHOES (1 TOTAL)' } });
    ctl.row = G.sheetRow(day, b.sentCells.slice(0, 7), []);
    armed = true;
    await G.G2.inject(t, [], [b]); await G.reload(t); await G.idle(t);
    await t.ev(`patchBox('a', x => { x.row.weight = '8'; x.edited.weight = true; })`);
    let dialogText = '';
    t.page.on('dialog', d => { dialogText = d.message(); d.accept(); });
    await t.ev('updateRows("a")'); await G.idle(t);
    if (!/As sent: 4[\s\S]*On card: 8[\s\S]*In sheet now: 31/.test(dialogText)) fail('the raced hand edit was not shown for a choice: ' + dialogText);
    if (ctl.row.cells[3] !== '8') fail('the confirmed update did not write the card value: ' + JSON.stringify(ctl.row));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n')[0]); }
  finally { if (t) await t.close(); }
  G.L.report(NAME, ok, why);
})();
