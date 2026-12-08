// The old version's copy (v39/) and the current app on one web origin, with their real service workers (as on GitHub
// Pages, where the TEST app shares the origin too). v39's own service worker cleared every other cache of the origin.
//  1) Opening the copy: its own service worker controls it (scope v39/); it clears only its own older cache, never the
//     current app's or the TEST app's.
//  2) Opening the current app (its service worker installs and clears its own older caches): the copy's cache stays.
//  3) Opening the copy again: still its own service worker, its own page (the OLD VERSION bar), not the current app.
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const NAME = 'v40_old_copy_sw';
const REPO = process.env.REPO || path.resolve(__dirname, '..');
function serve(port) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/+/, '').replace(/(^|\/)$/, '$1index.html');
    if (p === 'blank.html') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end('<!doctype html><title>x</title>'); }
    const ok = ['index.html', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'].some(f => p === f || p === 'v39/' + f);
    if (!ok) { r.writeHead(404); return r.end(); }
    fs.readFile(path.join(REPO, p), (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(d); } });
  });
  return new Promise((res, rej) => { srv.once('error', rej); srv.listen(port, '127.0.0.1', () => res(srv)); });
}
(async () => {
  let ok = true, why = '', srv, browser;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    let port;
    for (let tries = 0; ; tries++) { port = 18790 + Math.floor(Math.random() * 1000); try { srv = await serve(port); break; } catch (e) { if (e.code !== 'EADDRINUSE' || tries >= 20) throw e; } }
    const base = `http://127.0.0.1:${port}/`;
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } });
    await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await ctx.route('https://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
    await ctx.route('https://script.google.com/**', r => r.abort());   // never the real backend
    const page = await ctx.newPage();
    const keys = () => page.evaluate(() => caches.keys().then(k => k.sort()));
    const ctl = () => page.evaluate(() => (navigator.serviceWorker.controller || {}).scriptURL || '');
    // the origin's caches as on a phone: the current app's, the TEST app's, older ones of each, an older copy's
    await page.goto(base + 'blank.html');
    await page.evaluate(() => Promise.all(['intake-v40', 'intake-v38', 'intake-test-v40', 'intake-v39-copy-0'].map(n => caches.open(n).then(c => c.put('/x-' + n, new Response(n))))));

    // 1) the copy
    await page.goto(base + 'v39/', { waitUntil: 'load' });
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
    await page.waitForFunction(() => caches.keys().then(k => k.includes('intake-v39-copy-1') && !k.includes('intake-v39-copy-0')), null, { timeout: 15000 }).catch(() => {});
    let k = await keys(), c = await ctl();
    if (c !== base + 'v39/sw.js') fail(`copy controlled by ${c}`);
    if (JSON.stringify(k) !== JSON.stringify(['intake-test-v40', 'intake-v38', 'intake-v39-copy-1', 'intake-v40'])) fail('after opening the copy the caches are ' + JSON.stringify(k));

    // 2) the current app
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
    await page.waitForFunction(() => caches.keys().then(k => !k.includes('intake-v38')), null, { timeout: 15000 }).catch(() => {});
    k = await keys(); c = await ctl();
    if (c !== base + 'sw.js') fail(`current app controlled by ${c}`);
    if (JSON.stringify(k) !== JSON.stringify(['intake-test-v40', 'intake-v39-copy-1', 'intake-v40'])) fail('after opening the current app the caches are ' + JSON.stringify(k));

    // 3) the copy again
    await page.goto(base + 'v39/', { waitUntil: 'load' });
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
    c = await ctl();
    const bar = await page.evaluate(() => (document.querySelector('#oldVersionBar') || {}).textContent || '');
    if (c !== base + 'v39/sw.js' || !/^OLD VERSION \(v39\)/.test(bar)) fail(`copy opened again: controlled by ${c}, bar "${bar}"`);
    if (JSON.stringify(await keys()) !== JSON.stringify(['intake-test-v40', 'intake-v39-copy-1', 'intake-v40'])) fail('after opening the copy again the caches are ' + JSON.stringify(await keys()));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (browser) await browser.close().catch(() => {}); if (srv) srv.close(); }
  console.log(ok ? `PASS ${NAME}` : `FAIL ${NAME} ${why}`);
  process.exit(ok ? 0 : 1);
})();
