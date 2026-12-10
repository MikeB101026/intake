// recheck-4 #16: the watch list can't load (no signal) and a clean box waits for it. The red "Watch list not loaded"
// notice is still given while the notice line is free, but it never covers a more important one: phone storage full and
// a QUICK CAM photo NOT saved stays on screen when the camera closes (auto-send runs right after it) and when the list's
// next try fails. Before, every auto-send call and every failed try posted the watch notice over it.
const { G, L, begin5 } = require('./lib_g5.js');
const NAME = 'v40_ui_watch_notice';
(async () => {
  const ctl = { watchDown: true };
  const t = await begin5(ctl);
  let ok = true, why = '';
  const fail = s => { ok = false; why += ' ' + s; };
  const notice = () => G.noticeText(t);
  try {
    await G.seed(t, [G.readyBox({ id: 'w', seq: 1 })]);                    // clean: it would go by itself
    await L.waitFor(t, 'S.watchFailed', 10000);
    await t.page.waitForTimeout(300);
    if (!/Watch list not loaded/.test(await notice())) fail('(a) a box waits for the watch list and nothing says so: ' + JSON.stringify(await notice()) + ';');
    if (await t.ev(`!!S.boxes.get('w').sheetRow`)) fail('(a) sent without the watch list;');
    // QUICK CAM, with the phone's storage full: the shot is NOT saved
    await t.page.click('#camBtn');
    await L.waitFor(t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 10000);
    await t.page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (v, ...a) { if (v && v.blob) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return put.call(this, v, ...a); };
    });
    await t.page.click('#shutter');
    await L.waitFor(t, '/NOT saved/.test(document.querySelector("#camMsg").textContent)', 10000);
    await t.page.click('#camClose');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 10000);
    const seen = new Set();
    for (let i = 0; i < 8; i++) { seen.add(await notice()); await t.page.waitForTimeout(150); }
    const last = await notice();
    if (!/storage is full/i.test(last) || !/NOT saved/.test(last)) fail('(b) after the camera closed the notice says ' + JSON.stringify(last) + ' (seen: ' + JSON.stringify([...seen]) + ');');
    // the list's next try fails too: the storage notice stays
    await t.ev('loadWatch(), 1');
    await L.waitFor(t, '!watchP', 10000).catch(() => {});
    await t.page.waitForTimeout(300);
    if (!/NOT saved/.test(await notice())) fail('(c) the watch list\'s retry covered the lost-photo notice: ' + JSON.stringify(await notice()) + ';');
    // dismissed: the next try says the watch list again (a box still waits for it)
    await t.page.click('#notice button');
    await t.ev('loadWatch(), 1');
    await L.waitFor(t, '!watchP', 10000).catch(() => {});
    await t.page.waitForTimeout(300);
    if (!/Watch list not loaded/.test(await notice())) fail('(d) with the line free, the watch list is not mentioned: ' + JSON.stringify(await notice()) + ';');
    const errs = G.pageErrors(t).filter(e => !/QuotaExceeded|quota/i.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail(e.message); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
