// Recheck-4 #29: two copies of the app on one phone (two tabs, or the installed app and a browser tab) share its
// storage, but each loaded the boxes once and wrote whole boxes back from its own memory, so the second copy could send
// a box again, read it twice (paid), import the other's rows as duplicate cards or delete photos Drive doesn't have.
// Now the copy opened second waits behind a screen and does nothing (no sheet check, read, send or write) until the
// first is closed or "Use it here" asks the first to stop; the first then saves what is on its way and shows it stopped.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_platform_one_copy';
(async () => {
  const ctl = {};
  const backend = L.makeBackend(ctl);
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const url = t.page.url();
  // another page of the app in the same browser profile (shares localStorage and IndexedDB), on the same fake backend
  const other = async () => {
    const p = await t.ctx.newPage(), calls = [];
    p.on('pageerror', e => t.errs.push('pageerror: ' + e.message));
    await p.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await p.route('https://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
    await p.route('https://backend.test/**', async r => {
      let body = {}; try { body = JSON.parse(r.request().postData() || '{}'); } catch (e) {}
      calls.push(body.op);
      const reply = await backend(body.op, body);
      if (reply === 'ABORT') return r.abort();
      await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) });
    });
    await p.goto(url, { waitUntil: 'load' });
    await p.waitForFunction(() => typeof window.__ev === 'function');
    return { p, calls, ev: s => p.evaluate(s2 => window.__ev(s2), s) };
  };
  const screen = p => p.evaluate(() => { const el = document.querySelector('#oneCopy'); return el && getComputedStyle(el).display !== 'none' ? el.textContent : ''; });
  const ready = async (p, ms = 15000) => { await p.waitForFunction(() => { try { return window.__ev('S.ready'); } catch (e) { return false; } }, null, { timeout: ms, polling: 100 }); };
  try {
    await L.waitFor(t, 'S.ready', 15000);
    await L.phonePhoto(t, 'L1');                                     // copy A: box 1 in progress
    const box1 = await t.ev('S.current');
    // 1) copy B opens: it waits behind a screen and touches nothing
    const B = await other();
    await B.p.waitForTimeout(2500);
    const bReady = await B.ev('S.ready'), bScreen = await screen(B.p);
    if (bReady) fail('the second copy started although the first is open');
    if (!/already open/i.test(bScreen)) fail('the second copy shows no "already open" screen: "' + bScreen + '"');
    await B.ev('syncDay().then(() => 1)');                            // its 30-s sheet check would run too
    const bad = B.calls.filter(op => op === 'dayRows' || op === 'append' || op === 'claude' || op === 'photos' || op === 'update');
    if (bad.length) fail('the waiting copy worked on the sheet: ' + bad.join(','));
    // 2) "Use it here" in B: A saves what is on its way and stops; B starts with the boxes as A left them
    await B.p.click('#oneUseHere');
    await t.page.waitForFunction(() => { const el = document.querySelector('#oneCopy'); return el && /stopped/.test(el.textContent); }, null, { timeout: 20000, polling: 100 });
    await ready(B.p, 20000);
    const bState = await B.ev(`JSON.stringify({ cur: S.current, n: (S.boxes.get(S.current) || { photos: [] }).photos.length })`).then(JSON.parse);
    if (bState.cur !== box1 || bState.n !== 1) fail('the copy that took over does not continue box 1: ' + JSON.stringify(bState));
    if (await t.ev('S.ready')) fail('the copy that stepped aside is still running');
    // B is the app now: a photo goes into box 1
    await B.p.setInputFiles('#nativeCam', { name: 'A.jpg', mimeType: 'image/jpeg', buffer: await L.jpeg(B.p, 'A') });
    await B.p.waitForFunction(id => window.__ev(`(S.boxes.get(${JSON.stringify(id)}) || { photos: [] }).photos.length`) === 2, box1, { timeout: 15000, polling: 100 });
    // 3) a third copy waits too, and starts by itself once the copy in use (B) is closed
    const C = await other();
    await C.p.waitForTimeout(2500);
    if (await C.ev('S.ready')) fail('a third copy started while B was open');
    await B.p.close();
    await ready(C.p, 20000).catch(() => fail('the waiting copy did not start by itself when the other one closed'));
    const cN = await C.ev(`(S.boxes.get(${JSON.stringify(box1)}) || { photos: [] }).photos.length`).catch(() => -1);
    if (cN !== 2) fail('the copy that started has not got the photo B took: ' + cN);
    // the copy that stepped aside (A) stays stopped: it does not grab the app back
    await t.page.waitForTimeout(1500);
    if (await t.ev('S.ready')) fail('the stopped copy started again by itself');
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + (e && e.stack || e)); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
