// RED (ui lens, round 8): the bottom button's new mode "1 box needs checking — tap to see them" (SPEC-8 3.9).
//   The operator is at the top of the page, where the camera buttons are (that is where the work is done). The office
//   changed a row of a box whose photos still wait, so the bar says "1 box needs checking — tap to see them". The
//   operator taps it. Expected: the box to check is then on the screen (its card's top line between the header and
//   the bottom bar) — that is what the button says it does.
// Today: the tap only sets the list's filter. The list starts below the camera buttons, under the bottom bar: on a
// 360 × 640 phone (and 320 × 568) no card is on the screen after the tap, and the button keeps the same text — to the
// operator the tap did nothing. (On 390 × 844 the card's top shows only once the 6 s "✓ Box … is in the sheet" notice
// is gone, as it is minutes later when the office edits a row; this test dismisses it first, so that size passes.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_check_tap_shows';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t, specs = [];
    for (let i = 0; i < 4; i++) specs.push({ id: 'okbox' + i + 'aaa', row: { customer: 'OK CUSTOMER ' + i, tracking: 'TBA91919191' + String(1000 + i), weight: '4', contents: 'SHOE (1 TOTAL)' } });
    specs.splice(1, 0, { id: 'chkweak1', row: { customer: 'CHECK ONE', tracking: 'DELIVERED BY ACME FURNITURE', weight: '30', contents: 'SOFA (1 TOTAL)' } });
    const r = await I.sendBoxes(T, specs, { holdPhotos: true });
    await I.hold(T, true);                            // (their photos still wait)
    T.sh.set(r.chkweak1, 4, 32);                      // the office fixes the weight of a vendor delivery: CHECK
    await I.sync(T); await I.sync(T);
    if ((await I.st(t, 'chkweak1')).state !== 'check') throw new Error('setup: the box is ' + (await I.st(t, 'chkweak1')).state);
    // (the send's "✓ Box … is in the sheet" notice hides itself after 6 s — long gone when the office edits a row: Dismiss it)
    if (await t.page.isVisible('#notice')) await t.page.click('#notice button', { timeout: 3000 }).catch(() => {});
    if (await t.page.isVisible('#notice')) throw new Error('setup: a notice stays: ' + (await t.page.textContent('#notice')));
    for (const [w, h] of [[360, 640], [320, 568], [390, 844]]) {
      await t.page.setViewportSize({ width: w, height: h });
      await t.ev(`(statusFilter = '', S.expanded.clear(), render(), 1)`);
      await t.page.evaluate(() => window.scrollTo(0, 0)); await t.page.waitForTimeout(200);
      const text = (await t.page.textContent('#sendBtn')).trim();
      if (text !== '1 box needs checking — tap to see them') throw new Error('setup: the bar says ' + text);
      await t.page.click('#sendBtn'); await t.page.waitForTimeout(300);
      await t.page.waitForFunction(() => {             // (a smooth scroll may take a moment: wait up to 3 s for the card to arrive)
        const c = document.querySelector('[data-id="chkweak1"] .card-top'); if (!c) return false;
        const x = c.getBoundingClientRect(), top = document.querySelector('.top').getBoundingClientRect().bottom, bottom = document.querySelector('.bar').getBoundingClientRect().top;
        return x.top >= top - 0.5 && x.bottom <= bottom + 0.5;
      }, null, { timeout: 3000, polling: 100 }).catch(() => {});
      const v = await t.page.evaluate(() => {
        const top = document.querySelector('.top').getBoundingClientRect().bottom, bottom = document.querySelector('.bar').getBoundingClientRect().top;
        const c = document.querySelector('[data-id="chkweak1"] .card-top'), x = c && c.getBoundingClientRect();
        return { top: Math.round(top), bottom: Math.round(bottom), y: x ? Math.round(x.top) : null, on: !!x && x.top >= top - 0.5 && x.bottom <= bottom + 0.5, cards: [...document.querySelectorAll('#boxes > .card')].map(e => e.dataset.id) };
      });
      if (!v.cards.includes('chkweak1')) fail(`${w}×${h}: the box to check is not in the list after the tap`);
      else if (!v.on) fail(`${w}×${h}: after “tap to see them” the box to check is not on the screen (its card is at y ${v.y}; the screen shows ${v.top}–${v.bottom} between the header and the bar)`);
    }
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
