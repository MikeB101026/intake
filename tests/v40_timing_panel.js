// TIMING PANEL (owner, Dec 9 2026: "measure on real phones"): each box keeps when each step started and ended on the phone
// (photos saved, sort, label read, tracking check, inside reads, merge, Finish, Ready, the send and how many boxes it
// carried, the photo save), with each request's round trip and the backend's own time when it says it (backend v11 with
// step times: Code.gs here). Settings → FEATURES "Show step timings" (on in both apps: owner, Dec 9 2026) puts a
// Timings button under MORE on each card; it opens a plain list in seconds, and Copy timings gives a compact text of the
// last 20 boxes. Kept on the phone (a reload keeps it), never sent. Fits 360 px, light and dark.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_timing_panel';
(async () => {
  const ctl = { v: 11 };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    if (await t.ev('!!document.querySelector("#setShowTimes")') !== true) throw new Error('no Settings line “Show step timings”');
    if (await t.ev('S.showTimes') !== true) fail('Show step timings is not on by default in the live app');
    await t.ev('S.autoSend = true, 1');
    for (const s of ['L1', 'A', 'B']) await L.phonePhoto(t, s);
    await L.waitFor(t, '!S.sortP.size', 15000);
    await t.page.click('#curFinish');
    await L.waitFor(t, '!!allBoxes()[0].sheetRow', 30000);
    await L.waitIdle(t, 30000);
    await L.waitFor(t, '!LINK.running && !LINK.q.length', 30000);
    const id = await t.ev('allBoxes()[0].id'), card = `[data-id="${id}"]`;
    await t.page.click(`${card} [data-act="toggle"]`);
    await t.ev('document.querySelector("#setShowTimes").click(), 1');   // off
    if (await t.ev('S.showTimes') !== false || await t.ev('localStorage.getItem("showTimes")') !== '0') fail('the setting did not turn off and stay');
    await t.page.waitForTimeout(300);
    if (await t.page.$(`${card} [data-act="timings"]`)) fail('a Timings button with the setting off');
    await t.ev('document.querySelector("#setShowTimes").click(), 1');   // on again
    if (await t.ev('S.showTimes') !== true || await t.ev('localStorage.getItem("showTimes")') !== '1') fail('the setting did not turn on and stay');
    await t.page.waitForSelector(`${card} [data-act="timings"]`, { timeout: 5000 });
    await t.page.click(`${card} [data-act="timings"]`);
    await t.page.waitForSelector('#tmDlg:not([hidden])', { timeout: 5000 });
    const list = await t.ev('document.querySelector("#tmBody").innerText');
    for (const w of ['Photos saved: 3', 'Sort (', 'Label read (medium, fast', 'Tracking check', 'Inside read (', 'photo 2', 'Merge', 'Finish tapped at', 'Box Ready at Finish +', 'Sent to the sheet (1 box', 'backend ', 'network and Google', 'Photo save (3 photos', 'Reading (start to end)'])
      if (!list.includes(w)) fail(`the list has no “${w}”`);
    if (/NaN|undefined/.test(list)) fail('the list shows NaN/undefined: ' + list.slice(0, 400));
    // Copy timings: the compact text of the last 20 boxes (shown too, for a phone that blocks copying)
    await t.page.click('#tmCopy');
    await L.waitFor(t, '!document.querySelector("#tmText").hidden', 5000);
    const txt = await t.ev('document.querySelector("#tmText").value');
    if (!/^STEP TIMINGS /.test(txt) || !/\n#1 \d{4}-\d\d-\d\d /.test(txt) || !/\n label \d+\.\d\+\d+\.\d medium fast/.test(txt) || !/\n append F\+\d+\.\d\+\d+\.\d n1 rt\d+\.\d be\d+\.\d /.test(txt) || !/\n photos F\+/.test(txt) || !/sheet checks: rt/.test(txt)) fail('copied text: ' + txt.slice(0, 900));
    if (await t.ev('document.querySelector("#tmCopied").hidden')) fail('nothing said after Copy timings');
    // 360 px, light and dark: the list wraps, nothing scrolls sideways
    await t.page.setViewportSize({ width: 360, height: 740 });
    await t.page.waitForTimeout(200);
    const fit = await t.ev('JSON.stringify({ w: document.documentElement.scrollWidth, r: document.querySelector("#tmDlg .pp-in").getBoundingClientRect().right, tw: document.querySelector("#tmText").getBoundingClientRect().right })').then(JSON.parse);
    if (fit.w > 360 || fit.r > 360 || fit.tw > 360) fail('does not fit 360 px: ' + JSON.stringify(fit));
    const colors = async () => t.ev('JSON.stringify([getComputedStyle(document.querySelector("#tmDlg .pp-in")).backgroundColor, getComputedStyle(document.querySelector("#tmBody li")).color])').then(JSON.parse);
    const light = await colors();
    await t.page.emulateMedia({ colorScheme: 'dark' }); await t.page.waitForTimeout(200);
    const dark = await colors();
    const lum = c => { const m = String(c).match(/\d+/g).map(Number); return (m[0] * 3 + m[1] * 6 + m[2]) / 10; };
    if (!(lum(light[0]) > lum(light[1]) && lum(dark[0]) < lum(dark[1]))) fail('colors (light, dark): ' + JSON.stringify([light, dark]));
    await t.page.click('#tmClose');
    if (!(await t.ev('document.querySelector("#tmDlg").hidden'))) fail('Close did not close it');
    // Kept on the phone: a reload keeps them
    await t.page.waitForTimeout(1300);                  // (saved a moment after the last step)
    await t.page.reload({ waitUntil: 'load' }); await t.page.waitForFunction(() => typeof window.__ev === 'function'); await L.waitIdle(t, 30000);
    const kept = await t.ev(`(TM.boxes.get(${JSON.stringify(id)}) || { ev: [] }).ev.filter(x => x.k === 'label').length`);
    if (kept !== 1) fail('timings not kept over a reload: ' + kept);
    if (t.errs.length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
