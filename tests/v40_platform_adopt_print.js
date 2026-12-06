// Recheck-4 #32: with "Print the label automatically" on, a box whose send wrote its row but whose answer was lost
// (weak signal) got no label: the app later finds its own row (the sheet check, or the repeat check of a second Send)
// and marks it sent, but only a send's own answer printed labels. Now finding its own row prints the label as a send
// does, and each box prints once: a second find or a later send of the same box prints nothing more.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const G3 = require('./lib_g3.js');
const NAME = 'v40_platform_adopt_print';
(async () => {
  const ctl = { v: 11, prints: [] };   // (backend v11 with box codes: Code.gs itself, see lib_g1)
  const base = G3.makeBackend3(ctl);
  // dayRows/append answer with their tab, as the live v10 backend does (adopting a row needs it)
  const backend = async (op, body, calls) => {
    if (op === 'printAdd') { ctl.prints.push(body.name); return { ok: true, printerOnline: true }; }
    const r = await base(op, body, calls);
    if ((op === 'dayRows' || op === 'append') && r && typeof r === 'object') r.tab = 'T';
    return r;
  };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const box = async trk => (await G3.boxes(t)).find(b => b.tracking === trk);
  try {
    await L.waitFor(t, 'S.ready && (PACE.ready || PACE.off)', 15000);
    await t.ev('S.autoPrint = true; S.autoPrintN = 1; 1');
    // control: a normal automatic send prints one label
    await G3.shot(t, 'L1'); await G3.shot(t, 'A'); await G3.finish(t);
    let b1 = await box('TBA111111111111');
    if (!b1 || !b1.sheetRow || ctl.prints.length !== 1) throw new Error('setup: ' + JSON.stringify({ b1, prints: ctl.prints }));
    // 1) the automatic send writes the row but its answer is lost; the sheet check then finds the box's own row
    ctl.loseReply = 1;
    await G3.shot(t, 'L2'); await G3.shot(t, 'B'); await G3.finish(t);
    let b2 = await box('TBA222222222222');
    if (!b2 || b2.sheetRow || G3.rowsWith(ctl, 'TBA222222222222').length !== 1) throw new Error('setup lost reply: ' + JSON.stringify({ b2, rows: G3.rowsWith(ctl, 'TBA222222222222').length }));
    await t.ev('syncDay().then(() => 1)'); await L.waitIdle(t); await t.page.waitForTimeout(500);
    b2 = await box('TBA222222222222');
    if (!b2 || !b2.sheetRow) fail('lost-reply box was not found in the sheet: ' + JSON.stringify(b2));
    if (ctl.prints.length !== 2) fail(`no label for the box found at its own row (labels printed: ${ctl.prints.length}, expected 2)`);
    // a second sheet check and another send round print nothing more
    await t.ev('syncDay().then(() => { autoSend(); return 1; })'); await L.waitIdle(t); await t.page.waitForTimeout(500);
    if (ctl.prints.length > 2) fail('the same box printed again: ' + ctl.prints.length);
    // 2) a manual Send whose answer is lost, then Send again: the repeat check finds the box's own row
    await t.ev('S.autoSend = false; 1');
    ctl.loseReply = 1;
    await G3.shot(t, 'L3'); await G3.shot(t, 'C'); await G3.finish(t);
    const id3 = (await box('TBA333333333333') || {}).id;
    if (!id3) throw new Error('setup: box 3 missing');
    await t.ev(`planSend([S.boxes.get(${JSON.stringify(id3)})]).then(() => 1)`); await L.waitIdle(t);
    let b3 = await box('TBA333333333333');
    if (!b3 || b3.sheetRow || G3.rowsWith(ctl, 'TBA333333333333').length !== 1) throw new Error('setup manual lost reply: ' + JSON.stringify(b3));
    await t.ev(`planSend([S.boxes.get(${JSON.stringify(id3)})]).then(() => 1)`); await L.waitIdle(t); await t.page.waitForTimeout(500);
    b3 = await box('TBA333333333333');
    if (!b3 || !b3.sheetRow) fail('manual resend did not take over its own row: ' + JSON.stringify(b3));
    if (G3.rowsWith(ctl, 'TBA333333333333').length !== 1) fail('row written twice');
    if (ctl.prints.length !== 3) fail(`no label for the box whose own row the repeat check found (labels: ${ctl.prints.length}, expected 3)`);
    // the print mark is kept with the box: after a restart nothing prints again
    await t.page.reload({ waitUntil: 'load' });
    await t.page.waitForFunction(() => typeof window.__ev === 'function');
    await L.waitFor(t, 'S.ready && (PACE.ready || PACE.off)', 15000);
    const marked = await t.ev('allBoxes().filter(b => b.sheetRow && b.autoLabel).length');
    if (marked !== 3) fail('boxes do not remember their label printed: ' + marked);
    const errs = G3.pageErrors(t);
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + (e && e.stack || e)); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
