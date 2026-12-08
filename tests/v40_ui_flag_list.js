// Owner, Dec 8 2026: "instead of messages in red at the top, make it so it is a flag that follows the user to ensure that
// they are aware of whatever error messages are there. Also make it collapsible." Red messages are KEPT in the flag
// (newest first in #notice, the older ones as rows below it, each with its own ✕; the same words again only move up),
// with a head strip "⚠ 3 ERRORS" · Hide ▲ / Show ▼ · Clear all. Folded: the head strip only (#notice is not set hidden),
// and a new red message opens it again. An info / ✓ message shows in #notice over them and is never kept.
// notice(null) / Dismiss: what #notice shows goes (a red one leaves the list), and the next red one shows.
// Review, Dec 8 2026: only a red message not kept yet (or an answer to a tap) opens a folded flag and scrolls it to its
// top — the same words again (the watch list every 30 s) only move up, folded stays folded and the flag keeps its scroll.
// On a 360 px phone the flag stays small: the newest in full, the older ones one line each (a tap shows all of it).
// Before: one message at a time; a new one replaced the old one (three red messages: only the last was left).
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_ui_flag_list';
(async () => {
  let ok = true, why = '', t;
  const fail = s => { ok = false; why += ' ' + s; };
  const E1 = 'Box #1 may already be in the sheet. Check it, then tap Send.', E2 = 'Phone storage is full — a camera photo was NOT saved.', E3 = 'Label didn’t go to the printer: no signal.';
  const OK = '✓ Box #4 is attached to row 12.';
  const look = () => t.page.evaluate(() => {
    const n = document.querySelector('#notice'), vis = e => !!e && !e.hidden && e.getClientRects().length > 0 && e.offsetHeight > 0;
    const head = document.querySelector('#flagHead'), tog = document.querySelector('#flagToggle'), clr = document.querySelector('#flagClear');
    return { shown: n.hidden ? '' : n.textContent.replace(/Dismiss$/, ''), bad: n.classList.contains('bad'), hiddenAttr: n.hidden, noticeSeen: vis(n),
      rows: [...document.querySelectorAll('#flagOld .flag-row')].filter(vis).map(r => ({ text: r.querySelector('span').textContent, x: !!r.querySelector('button') && r.querySelector('button').textContent.trim() })),
      head: vis(head) ? tog.textContent : '', expanded: tog && tog.getAttribute('aria-expanded'), clear: vis(clr), flag: vis(document.querySelector('#flag')) };
  });
  try {
    t = await G.begin({});
    await t.page.route('https://script.google.com/**', r => r.abort());    // never the live backend (the app's default address)
    await t.page.setViewportSize({ width: 360, height: 740 });
    await t.ev(`(notice(null), notice(null), 1)`);
    // (a) three red messages: all kept, the newest in #notice, the others below it with a ✕ each
    await t.ev(`(notice(${JSON.stringify(E1)}, true), notice(${JSON.stringify(E2)}, true), notice(${JSON.stringify(E3)}, true, true), 1)`);
    let v = await look();
    if (v.shown !== E3 || !v.bad) fail('(a) #notice shows ' + JSON.stringify(v.shown) + ' (bad ' + v.bad + '), not the newest red message;');
    if (JSON.stringify(v.rows.map(r => r.text)) !== JSON.stringify([E2, E1])) fail('(a) the older red messages are not kept below it: ' + JSON.stringify(v.rows) + ';');
    if (v.rows.some(r => r.x !== '✕')) fail('(a) a kept message has no ✕: ' + JSON.stringify(v.rows) + ';');
    if (!/⚠ 3 ERRORS/.test(v.head) || !/Hide/.test(v.head) || v.expanded !== 'true' || !v.clear) fail('(a) head strip: ' + JSON.stringify({ head: v.head, expanded: v.expanded, clear: v.clear }) + ';');
    // the same words again: moved to the top, never twice
    await t.ev(`(notice(${JSON.stringify(E1)}, true), 1)`);
    v = await look();
    if (v.shown !== E1 || JSON.stringify(v.rows.map(r => r.text)) !== JSON.stringify([E3, E2]) || !/⚠ 3 ERRORS/.test(v.head)) fail('(a) the same message again: ' + JSON.stringify(v) + ';');
    // (b) ✕ on a row: only that one goes
    await t.page.locator('#flagOld .flag-row', { hasText: E2 }).locator('button').click();
    v = await look();
    if (v.shown !== E1 || JSON.stringify(v.rows.map(r => r.text)) !== JSON.stringify([E3]) || !/⚠ 2 ERRORS/.test(v.head)) fail('(b) after its ✕: ' + JSON.stringify(v) + ';');
    // (c) a ✓ message shows over them and is never kept
    await t.ev(`(notice(${JSON.stringify(OK)}), 1)`);
    v = await look();
    if (v.shown !== OK || v.bad) fail('(c) the ✓ message is not shown in #notice: ' + JSON.stringify(v.shown) + ';');
    if (JSON.stringify(v.rows.map(r => r.text)) !== JSON.stringify([E1, E3]) || !/⚠ 2 ERRORS/.test(v.head)) fail('(c) the red ones under the ✓ message: ' + JSON.stringify(v) + ';');
    await t.page.click('#notice button');                                    // Dismiss: the ✓ goes, the newest red one shows again
    v = await look();
    if (v.shown !== E1 || !v.bad || JSON.stringify(v.rows.map(r => r.text)) !== JSON.stringify([E3]) || !/⚠ 2 ERRORS/.test(v.head)) fail('(c) after Dismiss of the ✓: ' + JSON.stringify(v) + ';');
    if (await t.ev(`FLAG.errs.some(e => e.msg.startsWith('✓'))`)) fail('(c) the ✓ message was kept;');
    // (d) notice(null) and Dismiss: the red one shown leaves the list, the next one shows
    await t.ev(`(notice(null), 1)`);
    v = await look();
    if (v.shown !== E3 || !v.bad || v.rows.length || !/⚠ 1 ERROR(?!S)/.test(v.head)) fail('(d) after notice(null): ' + JSON.stringify(v) + ';');
    await t.page.click('#notice button');
    v = await look();
    if (v.shown || !v.hiddenAttr || v.rows.length || v.head || v.flag) fail('(d) after Dismiss of the last one: ' + JSON.stringify(v) + ';');
    // (e) Hide ▲: only the head strip; #notice is not set hidden; Show ▼ opens it; a new red message opens it too
    await t.ev(`(notice(${JSON.stringify(E1)}, true), notice(${JSON.stringify(E2)}, true), notice(${JSON.stringify(E3)}, true), 1)`);
    await t.page.click('#flagToggle');
    v = await look();
    if (v.expanded !== 'false' || !/⚠ 3 ERRORS — tap to see/i.test(v.head) || !/Show/.test(v.head)) fail('(e) folded head strip: ' + JSON.stringify({ head: v.head, expanded: v.expanded }) + ';');
    if (v.noticeSeen || v.rows.length || v.clear) fail('(e) folded, more than the head strip shows: ' + JSON.stringify(v) + ';');
    if (v.hiddenAttr || v.shown !== E3) fail('(e) folding set #notice hidden: ' + JSON.stringify(v) + ';');
    await t.page.click('#flagToggle');
    v = await look();
    if (v.expanded !== 'true' || !v.noticeSeen || v.rows.length !== 2 || !v.clear) fail('(e) Show ▼ did not open it: ' + JSON.stringify(v) + ';');
    await t.page.click('#flagToggle');
    // (e2) folded, the same words again: it moves up, and the flag stays folded
    await t.ev(`(notice(${JSON.stringify(E1)}, true), 1)`);
    v = await look();
    if (v.expanded !== 'false' || !/⚠ 3 ERRORS — tap to see/i.test(v.head) || v.noticeSeen || v.rows.length) fail('(e2) the same message again opened the folded flag: ' + JSON.stringify(v) + ';');
    if (await t.ev('FLAG.errs.map(e => e.msg).join("|")') !== [E1, E3, E2].join('|')) fail('(e2) the same message again did not move up: ' + await t.ev('FLAG.errs.map(e => e.msg).join("|")') + ';');
    await t.ev(`(notice('Row 41 changed in the sheet since it was shown.', true, true), 1)`);
    v = await look();
    if (v.expanded !== 'true' || !v.noticeSeen || v.shown !== 'Row 41 changed in the sheet since it was shown.' || v.rows.length !== 3 || !/⚠ 4 ERRORS/.test(v.head)) fail('(e) a new red message did not open it: ' + JSON.stringify(v) + ';');
    // (f) Clear all: every red message goes
    await t.page.click('#flagClear');
    v = await look();
    if (v.shown || v.rows.length || v.head || v.flag) fail('(f) after Clear all: ' + JSON.stringify(v) + ';');
    // (g) at most 20 kept
    await t.ev(`(Array.from({ length: 25 }, (_, i) => notice('Red message ' + i, true)), 1)`);
    if (await t.ev('FLAG.errs.length') !== 20 || (await look()).shown !== 'Red message 24') fail('(g) 25 red messages: ' + (await t.ev('FLAG.errs.length')) + ' kept;');
    // (g2) scrolled down the flag, the same words again keep the scroll; a new message scrolls it to its top
    const sc = await t.page.evaluate(() => { const f = document.querySelector('#flag'); f.scrollTop = 60; return f.scrollTop; });
    if (sc < 50) throw new Error('setup: the flag does not scroll (' + sc + ')');
    await t.ev(`(notice('Red message 10', true), 1)`);
    const sc2 = await t.ev(`document.querySelector('#flag').scrollTop`);
    if (sc2 < 50 || (await look()).shown !== 'Red message 10') fail('(g2) the same message again: scrollTop ' + sc2 + ', #notice ' + JSON.stringify((await look()).shown) + ';');
    await t.ev(`(notice('Red message 99', true), 1)`);
    if (await t.ev(`document.querySelector('#flag').scrollTop`) !== 0) fail('(g2) a new message did not scroll the flag to its top;');
    // (h) 360 px: the newest in full, the older ones one line each; a tap on one shows all of it, a second tap one line again
    const LONG = i => `Box #${i}: tracking TBA5555555${i}0000 is already in the sheet at row ${100 + i}. Check it, then tap Send. It goes in when you do.`;
    await t.ev(`(FLAG.errs = [], notice(${JSON.stringify(LONG(1))}, true), notice(${JSON.stringify(LONG(2))}, true), notice(${JSON.stringify(LONG(3))}, true), 1)`);
    const lines = () => t.page.evaluate(() => {
      const n = document.querySelector('#notice'), lh = parseFloat(getComputedStyle(document.querySelector('#flagOld .flag-row span')).lineHeight) || 20;
      return { notice: Math.round(n.getBoundingClientRect().height), noticeCut: n.scrollWidth > n.clientWidth + 1, lh,
        rows: [...document.querySelectorAll('#flagOld .flag-row span')].map(s => ({ h: Math.round(s.getBoundingClientRect().height), cut: s.scrollWidth > s.clientWidth + 1 })) };
    });
    let m = await lines();
    if (m.notice < 50 || m.noticeCut) fail('(h) the newest message is not shown in full: ' + JSON.stringify(m) + ';');
    if (m.rows.length !== 2 || m.rows.some(r => r.h > m.lh * 1.5 || !r.cut)) fail('(h) the older messages are not one line each: ' + JSON.stringify(m) + ';');
    else {
      await t.page.locator('#flagOld .flag-row span', { hasText: 'Box #1:' }).click();
      m = await lines();
      if (!(m.rows[1].h > m.lh * 1.5) || m.rows[1].cut || m.rows[0].h > m.lh * 1.5) fail('(h) a tap on a row did not show all of it (only it): ' + JSON.stringify(m) + ';');
      await t.page.locator('#flagOld .flag-row span', { hasText: 'Box #1:' }).click();
      m = await lines();
      if (m.rows[1].h > m.lh * 1.5 || !m.rows[1].cut) fail('(h) a second tap did not make it one line again: ' + JSON.stringify(m) + ';');
    }
    // (i) an answer to a tap opens a folded flag even when its words are kept already
    await t.page.click('#flagToggle');
    await t.ev(`(notice(${JSON.stringify(LONG(2))}, true, true), 1)`);
    if ((await look()).expanded !== 'true') fail('(i) an answer to a tap did not open the folded flag;');
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
