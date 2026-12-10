const path = require('path');
const { start } = require('./h.js');
const G = require('../review/v40/testkit/lib_g4.js');
const NAME = 'v40_rows_watch_pause';
const ROOT = path.resolve(__dirname, '..');
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
(async () => {
  let t, watchDown = true;
  const rows = [], calls = [];
  const backend = async (op, body) => {
    calls.push(op);
    if (op === 'ping') return { ok: true, v: 10, nextRow: 100 };
    if (op === 'watch') return watchDown ? 'ABORT' : { names: [] };
    if (op === 'dayRows') return { rows: [] };
    if (op === 'append') {
      const row = 100 + rows.length; rows.push({ row, tracking: body.rows[0].cells[1] });
      return { placed: [{ id: body.rows[0].id, row }], nextRow: row + 1 };
    }
    if (op === 'photos') return { links: [] };
    return { ok: true };
  };
  try {
    t = await start({ repo: ROOT, backend });
    await G.L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const box = G.readyBox({ id: 'wait', seq: 1 });
    await G.seed(t, [box]);
    await t.ev('S.autoSend = true; autoSend(); 1');
    if (calls.includes('append') || rows.length) fail('auto-send ran before the watch list loaded');
    if (!/Watch list not loaded/.test(await t.ev('document.querySelector("#notice").textContent'))) fail('the worker was not told why auto-send is paused');
    watchDown = false;
    await t.ev('loadWatch()'); await G.idle(t);
    if (rows.length !== 1 || rows[0].tracking !== box.row.tracking) fail('auto-send did not resume after the watch list loaded: ' + JSON.stringify(rows));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n')[0]); }
  finally { if (t) await t.close(); }
  G.L.report(NAME, ok, why);
})();
