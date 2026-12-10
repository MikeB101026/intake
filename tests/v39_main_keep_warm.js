// Keep warm (owner, 9 DEC 2026; tools/make_v39_main.py WARM): while app v39 is open and on screen, the backend is asked
// something at least every 4 minutes so Apps Script doesn't go cold: a plain GET of its address (its doGet: no access code,
// no body, no lock), only when nothing else went to the backend for 4 minutes. (The times are shortened here: 1.5 s.)
//  1) Defaults: every 4 minutes, looked at every 15 s. 2) Idle and on screen: GETs of the backend address, no access
//  code, at most one per 1.5 s. 3) Hidden: none; on screen again: they resume. 4) Other requests flowing: none.
//  5) A ping that fails: no message, no page error, the app goes on (a box is read and sent after it).
'use strict';
const R = require('./lib_loop_oldphones.js');
const NAME = 'v39_main_keep_warm';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    W = R.world({ v: 10, v10file: 'backend-v39/Code.gs' });
    const P = await R.phone(W, { app: 'v39main' }), t = P.t, page = t.page;
    await page.route('https://script.google.com/**', r => r.abort());
    const gets = []; let failGets = false;
    await page.route('https://backend.test/**', route => {
      const q = route.request();
      if (q.method() !== 'GET') return route.fallback();
      gets.push({ at: Date.now(), url: q.url(), body: q.postData(), auth: q.headers().authorization || '' });
      if (failGets) return route.abort();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(JSON.parse(W.be.ctx.__api.doGet().s)) });
    });
    // 1) the defaults
    const d = await t.ev('JSON.stringify([KEEP_WARM_MS, KEEP_WARM_TICK])');
    if (d !== '[240000,15000]') fail('1) defaults ' + d);
    await t.ev('(KEEP_WARM_MS = 1500, KEEP_WARM_TICK = 100, keepWarm(), 1)');
    // 2) idle, on screen
    gets.length = 0;
    await sleep(6000);
    const g = gets.slice();
    if (g.length < 2) fail('2) pings while idle: ' + g.length);
    for (let i = 1; i < g.length; i++) if (g[i].at - g[i - 1].at < 1400) fail('2) two pings ' + (g[i].at - g[i - 1].at) + ' ms apart');
    if (g.some(x => x.url !== 'https://backend.test/exec' || x.body || /tok/.test(x.url + x.auth))) fail('2) a ping is not a plain GET of the address: ' + JSON.stringify(g[0]));
    const posts0 = P.bodies.length;
    if (P.ops.some(o => o === undefined)) fail('2) a ping went to the backend as a POST');
    // 3) hidden: none; then on screen again
    await t.ev(`(Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }), Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }), document.dispatchEvent(new Event('visibilitychange')), 1)`);
    await sleep(500); gets.length = 0;
    await sleep(5000);
    if (gets.length) fail('3) pings while hidden: ' + gets.length);
    await t.ev(`(Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }), Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }), document.dispatchEvent(new Event('visibilitychange')), 1)`);
    await sleep(4000);
    if (!gets.length) fail('3) no pings once on screen again');
    // 4) other requests flowing (every 0.4 s): no pings
    await sleep(300); gets.length = 0;
    const stop = Date.now() + 5000;
    while (Date.now() < stop) { await t.ev("(api('ping').catch(() => {}), 1)"); await sleep(400); }
    if (gets.length) fail('4) pings while the app was talking to the backend: ' + gets.length);
    // 6) back on screen after 4 minutes (shortened): a ping at once, not at the next look (here 60 s away); within 4: none
    const hide = v => t.ev(`(Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${v} }), document.dispatchEvent(new Event('visibilitychange')), 1)`);
    await t.ev('(KEEP_WARM_TICK = 60000, 1)'); await sleep(300);           // (the running look waits 60 s now)
    await hide(true); await t.ev('(lastCall = Date.now() - 2000, 1)'); gets.length = 0;
    await hide(false); await sleep(400);
    if (gets.length !== 1) fail('6) back on screen after the 4 minutes: ' + gets.length + ' pings at once (want 1)');
    await hide(true); await t.ev('(lastCall = Date.now(), 1)'); gets.length = 0;
    await hide(false); await sleep(400);
    if (gets.length) fail('6) back on screen within the 4 minutes: a ping');
    await t.ev('(KEEP_WARM_TICK = 100, keepWarm(), 1)');
    // 5) a failing ping: nothing shown, nothing broken
    failGets = true; gets.length = 0;
    await sleep(4000);
    if (!gets.length) fail('5) (setup) no ping tried');
    const shown = await R.noticeText(P);
    if (shown) fail('5) a message after a failed ping: ' + shown);
    await R.L.phonePhoto(t, 'L1'); await sleep(250); await R.L.phonePhoto(t, 'A');
    const id = await t.ev('S.current');
    await page.click('#curFinish'); await sleep(300); await R.idle(P, 60000);
    const b = await t.ev(`JSON.stringify((b => ({ c: b.row.customer, s: b.status }))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
    if (b.c !== 'JOHN SMITH') fail('5) the box was not read after failed pings: ' + JSON.stringify(b));
    const errs = R.pageErrors(P);
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
    if (P.bodies.length < posts0) fail('(bookkeeping)');
  } catch (e) { fail('exception ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
  finally { if (W) await W.close(); }
  R.report(NAME, ok, why);
})();
