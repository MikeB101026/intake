// Android app bridge, NEXT BOX / DONE (recheck-3 CAMERA lows): (1) with the native camera over the app (the page has
// no focus) a focus left in the note box no longer holds NEXT BOX for 60 s; (2) DONE arriving while the app is still
// loading after a reload waits for it, so the box in progress is finished AND read (it was dropped unread).
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_camera_native_finish';
(async () => {
  const ctl = {};
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.page.evaluate(() => localStorage.setItem('autoSend', '0'));
    await t.ev(`S.autoSend = false, 1`);
    // 1) note box focused, the camera covers the app: NEXT BOX goes through at once, with the note.
    await L.phonePhoto(t, 'L1');
    const id1 = await t.ev('S.current');
    await t.page.click('#curNote'); await t.page.keyboard.type('TWO MUGS');
    await t.page.evaluate(() => { document.hasFocus = () => false; });
    await t.page.evaluate(() => window.__nativeNextBox());
    try { await L.waitFor(t, '!S.current', 3000); } catch (e) { fail('NEXT BOX waited for the note box to lose focus behind the camera'); }
    await L.waitIdle(t);
    const b1 = (await L.boxes(t)).find(b => b.id === id1) || {};
    if (b1.note !== 'TWO MUGS') fail('note of box 1: ' + JSON.stringify(b1.note));
    if (!b1.readNote && b1.readNote !== '') fail('box 1 not read');
    // 2) a box in progress, then the app reloads and DONE arrives before it has loaded.
    await t.page.evaluate(() => { delete document.hasFocus; });
    await L.phonePhoto(t, 'L2'); await L.phonePhoto(t, 'A');
    const id2 = await t.ev('S.current');
    await L.waitIdle(t);
    await t.page.context().addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { window.__early = !(window.__ev && window.__ev('S.ready')); window.__nativeDone(); }); });
    await G.reload(t);
    await L.waitFor(t, 'S.ready', 15000);
    if (!(await t.page.evaluate(() => window.__early))) console.log('note: DONE arrived after the app had loaded (timing)');
    try { await L.waitFor(t, `S.boxes.get(${JSON.stringify(id2)}).read`, 15000); } catch (e) { fail('box in progress at the reload was not read after DONE: ' + await t.ev(`S.boxes.get(${JSON.stringify(id2)}).status`)); }
    if (await t.ev('S.current')) fail('the box is still in progress after DONE');
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
