// Recheck-4 #39: the v40 service worker answered every open of the app from its saved copy and only refreshed that
// copy in the background, so a fix or a rollback put on GitHub Pages reached a phone only on the SECOND open after it
// (v39 got it on the first). Now the page is fetched first, with the saved copy used only when the download hangs for
// 3 s or fails. Runs the real sw.js in Chromium against a local server standing in for GitHub Pages.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const NAME = 'v40_platform_sw_update';
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const srvState = { variant: 'A', delay: 0, down: false, slow: 0 };
  const html = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8').split(String.fromCharCode(13)).join('')
    .split('\n').filter(l => !/fonts\.(googleapis|gstatic)\.com/.test(l)).join('\n');   // no outside requests in the test
  const page = v => html.replace('<head>', `<head>\n<meta name="appv" content="${v}">`);
  const files = { '/sw.js': ['text/javascript', fs.readFileSync(path.join(REPO, 'sw.js'))], '/manifest.webmanifest': ['application/manifest+json', fs.readFileSync(path.join(REPO, 'manifest.webmanifest'))],
    '/icon-192.png': ['image/png', fs.readFileSync(path.join(REPO, 'icon-192.png'))], '/icon-512.png': ['image/png', fs.readFileSync(path.join(REPO, 'icon-512.png'))] };
  const srv = http.createServer((q, r) => {
    if (srvState.down) { q.socket.destroy(); return; }
    const p = new URL(q.url, 'http://x').pathname;
    if (p === '/' || p === '/index.html') {
      const body = page(srvState.variant), delay = srvState.delay;
      if (delay) srvState.slow++;
      setTimeout(() => { if (delay) srvState.slow--; if (!r.destroyed) { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(body); } }, delay);
      return;
    }
    const f = files[p];
    if (!f) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': f[0] }); r.end(f[1]);
  });
  let port;
  for (let tries = 0; ; tries++) {
    port = 18790 + Math.floor(Math.random() * 1000);
    try { await new Promise((res, rej) => { srv.once('error', rej); srv.listen(port, '127.0.0.1', res); }); break; }
    catch (e) { if (e.code !== 'EADDRINUSE' || tries > 20) throw e; }
  }
  const url = `http://127.0.0.1:${port}/index.html`;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const errs = [];
  const open = async (timeout = 15000) => {
    for (const p of ctx.pages()) await p.close();                      // a cold open: no page of the app left
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    const t0 = Date.now();
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout });
    const v = await p.evaluate(() => (document.querySelector('meta[name=appv]') || {}).content || '');
    return { p, v, ms: Date.now() - t0 };
  };
  try {
    // installed: the first open registers the worker and saves the shell
    let o = await open();
    if (o.v !== 'A') fail('first open: ' + o.v);
    await o.p.evaluate(() => navigator.serviceWorker.ready.then(() => 1));
    await o.p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    await o.p.waitForFunction(() => caches.keys().then(k => k.length > 0), null, { timeout: 15000 });
    await sleep(500);
    // 1) a new version (or a rollback) on Pages: the very next open runs it
    srvState.variant = 'B';
    o = await open();
    if (o.v !== 'B') fail(`the next open after a deploy still ran the saved copy (${o.v}): an update needs two opens`);
    await sleep(500);
    // 2) weak signal: the download takes 7 s — the saved copy opens after about 3 s, not after the download
    srvState.variant = 'C'; srvState.delay = 7000;
    o = await open(11000);
    if (o.v !== 'B') fail('slow download: opened ' + JSON.stringify(o.v) + ' instead of the saved copy B');
    if (o.ms > 6000) fail('slow download: the saved copy took ' + o.ms + ' ms to open');
    srvState.delay = 0;
    for (let i = 0; i < 100 && srvState.slow; i++) await sleep(100);   // (the browser lets one download of a page run at a time)
    await sleep(300);
    // 3) no signal at all: the saved copy opens at once
    srvState.delay = 0; srvState.down = true;
    o = await open();
    if (!/^[BC]$/.test(o.v)) fail('offline: opened ' + JSON.stringify(o.v));
    if (o.ms > 6000) fail('offline: took ' + o.ms + ' ms');
    // 4) back online: the newest version again on the next open
    srvState.down = false; srvState.variant = 'D';
    o = await open();
    if (o.v !== 'D') fail('back online: opened ' + o.v);
    const bad = errs.filter(e => !/no sw in tests/.test(e));
    if (bad.length) fail('page errors: ' + bad.join(' | '));
  } catch (e) { fail('exception: ' + (e && e.stack || e)); }
  finally { await browser.close(); srv.close(); }
  console.log(ok ? `PASS ${NAME}` : `FAIL ${NAME} ${why}`);
  process.exit(ok ? 0 : 1);
})();
