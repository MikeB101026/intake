// RED (ui lens, round 8, low): the "Attach to a row…" list on a 320 px phone.
//   A box whose tracking is a FedEx Ground barcode (34 digits, as the app logs it) lost its row: its cells were cut and
//   pasted lower by hand, and the office typed another FedEx row. The operator opens [Attach to a row…]: each row of the
//   day with no box code is a button "Row N: CUSTOMER / TRACKING / WEIGHT / CONTENTS".
//   Expected (the brief: at 320 px nothing is cut off; SPEC-8 3.8: the list shows the rows "with their cells" — the
//   tracking's last digits are what tells two rows of one customer apart): every button of the list lies inside its
//   card, its whole text readable.
// Today: a 34-digit number cannot wrap, so the button is wider than the card (281–284 px in a 262 px panel) and the
// card clips it: the last digits of the tracking are cut off at the right edge ("…794633447610" shows as "…44761").
// (360 px and wider: it fits.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_attach_list_320';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t, sh = T.sh;
    const r = await I.sendBoxes(T, [{ id: 'gonebox1', row: { customer: 'GONE ONE', tracking: '9622001900004834100400794633447610', weight: '8', contents: 'MUG (1 TOTAL)' } }], { holdPhotos: true });
    await I.hold(T, true);
    sh.cutCells(r.gonebox1, 108, 1, 8);               // A:H cut and pasted lower by hand: the code stays on the emptied row
    I.G6.boxRow(sh, 110, T.day, ['FEDEX GROUND CUSTOMER', '9622001900004834100400794633447999', '1', '15', 'FEDEX', 'NO INVOICE', 'BIG THING (1 TOTAL)']);   // typed by hand
    T.be.props.set('NEXT_ROW', '111');
    await I.sync(T); await I.sync(T);
    if ((await I.st(t, 'gonebox1')).state !== 'gone') throw new Error('setup: the box is ' + (await I.st(t, 'gonebox1')).state);
    await t.page.setViewportSize({ width: 320, height: 760 });
    await t.ev(`(S.expanded.clear(), S.expanded.add('gonebox1'), render(), 1)`);
    await t.page.click('[data-id="gonebox1"] [data-act="attach"]');
    await t.page.waitForSelector('[data-id="gonebox1"] [data-act="attach-row"]', { timeout: 10000 });
    const res = await t.page.evaluate(() => {
      const card = document.querySelector('[data-id="gonebox1"]'), cr = card.getBoundingClientRect();
      return [...card.querySelectorAll('[data-act="attach-row"]')].map(el => { const b = el.getBoundingClientRect(); return { text: el.textContent.trim(), over: Math.round(b.right - cr.right), clip: el.scrollWidth > el.clientWidth + 1 }; });
    });
    if (res.length !== 2) throw new Error('setup: the list has ' + res.length + ' rows');
    const bad = res.filter(x => x.over > 0 || x.clip);
    if (bad.length) fail(`320 px: ${bad.length} of the ${res.length} rows in the Attach list are cut off at the card’s edge (“${bad[0].text.slice(0, 48)}…” runs ${bad[0].over} px past it): the end of the tracking number can’t be read`);
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
