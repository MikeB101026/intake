// The old version's copy (v39/) and the current app on one web origin, with their real service workers (as on GitHub
// Pages, where the TEST app shares the origin too). v39's own service worker cleared every other cache of the origin.
//  1) Opening the copy: its own service worker controls it (scope v39/); it clears only its own older cache, never the
//     current app's or the TEST app's.
//  2) Opening the current app (its service worker installs and clears its own older caches): the copy's cache stays.
//  3) Opening the copy again: still its own service worker, its own page (the OLD VERSION bar), not the current app.
//  4) The copy with no signal opens from its own cache only (another cache holding something at its address is not it).
//  5) A phone on the current app (its service worker in control, no worker of the copy yet) opens the copy from Settings:
//     a) with no signal it says the copy needs signal the first time and stays (the current app's worker used to answer
//        the copy's address with the NEW app); b) with weak signal (the copy's page takes 3.5 s) the copy opens, controlled
//        by its own worker, and nothing of it is kept in the current app's cache; c) opened once, it opens with no signal.
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const NAME = 'v40_old_copy_sw';
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const NET = { down: false, slow: 0 };                                 // no signal; the copy's page this slow (ms)
function serve(port) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((q, r) => {
    if (NET.down) { q.socket.destroy(); return; }
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/+/, '').replace(/(^|\/)$/, '$1index.html');
    if (p === 'blank.html') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end('<!doctype html><title>x</title>'); }
    const ok = ['index.html', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'].some(f => p === f || p === 'v39/' + f);
    if (!ok) { r.writeHead(404); return r.end(); }
    const send = () => fs.readFile(path.join(REPO, p), (e, d) => { if (r.destroyed) return; if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(d); } });
    if (NET.slow && p === 'v39/index.html') setTimeout(send, NET.slow); else send();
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
    const newCtx = async () => {
      const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } });
      await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
      await ctx.route('https://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
      await ctx.route('https://script.google.com/**', r => r.abort());   // never the real backend
      return ctx;
    };
    const ctx = await newCtx(), page = await ctx.newPage();
    const keys = () => page.evaluate(() => caches.keys().then(k => k.sort()));
    const ctl = (pg = page) => pg.evaluate(() => (navigator.serviceWorker.controller || {}).scriptURL || '');
    const barOf = pg => pg.evaluate(() => (document.querySelector('#oldVersionBar') || {}).textContent || '');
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
    const bar = await barOf(page);
    if (c !== base + 'v39/sw.js' || !/^OLD VERSION \(v39\)/.test(bar)) fail(`copy opened again: controlled by ${c}, bar "${bar}"`);
    if (JSON.stringify(await keys()) !== JSON.stringify(['intake-test-v40', 'intake-v39-copy-1', 'intake-v40'])) fail('after opening the copy again the caches are ' + JSON.stringify(await keys()));

    // 4) the copy with no signal: its own cache, not what another cache (the current app's, older) holds at its address
    await page.evaluate(u => caches.open('intake-v40').then(c => c.put(u, new Response('<!doctype html><title>NOT THE COPY</title>', { headers: { 'Content-Type': 'text/html' } }))), base + 'v39/');
    NET.down = true;
    await page.goto(base + 'v39/', { waitUntil: 'load' }).catch(e => fail('the copy with no signal did not open: ' + e.message.split('\n')[0]));
    const off = await Promise.all([barOf(page), page.title()]).catch(() => ['', '']);
    if (!/^OLD VERSION \(v39\)/.test(off[0]) || !/^OLD v39/.test(off[1])) fail(`the copy with no signal opened "${off[1]}" (bar "${off[0]}"), not itself from its own cache`);
    NET.down = false;
    await page.evaluate(u => caches.open('intake-v40').then(c => c.delete(u)), base + 'v39/').catch(() => {});

    // 5) a phone on the current app opens the copy from Settings, the first time
    const ctx2 = await newCtx(), p2 = await ctx2.newPage();
    await p2.goto(base, { waitUntil: 'load' });
    await p2.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
    await p2.waitForFunction(() => caches.keys().then(k => k.includes('intake-v40')), null, { timeout: 15000 }).catch(() => {});
    await p2.click('#gearBtn');
    const scopes = () => p2.evaluate(() => navigator.serviceWorker.getRegistrations().then(rs => rs.map(r => r.scope).sort())).catch(() => []);
    //  a) no signal
    NET.down = true;
    await p2.click('#oldBtn');
    await p2.waitForFunction(() => /needs signal/.test((document.querySelector('#oldMsg') || {}).textContent || ''), null, { timeout: 25000 }).catch(() => {});
    const a = await p2.evaluate(() => ({ url: location.href, msg: ((document.querySelector('#oldMsg') || {}).textContent || '').trim(), bar: !!document.querySelector('#oldVersionBar') })).catch(e => ({ url: p2.url(), msg: 'page gone: ' + e.message.split('\n')[0] }));
    if (a.url !== base || a.msg !== 'The old version needs signal the first time it opens. Try again with signal.' || a.bar)
      fail(`no signal, first open: at ${a.url} "${a.msg}" (want it to stay in the current app and say it needs signal)`);
    if ((await scopes()).includes(base + 'v39/')) fail('no signal: a worker of the copy was left registered');
    NET.down = false;
    //  b) weak signal: the copy's page takes 3.5 s (the current app's worker gave its own page after 3 s)
    if (new URL(p2.url()).pathname !== '/') { await p2.goto(base, { waitUntil: 'load' }); await p2.click('#gearBtn'); }
    NET.slow = 3500;
    const t0 = Date.now();
    await Promise.all([p2.waitForURL(u => new URL(u).pathname === '/v39/', { timeout: 40000 }), p2.click('#oldBtn')]).catch(e => fail('weak signal: the copy did not open: ' + e.message.split('\n')[0]));
    await p2.waitForLoadState('load').catch(() => {});
    await p2.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    const b = { c: await ctl(p2).catch(() => ''), bar: await barOf(p2).catch(() => ''), title: await p2.title().catch(() => '') };
    if (b.c !== base + 'v39/sw.js' || !/^OLD VERSION \(v39\)/.test(b.bar) || !/^OLD v39/.test(b.title))
      fail(`weak signal: after ${Date.now() - t0} ms at ${p2.url()}: "${b.title}", bar "${b.bar}", controlled by ${b.c} (want the copy with its own worker)`);
    NET.slow = 0;
    const kept = await p2.evaluate(() => caches.open('intake-v40').then(c => c.keys()).then(rs => rs.map(r => new URL(r.url).pathname)));
    if (kept.some(u => u.startsWith('/v39/'))) fail('the current app\'s cache keeps the copy\'s files: ' + JSON.stringify(kept));
    //  c) opened once: later it opens from Settings with no signal too (its own worker, its own cache)
    await p2.goto(base, { waitUntil: 'load' }); await p2.click('#gearBtn');
    NET.down = true;
    await Promise.all([p2.waitForURL(u => new URL(u).pathname === '/v39/', { timeout: 20000 }), p2.click('#oldBtn')]).catch(e => fail('no signal, opened before: the copy did not open: ' + e.message.split('\n')[0]));
    await p2.waitForLoadState('load').catch(() => {});
    const cb = await barOf(p2).catch(() => '');
    if (!/^OLD VERSION \(v39\)/.test(cb)) fail(`no signal, opened before: bar "${cb}" at ${p2.url()}`);
    NET.down = false;
    await ctx2.close();
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (browser) await browser.close().catch(() => {}); if (srv) srv.close(); }
  console.log(ok ? `PASS ${NAME}` : `FAIL ${NAME} ${why}`);
  process.exit(ok ? 0 : 1);
})();
