// Review, Dec 8 2026 (the flag makes the sticky header tall): a control the app brings into view (revealControl: the
// Delete confirm, the card a "need checking" tap opens) was centred in the whole screen, so with 3 kept red messages on a
// 360×740 phone it landed half under the header. It is centred in the strip between the header and the bottom bar now,
// fully visible; a target taller than that strip has its top just under the header.
// Before: el.scrollIntoView({ block: 'center' }).
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_ui_flag_reveal';
(async () => {
  let ok = true, why = '', t;
  const fail = s => { ok = false; why += ' ' + s; };
  const E = ['Box #3 may already be in the sheet. It is at row 41 of MAIN LOG (MBS). Then tap Send.',
    'Phone storage is full — a camera photo was NOT saved. Settings → Delete photos of boxes already in the sheet.',
    'Row 41 changed in the sheet since it was shown. Nothing was changed — check the rows again.'];
  const at = sel => t.page.evaluate(sel => {
    const r = document.querySelector(sel).getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), head: Math.round(document.querySelector('.top').getBoundingClientRect().bottom), bar: Math.round(document.querySelector('.bar').getBoundingClientRect().top) };
  }, sel);
  const putAt = (sel, y) => t.page.evaluate(([sel, y]) => window.scrollBy(0, document.querySelector(sel).getBoundingClientRect().top - y), [sel, y]);
  const inStrip = (m, what) => {
    if (m.top < m.head - 1 || m.bottom > m.bar + 1) { fail(`${what} is at y ${m.top}–${m.bottom}, not inside the strip ${m.head}–${m.bar} between the header and the bar;`); return; }
    if (Math.abs((m.top + m.bottom) / 2 - (m.head + m.bar) / 2) > 3) fail(`${what} (y ${m.top}–${m.bottom}) is not centred in the strip ${m.head}–${m.bar};`);
  };
  try {
    t = await G.begin({});
    await t.page.route('https://script.google.com/**', r => r.abort());    // never the live backend (the app's default address)
    await G.setLs(t, { autoSend: '0' });                                     // the cards wait on the list
    await G.seed(t, Array.from({ length: 25 }, (_, i) => G.readyBox({ id: 'flagrv' + String(i).padStart(2, '0'), seq: i + 1, row: { customer: 'CUSTOMER ' + (i + 1), tracking: 'TBA5555555' + String(10000 + i) } })));
    await t.page.setViewportSize({ width: 360, height: 740 });
    await t.ev(`(${JSON.stringify(E)}.forEach(m => notice(m, true)), 1)`);
    await t.page.waitForTimeout(200);
    const m0 = await at('#boxes');
    if (m0.head < 300 || m0.bar - m0.head < 150) throw new Error('setup: the header ends at ' + m0.head + ', the bar starts at ' + m0.bar);
    // (1) Delete card just under the header: its confirm (taller, it starts higher) comes into the strip, fully visible
    const card = '[data-id="flagrv11"]';
    await t.ev(`(S.expanded.add('flagrv11'), render(), 1)`);
    await t.page.waitForTimeout(200);
    await putAt(`${card} [data-act="del"]`, m0.head + 5);
    await t.page.waitForTimeout(150);
    await t.page.locator(`${card} [data-act="del"]`).click();
    await t.page.waitForTimeout(400);
    inStrip(await at(`${card} .confirm`), '(1) the Delete confirm');
    await t.page.locator(`${card} [data-act="del-no"]`).click().catch(() => t.ev('(S.confirmDel = null, render(), 1)'));
    // (2) a card's top half under the header: revealControl brings it into the strip
    await putAt('[data-id="flagrv05"] .card-top', m0.head - 30);
    await t.ev(`(revealControl('[data-id="flagrv05"] .card-top'), 1)`);
    await t.page.waitForTimeout(300);
    inStrip(await at('[data-id="flagrv05"] .card-top'), '(2) the card\'s top');
    // (3) a target taller than the strip (the opened card): its top just under the header
    await putAt(card, m0.head - 100);
    await t.ev(`(revealControl('${card}'), 1)`);
    await t.page.waitForTimeout(300);
    const m3 = await at(card);
    if (m3.h <= m3.bar - m3.head) throw new Error('setup: the opened card is only ' + m3.h + ' px tall');
    if (Math.abs(m3.top - m3.head) > 2) fail(`(3) the tall card's top is at y ${m3.top}, not just under the header (${m3.head});`);
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
