// Owner, Dec 8 2026 (the flag keeps red messages): the watch list can't load and a clean box waits for it, so the flag
// says "Watch list not loaded. Auto-send is paused until it loads." Another red message comes after it (newest, on top):
// the watch one is still kept below it. Then the list loads: the watch message leaves the flag although it isn't the
// newest one, and the other red message stays.
// Review, Dec 8 2026: the watch message is said again at each failed try (every 30 s). Folded, the flag stays folded.
// Before: the newer message replaced it, and the watch message's clear only looked at the one message on screen.
const { G, L, begin5 } = require('./lib_g5.js');
const NAME = 'v40_ui_flag_watch';
(async () => {
  const ctl = { watchDown: true };
  let ok = true, why = '', t;
  const fail = s => { ok = false; why += ' ' + s; };
  const OTHER = 'Box #9 may already be in the sheet. It is at row 40 of MAIN LOG (MBS). Then tap Send.';
  const flag = () => t.page.evaluate(() => {
    const n = document.querySelector('#notice');
    return { shown: n.hidden ? '' : n.textContent.replace(/Dismiss$/, ''), rows: [...document.querySelectorAll('#flagOld .flag-row span')].map(s => s.textContent) };
  });
  try {
    t = await begin5(ctl);
    await t.page.route('https://script.google.com/**', r => r.abort());    // never the live backend (the app's default address)
    await G.seed(t, [G.readyBox({ id: 'w', seq: 1 })]);                    // clean: it would go by itself
    await L.waitFor(t, 'S.watchFailed', 10000);
    await t.page.waitForTimeout(300);
    let v = await flag();
    if (!/^Watch list not loaded\./.test(v.shown)) throw new Error('setup: the flag says ' + JSON.stringify(v));
    // (0) folded: the next failed try says it again, and the flag stays folded
    await t.page.click('#flagToggle');
    const calls = ctl.watchCalls;
    await t.ev('loadWatch(), 1');
    await L.waitFor(t, '!watchP', 10000).catch(() => {});
    await t.page.waitForTimeout(300);
    if (ctl.watchCalls <= calls || !(await t.ev('S.watchFailed'))) throw new Error('setup: no second try that failed');
    if (await t.ev(`document.querySelector('#flagToggle').getAttribute('aria-expanded')`) !== 'false') fail('(0) the watch message said again opened the folded flag;');
    if (!/^Watch list not loaded\./.test(await t.ev('FLAG.errs[0] && FLAG.errs[0].msg'))) fail('(0) the watch message is gone;');
    await t.page.click('#flagToggle');                                      // (open again)
    await t.ev(`(notice(${JSON.stringify(OTHER)}, true), 1)`);              // a newer red message, on top
    await t.ev('loadWatch(), 1');                                            // its next try fails too (never over the other one)
    await L.waitFor(t, '!watchP', 10000).catch(() => {});
    await t.page.waitForTimeout(300);
    v = await flag();
    if (v.shown !== OTHER) fail('(1) #notice shows ' + JSON.stringify(v.shown) + ';');
    if (!v.rows.some(r => /^Watch list not loaded\./.test(r))) fail('(1) the watch message is not kept while the list is still not loaded: ' + JSON.stringify(v.rows) + ';');
    // the list loads: the watch message goes, wherever it is in the flag
    ctl.watchDown = false;
    await t.ev('loadWatch(), 1');
    await L.waitFor(t, '!watchP && !S.watchFailed', 10000).catch(() => {});
    await t.page.waitForTimeout(300);
    v = await flag();
    if (/Watch list not loaded/.test(v.shown) || v.rows.some(r => /Watch list not loaded/.test(r))) fail('(2) the watch list loaded and the flag still says it is not loaded: ' + JSON.stringify(v) + ';');
    if (![v.shown, ...v.rows].includes(OTHER)) fail('(2) the other red message is gone: ' + JSON.stringify(v) + ';');   // (under the box's ✓ once it goes in)
    if (await t.ev('S.watchFailed')) fail('(2) the watch list did not load;');
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
