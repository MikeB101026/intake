// recheck-5 #6: the TEST app (tools/make_test_build.py) is served from the live app's web origin (…/intake-test/ beside
// …/intake/), and every page of an origin shares its Web Locks, BroadcastChannels, IndexedDB, Cache Storage and storage.
// The one-copy guard (recheck-4 #29) used fixed names ('intake-app', 'intake-one-copy', 'oneStopped'), which the build
// did not rename: the test app sat behind "already open in another tab" while the live app was open, and its "Use it
// here" stopped the live app. Now every such name comes from the build's app id (APP_ID; the script makes it
// 'intake-test'). Built by the real script and served beside the live app in one browser profile: the test app starts
// while a live copy is open, also in a tab whose live copy was stopped; its takeover call never reaches the live app; it
// holds its own lock and keeps its own boxes and saved settings; each service worker clears only its own app's old
// caches; and the script refuses an app that names one of those by a fixed text.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const fs = require('fs'), path = require('path'), cp = require('child_process');
const NAME = 'v40_platform_test_app_apart';
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const PY = process.env.PYTHON || 'python';
// the test build as the phone gets it, with h.js's debug hook (and no service worker, as h.js)
function buildTest(src, out) {
  const r = cp.spawnSync(PY, [path.join(src, 'tools', 'make_test_build.py'), out], { encoding: 'utf8' });
  if (r.status !== 0) return { ok: false, msg: `${r.stdout || ''}${r.stderr || ''}`.trim() };
  let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8').split(String.fromCharCode(13)).join('');
  const end = html.lastIndexOf('})();\n</script>');
  if (end < 0) throw new Error('setup: end of the test app script not found');
  html = html.slice(0, end) + 'window.__ev = s => eval(s);\n' + html.slice(end);
  html = html.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject('no sw in tests')");
  fs.writeFileSync(path.join(out, 'index.html'), html);
  return { ok: true };
}
(async () => {
  const ctl = {};
  const backend = L.makeBackend(ctl);
  const t = await start({ repo: REPO, backend });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const live = t.page.url(), origin = new URL(live).origin, SITE = path.join(__dirname, 'site-' + new URL(live).port);
  const open = async url => {                                   // another page of the same browser profile (same origin)
    const p = await t.ctx.newPage();
    p.on('pageerror', e => t.errs.push('pageerror: ' + e.message));
    await p.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await p.route('https://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
    await p.route('https://backend.test/**', async r => {
      let body = {}; try { body = JSON.parse(r.request().postData() || '{}'); } catch (e) {}
      const reply = await backend(body.op, body);
      if (reply === 'ABORT') return r.abort();
      await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) });
    });
    await p.goto(url, { waitUntil: 'load' });
    await p.waitForFunction(() => typeof window.__ev === 'function');
    return { p, ev: s => p.evaluate(s2 => window.__ev(s2), s) };
  };
  const screen = p => p.evaluate(() => { const el = document.querySelector('#oneCopy'); return el && getComputedStyle(el).display !== 'none' ? el.textContent : ''; });
  const ready = (p, ms) => p.waitForFunction(() => { try { return window.__ev('S.ready'); } catch (e) { return false; } }, null, { timeout: ms, polling: 100 }).then(() => true, () => false);
  try {
    await L.waitFor(t, 'S.ready', 15000);
    await L.phonePhoto(t, 'L1');                                  // a live box in progress
    const liveBox = await t.ev('S.current');
    // a second live copy takes over (Use it here): the first one stops, its tab keeps the live app's stop mark
    const A2 = await open(live);
    await A2.p.waitForTimeout(2000);
    await A2.p.click('#oneUseHere');
    await t.page.waitForFunction(() => { const el = document.querySelector('#oneCopy'); return el && /stopped/.test(el.textContent); }, null, { timeout: 20000, polling: 100 });
    if (!await ready(A2.p, 20000)) throw new Error('setup: the second live copy did not take over');
    // the TEST app, built by the real script, beside the live app on the same origin
    const b = buildTest(REPO, path.join(SITE, 'intake-test'));
    if (!b.ok) throw new Error('setup: make_test_build.py failed: ' + b.msg);
    await t.page.addInitScript(() => { localStorage.setItem('intake-test:backendUrl', 'https://backend.test/exec'); localStorage.setItem('intake-test:backendToken', 'tok'); });
    await t.page.goto(origin + '/intake-test/index.html', { waitUntil: 'load' });   // in the tab whose live copy stopped
    await t.page.waitForFunction(() => typeof window.__ev === 'function');
    const T = { p: t.page, ev: t.ev };
    if (!/^TEST/.test(await t.page.title())) throw new Error('setup: not the test build: ' + await t.page.title());
    // 1) it starts although a live copy is open (and this tab's live copy was stopped)
    const tReady = await ready(T.p, 15000);
    if (!tReady) fail('the test app does not start while the live app is open: "' + (await screen(T.p)).slice(0, 90) + '"');
    if (await screen(T.p)) fail('the test app shows the one-copy screen: "' + (await screen(T.p)).slice(0, 90) + '"');
    if (!await A2.ev('S.ready') || await screen(A2.p)) fail('the live app stopped when the test app opened: "' + (await screen(A2.p)).slice(0, 90) + '"');
    // 2) its "Use it here" call (takeover on its own channel) never reaches the live app
    await T.ev(`ONE.ch && ONE.ch.postMessage('takeover'), 1`);
    await A2.p.waitForTimeout(2500);
    if (!await A2.ev('S.ready') || await screen(A2.p)) fail('the test app’s takeover stopped the live app: "' + (await screen(A2.p)).slice(0, 90) + '"');
    // 3) each holds its own lock: both held at once, under different names
    const locks = await A2.p.evaluate(() => navigator.locks.query().then(q => ({ held: q.held.map(l => l.name), pending: q.pending.map(l => l.name) })));
    if (locks.held.length !== 2 || new Set(locks.held).size !== 2) fail('the two apps do not hold a lock each: ' + JSON.stringify(locks));
    // 4) boxes and photos: the test app's own database (the live box is not in it; its own box is not in the live one)
    if (tReady) {
      if (await T.ev(`S.boxes.has(${JSON.stringify(liveBox)})`)) fail('the test app sees the live app’s box');
      await T.p.setInputFiles('#nativeCam', { name: 'A.jpg', mimeType: 'image/jpeg', buffer: await L.jpeg(T.p, 'A') });
      await T.p.waitForFunction(() => window.__ev('S.current && S.photos.size > 0'), null, { timeout: 15000, polling: 100 }).catch(() => {});
      const tBox = await T.ev('S.current');
      await T.p.waitForTimeout(500);
      if (!tBox) fail('setup: no test box');
      else if (await A2.ev(`allBoxesDb().then(bs => bs.some(x => x.id === ${JSON.stringify(tBox)}))`)) fail('the test app’s box is in the live app’s database');
      if (!await A2.ev(`allBoxesDb().then(bs => bs.some(x => x.id === ${JSON.stringify(liveBox)}))`)) fail('the live box is gone from the live database');
      const dbs = await A2.p.evaluate(() => indexedDB.databases().then(d => d.map(x => x.name)));
      if (new Set(dbs).size < 2) fail('one database for both apps: ' + JSON.stringify(dbs));
    }
    // 5) saved settings: each app's own
    await T.ev(`ls.set('apartProbe', 'test'), 1`); await A2.ev(`ls.set('apartProbe2', 'live'), 1`);
    const lsT = await T.ev(`JSON.stringify([ls.get('apartProbe'), ls.get('apartProbe2')])`), lsL = await A2.ev(`JSON.stringify([ls.get('apartProbe'), ls.get('apartProbe2')])`);
    if (lsT !== '["test",null]' || lsL !== '[null,"live"]') fail(`saved settings shared: test app ${lsT}, live app ${lsL}`);
    // 6) offline caches: each service worker's clean-up (run on this origin's real Cache Storage) clears only its own
    //    app's old copies — never the other app's, nor another site's of this origin
    const activate = (p, swUrl) => p.evaluate(async u => {
      const src = await (await fetch(u, { cache: 'no-store' })).text(), on = {};
      new Function('self', src)({ addEventListener: (n, f) => { on[n] = f; }, skipWaiting: () => Promise.resolve(), clients: { claim: () => Promise.resolve() } });
      let w; on.activate({ waitUntil: x => { w = x; } }); await w;
      return (await caches.keys()).sort();
    }, swUrl);
    const liveCache = fs.readFileSync(path.join(REPO, 'sw.js'), 'utf8').match(/const CACHE = '([^']+)'/)[1];
    const testCache = fs.readFileSync(path.join(SITE, 'intake-test', 'sw.js'), 'utf8').match(/const CACHE = '([^']+)'/)[1];
    const old = c => c.replace(/\d+$/, n => String(+n - 1));
    const seedC = () => A2.p.evaluate(names => Promise.all(names.map(n => caches.open(n))), [liveCache, old(liveCache), testCache, old(testCache), 'another-site-v1']);
    await seedC();
    const afterLive = await activate(A2.p, origin + '/sw.js');
    const wantLive = [liveCache, testCache, old(testCache), 'another-site-v1'].sort();
    if (JSON.stringify(afterLive) !== JSON.stringify(wantLive)) fail(`the live service worker's clean-up left ${JSON.stringify(afterLive)} (expected ${JSON.stringify(wantLive)})`);
    await seedC();
    const afterTest = await activate(A2.p, origin + '/intake-test/sw.js');
    const wantTest = [liveCache, old(liveCache), testCache, 'another-site-v1'].sort();
    if (JSON.stringify(afterTest) !== JSON.stringify(wantTest)) fail(`the test service worker's clean-up left ${JSON.stringify(afterTest)} (expected ${JSON.stringify(wantTest)})`);
    // 7) the script refuses an app that names one of those by a fixed text (it would be shared with the live app)
    const G = path.join(SITE, 'guard');
    fs.mkdirSync(path.join(G, 'tools'), { recursive: true });
    for (const f of ['sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(path.join(REPO, f), path.join(G, f));
    fs.copyFileSync(path.join(REPO, 'tools', 'make_test_build.py'), path.join(G, 'tools', 'make_test_build.py'));
    const src = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
    fs.writeFileSync(path.join(G, 'index.html'), src.replace(/(\n\s*)(\/\*\s*=+\s*boot\s*=+\s*\*\/)/, `$1try { new BroadcastChannel('intake-probe').close(); } catch (e) {}$1$2`));
    if (fs.readFileSync(path.join(G, 'index.html'), 'utf8') === src) throw new Error('setup: could not add the fixed-name probe');
    const g = buildTest(G, path.join(G, 'out'));
    if (g.ok) fail('make_test_build.py built an app that names a BroadcastChannel by a fixed text');
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + String(e && e.message || e).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
