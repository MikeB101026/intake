const G = require('../review/v40/testkit/lib_g4.js');
const path = require('path');
const NAME = 'v40_rows_cross_tab';
const TRACKING = 'TBA111111111111', ROW = 105;
const ROOT = path.resolve(__dirname, '..');
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
async function attempt(infoTab, includeInfo) {
  const day = G.today(); let armed = false;
  const ctl = { start: 99, v: 10 }, backend = async op => {
    if (op === 'ping') return { ok: true, v: 10, nextRow: 100 };
    if (op === 'watch') return { names: [] };
    if (op === 'dayRows') return { rows: armed ? [{ row: ROW, cells: ['JOHN SMITH', TRACKING, '1', '4', 'AMAZON', 'NO INVOICE', 'ALPHA SHOE (1 TOTAL)', G.disp(day)], pics: [] }] : [] };
    if (op === 'append') return { dupes: { [TRACKING]: ROW }, ...(includeInfo ? { dupeInfo: { [TRACKING]: { tab: infoTab, row: ROW, day } } } : {}), tab: 'MAIN LOG (MBS)', placed: [] };
    if (op === 'photos') return { links: [] };
    return { ok: true };
  };
  const t = await G.start({ repo: process.env.REPO || ROOT, backend });
  try {
    await G.L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    await t.ev(`S.autoSend = false; ls.set('autoSend', '0'); 1`);
    const b = G.readyBox({ id: 'lost', seq: 1, row: { tracking: TRACKING } });
    await G.seed(t, [b]);
    armed = true;
    await t.ev(`(async () => { const b = S.boxes.get('lost'); b.sendTry = { at: Date.now(), from: 100 }; S.nextRowSeen = 100; await putBox(b); await planSend([b]); return 1; })()`);
    await G.idle(t);
    return await G.box(t, 'lost');
  } finally { await t.close(); }
}
(async () => {
  try {
    const other = await attempt('MARC', true);
    if (other.sheetRow || other.view !== 'ready') fail('a match in MARC was claimed as a MAIN LOG row: ' + JSON.stringify(other));
    const unknown = await attempt('MAIN LOG (MBS)', false);
    if (unknown.sheetRow || unknown.view !== 'ready') fail('a row was claimed without tab details: ' + JSON.stringify(unknown));
    const same = await attempt('MAIN LOG (MBS)', true);
    if (same.sheetRow !== ROW || same.view !== 'sent') fail('a backend-confirmed own-tab lost send was not recovered: ' + JSON.stringify(same));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n')[0]); }
  G.L.report(NAME, ok, why);
})();
