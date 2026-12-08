// recheck-4 #42: with a status filter ("to check") or a search on, a card being typed on stays on screen with its field
// focused while the pauses in typing save it — even when that save makes it Ready (it no longer matches "to check") or
// takes away what the search matched. Before, the card was removed at the first 0.7-s pause: the phone's keyboard closed,
// the rest of the typing went nowhere and auto-send wrote the half-typed value. It stays in the list after the field is
// left too, until the chip, day or search changes (owner, Dec 8 2026), and the chip that is on stays (at 0 too) so it
// can be turned off.
const { G, G2, L, begin5, rowWith } = require('./lib_g5.js');
const NAME = 'v40_ui_filter_typing';
(async () => {
  const ctl = {};
  const t = await begin5(ctl);
  let ok = true, why = '';
  const fail = s => { ok = false; why += ' ' + s; };
  const state = (id, field) => t.ev(`(() => { const c = document.querySelector('[data-id="${id}"]'), a = document.activeElement;
    return JSON.stringify({ card: !!c, focus: !!(c && c.contains(a) && a.dataset.field === '${field}') }); })()`).then(JSON.parse);
  try {
    const bx1 = G.readyBox({ id: 'bx1', seq: 1, ok: false, row: { weight: '' } });                       // Check: no weight
    const bx2 = G.readyBox({ id: 'bx2', seq: 2, ok: false, row: { customer: 'MARY JONES', tracking: 'TBA222222222222' },   // Check: read two ways
      read: { at: Date.now() - 50000, effort: 'medium', verify: { match: false, by: 'claude', first: 'TBA222222222222', second: 'TBA222222222228' } } });
    await G.seed(t, [bx1, bx2]);
    const v0 = await t.ev(`[viewStatus(S.boxes.get('bx1')), viewStatus(S.boxes.get('bx2'))].join()`);
    if (v0 !== 'check,check') throw new Error('setup: ' + v0);
    await t.page.click('#dayChips [data-status-filter="check"]');            // "2 to check"
    // (a) the filter: a weight typed with a pause after its first digit
    await G2.expand(t, 'bx1');
    await t.page.click('[data-id="bx1"] [data-field="weight"]');
    await t.page.keyboard.type('1');
    await t.page.waitForTimeout(1100);                                       // saved: the box is Ready now
    const a1 = await state('bx1', 'weight');
    if (!a1.card || !a1.focus) fail('(a) the card being typed on left the "to check" list mid-edit: ' + JSON.stringify(a1) + ';');
    await t.page.keyboard.type('7');
    await t.page.waitForTimeout(300);
    await t.page.click('#listTitle');                                        // done: the field is left
    await L.waitFor(t, `!!S.boxes.get('bx1').sheetRow`, 15000).catch(() => {});
    await G.idle(t);
    const r1 = rowWith(ctl, 'TBA111111111111');
    if (r1.length !== 1 || r1[0].cells[3] !== '17') fail('(a) sheet weight: ' + JSON.stringify(r1.map(r => r.cells[3])) + ' (17 typed);');
    if (!(await state('bx1', 'weight')).card) fail('(a) the sent card left "to check" when the field was left (it stays until the chip, day or search changes);');
    // (b) a search: the tracking it matched is retyped
    await t.page.fill('#daySearch', '2222');
    await G2.expand(t, 'bx2');
    const trk = '[data-id="bx2"] [data-field="tracking"]';
    await t.page.click(trk);
    await t.page.keyboard.press('Control+A'); await t.page.keyboard.press('Backspace');
    await t.page.waitForTimeout(1100);                                       // saved blank: the search no longer matches it
    const b1 = await state('bx2', 'tracking');
    if (!b1.card || !b1.focus) fail('(b) the card being typed on left the search mid-edit: ' + JSON.stringify(b1) + ';');
    await t.page.keyboard.type('TBA333333333333');
    await t.page.waitForTimeout(300);
    await t.page.click('#listTitle');
    await L.waitFor(t, `!!S.boxes.get('bx2').sheetRow`, 15000).catch(() => {});
    await G.idle(t);
    if (rowWith(ctl, 'TBA333333333333').length !== 1) fail('(b) not sent with the retyped tracking: ' + JSON.stringify([...ctl.sheet.values()].map(r => r.cells[1])) + ';');
    // (c) nothing left to check: the chip that is on is still there to turn the filter off
    await t.page.fill('#daySearch', '');
    await t.page.waitForTimeout(200);
    const chip = await t.ev(`(c => c ? c.className + '|' + c.textContent : '')(document.querySelector('#dayChips [data-status-filter="check"]'))`);
    if (!/active/.test(chip)) fail('(c) the "to check" filter is on but its chip is gone: ' + JSON.stringify(chip) + ';');
    else {
      await t.page.click('#dayChips [data-status-filter="check"]');
      const n = await t.ev(`document.querySelectorAll('#boxes [data-id]').length`);
      if (n !== 2) fail(`(c) after the chip was turned off ${n} cards show;`);
    }
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
