const G = require('../review/v40/testkit/lib_g4.js');
const path = require('path');
const NAME = 'v40_rows_repeat_handling';
const REPEAT = 'TBA111111111111', CLEAN = 'TBA222222222222';
const ROOT = path.resolve(__dirname, '..');
let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
async function start(ctl, boxes) {
  ctl.sheet = new Map(); ctl.writes = []; ctl.ops = []; ctl.next = 100;
  const backend = async (op, body) => {
    ctl.ops.push(op);
    if (op === 'ping') return { ok: true, v: 10, nextRow: ctl.next };
    if (op === 'watch') return { names: [] };
    // the repeat's row 700 (another box's, no photo links) is in the day's rows once the repeat check named it: "mark as
    // sent" reads the row at the tap
    if (op === 'dayRows') return { tab: 'MAIN LOG (MBS)', rows: ctl.r700 && ctl.r700.day === body.day ? [ctl.r700.row] : [] };
    if (op === 'append') {
      const repeats = (body.rows || []).filter(r => r.cells[1] === REPEAT);
      if (repeats.length) { const own = (body.rows || []).some(r => r.id === 'repeat-mark'); if (own) ctl.r700 = { day: repeats[0].day, row: { row: 700, cells: ['OTHER CUSTOMER', REPEAT, '1', '9', 'AMAZON', 'NO INVOICE', 'OTHER THING (1 TOTAL)', ''], pics: [] } }; return { dupes: { [REPEAT]: 700 }, dupeInfo: { [REPEAT]: { tab: own ? 'MAIN LOG (MBS)' : 'MARC', row: 700, day: (body.rows || [])[0]?.day } }, tab: own ? 'MAIN LOG (MBS)' : 'MAIN LOG (MBS)', placed: [] }; }
      const placed = (body.rows || []).map(r => {
        const row = ctl.next++; ctl.sheet.set(row, { day: r.day, cells: r.cells.slice(), pics: [] }); return { id: r.id, row };
      });
      ctl.writes.push(...placed.map(p => ({ op: 'append', row: p.row })));
      return { placed, nextRow: ctl.next, tab: 'MAIN LOG (MBS)' };
    }
    if (op === 'photos') return { links: [] };
    return { ok: true };
  };
  const t = await G.start({ repo: process.env.REPO || ROOT, backend });
  await G.L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
  await t.ev(`S.autoSend = false; ls.set('autoSend', '0'); 1`);
  await G.seed(t, boxes);
  return t;
}
(async () => {
  let t;
  try {
    // Skip holds only the repeat and sends the clean box.
    const ctl = { start: 99, v: 10 };
    t = await start(ctl, [
      G.readyBox({ id: 'repeat', seq: 1, row: { tracking: REPEAT } }),
      G.readyBox({ id: 'clean', seq: 2, row: { tracking: CLEAN } }),
    ]);
    await t.ev('planSend([S.boxes.get("repeat"), S.boxes.get("clean")])');
    const plan = await t.page.locator('#plan').textContent();
    if (!/Skip/.test(plan) || /Send all anyway/.test(plan) || await t.page.locator('#planAll').count()) fail('repeat prompt has the wrong actions: ' + plan);
    await t.page.click('#planSkip'); await G.idle(t);
    if (!(await t.ev('S.held.has("repeat")'))) fail('Skip did not set the repeat aside');
    if (!G.rowsWith(ctl, CLEAN).length || G.rowsWith(ctl, REPEAT).length) fail('Skip did not send only the clean box: ' + JSON.stringify([...ctl.sheet]));
    await t.close(); t = null;

    // Cancel unblocks automatic sending; it holds the repeated box and sends the next clean one.
    const ctl3 = { start: 99, v: 10 };
    t = await start(ctl3, [
      G.readyBox({ id: 'repeat-cancel', seq: 1, row: { tracking: REPEAT } }),
      G.readyBox({ id: 'clean-cancel', seq: 2, row: { tracking: CLEAN } }),
    ]);
    await t.ev(`S.autoSend = true; ls.set('autoSend', '1'); planSend([S.boxes.get('repeat-cancel')])`);
    await t.page.click('#planCancel'); await G.idle(t);
    if (!(await t.ev('S.held.has("repeat-cancel")')) || !G.rowsWith(ctl3, CLEAN).length) fail('Cancel did not restart auto-send past a repeat');
    await t.close(); t = null;

    // Marking the last repeat as sent also unblocks automatic sending.
    const ctl4 = { start: 99, v: 10 };
    t = await start(ctl4, [
      G.readyBox({ id: 'repeat-mark', seq: 1, row: { tracking: REPEAT } }),
      G.readyBox({ id: 'clean-mark', seq: 2, row: { tracking: CLEAN } }),
    ]);
    await t.ev(`S.autoSend = true; ls.set('autoSend', '1'); planSend([S.boxes.get('repeat-mark')])`);
    await t.page.click('[data-adopt="0"]'); await G.idle(t);
    if (await G.box(t, 'repeat-mark').then(b => b.sheetRow) !== 700 || !G.rowsWith(ctl4, CLEAN).length) fail('marking the last repeat did not restart auto-send');
    await t.close(); t = null;

    // Automatic sending sets a repeat aside and moves on to the next clean box.
    const ctl2 = { start: 99, v: 10 };
    t = await start(ctl2, [
      G.readyBox({ id: 'repeat-auto', seq: 1, row: { tracking: REPEAT } }),
      G.readyBox({ id: 'clean-auto', seq: 2, row: { tracking: CLEAN } }),
    ]);
    await t.ev(`S.autoSend = true; ls.set('autoSend', '1'); autoSend(); 1`); await G.idle(t);
    if (!(await t.ev('S.held.has("repeat-auto")'))) fail('automatic sending did not hold the repeat');
    if (!G.rowsWith(ctl2, CLEAN).length || G.rowsWith(ctl2, REPEAT).length) fail('automatic sending did not continue with the clean box: ' + JSON.stringify([...ctl2.sheet]));
    if (await t.ev('!!S.plan')) fail('automatic sending stopped on a repeat prompt');
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n')[0]); }
  finally { if (t) await t.close(); }
  G.L.report(NAME, ok, why);
})();
