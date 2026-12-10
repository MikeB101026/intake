// Helpers for the v40_loop old-phone tests (copied from the red_oldphones_* tests' redlib_oldphones.js) (not a test itself): old phones, the old backend and version switches.
//  - world(): ONE sheet, ONE Drive folder, ONE set of script properties and ONE script cache, with backend v11
//    (backend/Code.gs of REPO) and the live v10 (git 258f790) both loaded on them. W.use(10 | 11) says which one answers
//    from now on (a deploy or a rollback: the script's properties and cache stay, as in Apps Script); W.setup() runs v11's
//    setup() (box codes on). v10file: a Code.gs run as that live v10 instead of 258f790's (backend-v39/Code.gs: v10 with
//    fast labels, 9 DEC 2026); without it, 258f790's as before.
//  - phone(W, { app: 'v40' | 'v39' | 'v39main', device }): the real app of that version in Chromium (app v39 = git
//    main:index.html, as lib_g6.v39html; v39main = v39 with the piece count, tools/make_v39_main.py), every request
//    answered by the backend that is live at that moment; Claude by lib_g1's fake.
//    Several phones may share one world (one browser, a context each).
// Run from the lab's tests folder; REPO may point at a copy with a prototype fix (the git sources then come from the lab).
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), cp = require('child_process');
const { chromium } = require('playwright');
const G6 = require('./lib_g6.js'), L = require('./lib_g1.js'), G = require('./lib_g4.js');
const LAB = path.resolve(__dirname, '..'), REPO = process.env.REPO || LAB;
const MAIN = 'MAIN LOG (MBS)';
function gitShow(spec) {
  let err;
  for (const dir of [REPO, LAB, 'C:/Users/wildr/SideProjects/fable-r8']) {
    try { return cp.execFileSync('git', ['-C', dir, 'show', spec], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { err = e; }
  }
  throw err;
}
const v10src = () => gitShow('258f790:backend/Code.gs');
const v39html = () => gitShow('3f893b5:index.html');          // = main:index.html, the app the old phones run
const r7html = () => gitShow('c75b5d6:index.html');           // the app before round 8 (the owner's test phone)

// One Apps Script project: the sheet, Drive, properties and cache are the project's, whichever version is deployed.
function world({ v = 11, day = G6.today(), sep = 99, props = {}, v10file = null } = {}) {
  const base = Object.assign({ NEXT_ROW: String(sep + 1), LAST_SEP: JSON.stringify({ row: sep, day }) }, props);
  const be11 = G6.loadBackend({ file: path.join(REPO, 'backend/Code.gs'), props: base });
  const be10 = G6.loadBackend({ src: v10file ? fs.readFileSync(path.resolve(REPO, v10file), 'utf8') : v10src(), props: base });
  // v10 on the same sheet, Drive and cache (looked up at each call); the properties are copied over at each switch
  be10.ctx.SpreadsheetApp.openById = () => be11.ss; be10.ctx.DriveApp = be11.ctx.DriveApp; be10.ctx.CacheService = { getScriptCache: () => be11.cache };
  be10.ss = be11.ss; be10.sh = be11.sh; be10.drive = be11.drive; be10.cache = be11.cache;
  if (sep) G6.sepRow(be11.sh, sep, day);
  const W = { be11, be10, be: null, sh: be11.sh, ss: be11.ss, day, sep, live: 0, bodies: [], ops: [], lose: {}, hook: null, phones: [], browser: null };
  W.use = n => {
    const next = n === 10 ? be10 : be11;
    if (W.be && W.be !== next) { next.props.clear(); for (const [k, val] of W.be.props) next.props.set(k, val); }
    W.be = next; W.live = n === 10 ? 10 : 11;
    return W;
  };
  W.setup = () => { if (W.live !== 11) throw new Error('setup() is v11\'s'); return be11.setup(); };
  W.device = (log = '', name = 'Test phone') => {            // a linked device's own access code (a DEV_ property)
    const d = G6.device(W.be, log, name);
    for (const b of [be10, be11]) if (b !== W.be) b.props.set('DEV_' + d.id, W.be.props.get('DEV_' + d.id));
    return d;
  };
  W.call = body => W.be.call(body);                          // a request straight to the live backend (main access code unless body.token)
  W.violations = () => be11.violations.concat(be10.violations);
  W.close = async () => { for (const p of W.phones.slice()) await p.close(); if (W.browser) { await W.browser.close().catch(() => {}); W.browser = null; } };
  W.use(v === 10 ? 10 : 11);
  if (v === 11) be11.props.set('ID_READY', '1');             // 11: codes on; '11off': v11 before setup(); 10: the live v10
  return W;
}
// App v39 itself with the piece count added back (owner, Dec 9 2026; tools/make_v39_main.py: git 258f790's page with the
// piece count, its sw.js, manifest and icons as they were), built once per run into a folder of its own.
let v39mainDir = null;
function v39mainSite() {
  if (v39mainDir) return v39mainDir;
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'v39main-'));
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  const r = cp.spawnSync(process.env.PYTHON || 'python', [path.join(REPO, 'tools', 'make_v39_main.py'), dir], { cwd: REPO, encoding: 'utf8' });
  if (r.status) throw new Error('tools/make_v39_main.py failed: ' + (r.stderr || r.stdout || r.error));
  return (v39mainDir = dir);
}
// The app's files of one version in a folder of its own (h.js's build: the debug hook, no service worker). app: 'v40' (this
// checkout), 'v39' (git 3f893b5 = 258f790), 'v39main' (v39 with the piece count, as above) or 'r7'.
function buildSite(app, SITE) {
  fs.rmSync(SITE, { recursive: true, force: true }); fs.mkdirSync(SITE, { recursive: true });
  const main39 = app === 'v39main' ? v39mainSite() : null;
  for (const f of ['sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(path.join(main39 || REPO, f), path.join(SITE, f));
  const src = main39 ? fs.readFileSync(path.join(main39, 'index.html'), 'utf8') : app === 'v39' ? v39html() : app === 'r7' ? r7html() : fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
  let html = src.split(String.fromCharCode(13)).join('');
  const end = html.lastIndexOf('})();\n</script>');
  if (end < 0) throw new Error('could not find the end of the app script');
  html = html.slice(0, end) + 'window.__ev = s => eval(s);\n' + html.slice(end);
  html = html.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject('no sw in tests')");
  fs.writeFileSync(path.join(SITE, 'index.html'), html);
  // The old version's copy (v39/, tools/make_v39_copy.py), served as on GitHub Pages: Settings → Open old version.
  const OLD = path.join(REPO, 'v39');
  if (!main39 && fs.existsSync(path.join(OLD, 'index.html'))) {        // (v39 with the piece count: its site as 258f790's, no copy)
    fs.mkdirSync(path.join(SITE, 'v39'));
    for (const f of ['sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(path.join(OLD, f), path.join(SITE, 'v39', f));
    let old = fs.readFileSync(path.join(OLD, 'index.html'), 'utf8').split(String.fromCharCode(13)).join('');
    const e2 = old.lastIndexOf('})();\n</script>');
    if (e2 < 0) throw new Error('could not find the end of the old copy\'s script');
    old = old.slice(0, e2) + 'window.__ev = s => eval(s);\n' + old.slice(e2);
    fs.writeFileSync(path.join(SITE, 'v39', 'index.html'), old.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject('no sw in tests')"));
  }
}
function serve(port, SITE) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((q, r) => {
    const f = path.join(SITE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/+/, '').replace(/(^|\/)$/, '$1index.html'));   // a folder: its index.html (as GitHub Pages)
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(d); } });
  });
  return new Promise((res, rej) => { srv.once('error', rej); srv.listen(port, '127.0.0.1', () => res(srv)); });
}
// A phone: { t (page, ev, errs — as h.js's start gives), W, app, token, bodies (its own requests), lose {op: n} (done, then
// the answer is lost on the way back), offline (true: nothing arrives), hook(op, body), setApp(app) (the app updated or
// put back on the same storage), close() }.
// askPieces: the piece count asked as a box starts (Settings → FEATURES; the old version's copy: its own setting, the same
// way): off unless asked for (as h.js).
async function phone(W, { app = 'v40', device = null, token, autoSend = false, wait = true, askPieces = false } = {}) {
  let port, SITE, srv;
  for (let tries = 0; ; tries++) {
    port = 18790 + Math.floor(Math.random() * 1000); SITE = path.join(__dirname, 'site-' + port);
    buildSite(app, SITE);
    try { srv = await serve(port, SITE); break; } catch (e) { fs.rmSync(SITE, { recursive: true, force: true }); if (e.code !== 'EADDRINUSE' || tries >= 20) throw e; }
  }
  if (!W.browser) W.browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await W.browser.newContext({ viewport: { width: 412, height: 915 }, permissions: ['camera'] });
  const page = await ctx.newPage();
  const tok = token || (device ? device.token : 'tok');
  const P = { W, app, token: tok, bodies: [], ops: [], lose: {}, offline: false, hook: null, port, SITE };
  const errs = [], calls = [], claudeCtl = {}, claude = L.makeBackend(claudeCtl);
  P.ai = claudeCtl;                                          // (the fake Claude's controls: hook, log, lat)
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  await page.addInitScript(([tk, auto, ask]) => {
    if (!localStorage.getItem('backendUrl')) { localStorage.setItem('backendUrl', 'https://backend.test/exec'); localStorage.setItem('backendToken', tk); if (!auto) localStorage.setItem('autoSend', '0'); }
    if (localStorage.getItem('askPieces') === null) localStorage.setItem('askPieces', ask ? '1' : '0');
    if (localStorage.getItem('intake-v39:askPieces') === null) localStorage.setItem('intake-v39:askPieces', ask ? '1' : '0');   // (the old version's copy keeps its own)
  }, [tok, autoSend, askPieces]);
  await page.route('https://backend.test/**', async route => {
    let body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
    const op = body.op;
    if (P.offline) return route.abort();
    P.ops.push(op); P.bodies.push(body); W.ops.push(op); W.bodies.push(body);
    let out;
    try {
      const h = P.hook ? await P.hook(op, body) : undefined;
      if (h === 'ABORT') return route.abort();
      if (h !== undefined) out = h;
      else if (op === 'claude' || op === 'warm') out = await claude(op, body, calls);
      else { await L.sleep(30); out = W.be.call(body); if (P.lose[op] > 0 && !out.error) { P.lose[op]--; return route.abort(); } }
    } catch (e) { return route.abort(); }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) }).catch(() => {});
  });
  const t = { page, ctx, errs, calls, ev: s => page.evaluate(s2 => window.__ev(s2), s) };
  const boot = async () => {
    await page.waitForFunction(() => typeof window.__ev === 'function');
    const v39 = /^v39/.test(P.app);                          // (v39 and v39main: no S.ready)
    if (wait) { await L.waitFor(t, v39 ? 'true' : 'S.ready', 15000); await page.waitForTimeout(v39 ? 900 : 300); await idle(P).catch(() => {}); }
  };
  P.t = t;
  P.reload = async () => { await page.reload({ waitUntil: 'load' }); await boot(); };
  P.setApp = async which => { P.app = which; buildSite(which, SITE); await P.reload(); };   // the same storage: an update, or a put-back
  P.close = async () => { W.phones = W.phones.filter(x => x !== P); await ctx.close().catch(() => {}); srv.close(); fs.rmSync(SITE, { recursive: true, force: true }); };
  W.phones.push(P);
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  await boot();
  return P;
}
// Nothing reading, sending, syncing or saving photos (v39 has no S.saving / S.ending: undefined there).
const IDLE = L.IDLE + ' && !LINK.q.length && !S.linking && !syncBusy';
async function idle(P, timeout = 30000) { await L.waitFor(P.t, IDLE, timeout); await P.t.page.waitForTimeout(250); await L.waitFor(P.t, IDLE, timeout); }
// Boxes (lib_g4.readyBox / lib_g2.sentBox records) with a label photo and an inside photo each, written into the phone's
// storage; the app then starts on them, as after the operator shot and read them.
async function seed(P, boxes, shapes = ['L1', 'A'], db) {             // db: the old version's copy ('intake-v39'), else the app's
  const photos = [];
  for (const b of boxes) {
    b.photos = b.photos || [];
    if (!b.photos.length) (b._shapes || shapes).forEach((s, i) => { const id = `${b.id}p${i}`; photos.push({ id, shape: s, kind: /^L/.test(s) ? 'label' : 'item', box: b.id, t: Date.now() - 55000 }); b.photos.push(id); });
    delete b._shapes;
  }
  await G.G2.inject(P.t, photos, boxes, db);
  await P.reload();
}
const ready = o => G.readyBox(Object.assign({}, o, { row: Object.assign({ shipper: 'UPS' }, o.row || {}) }));
// The operator's taps.
const expand = (P, id) => P.t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), 1)`);
async function tapCard(P, id, act, { answer = true, row } = {}) {
  await P.t.ev(`(b => { if (b && S.day !== b.day) S.day = b.day; S.expanded.add(${JSON.stringify(id)}); render(); return 1; })(S.boxes.get(${JSON.stringify(id)}))`);
  if (answer !== null) P.t.page.once('dialog', d => (answer ? d.accept() : d.dismiss()).catch(() => {}));
  await P.t.page.click(`[data-id="${id}"] [data-act="${act}"]${row ? `[data-row="${row}"]` : ''}`, { timeout: 5000 });
  await P.t.page.waitForTimeout(300);
}
const hasAct = (P, id, act) => P.t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), !!document.querySelector('[data-id="${id}"] [data-act="${act}"]'))`);
const cardText = (P, id) => P.t.ev(`((b => { if (b && S.day !== b.day) S.day = b.day; })(S.boxes.get(${JSON.stringify(id)})), S.expanded.add(${JSON.stringify(id)}), render(), (document.querySelector('[data-id="${id}"]') || {}).textContent || '')`).then(s => s.replace(/\s+/g, ' '));
const barText = P => P.t.page.evaluate(() => (document.querySelector('#sendBtn').textContent + ' | ' + document.querySelector('#barMsg').textContent).replace(/\s+/g, ' '));
const noticeText = P => P.t.ev('document.querySelector("#notice").hidden ? "" : document.querySelector("#notice").textContent');
async function tapBar(P) { await P.t.page.click('#sendBtn', { timeout: 5000 }); await P.t.page.waitForTimeout(300); }
const sync = async P => { await P.t.ev('syncDay(), 1'); await P.t.page.waitForTimeout(150); await idle(P, 60000); };
// A box as the app keeps it (both app versions).
const box = (P, id) => P.t.ev(`JSON.stringify((b => b ? { id: b.id, seq: b.seq, row: b.sheetRow || 0, rid: b.rid || '', state: b.rowState || '', why: (b.stateInfo || {}).why || '', view: viewStatus(b), status: b.status, linked: !!b.photosLinked,
  c: b.row.customer, trk: b.row.tracking, w: b.row.weight, photos: b.photos.length, imported: !!b.imported, wrongRow: !!b.wrongRow, linkError: b.linkError || '', sendTry: !!b.sendTry, wrote: b.wrote || null, accepted: b.accepted || null } : null)(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
const boxes = P => P.t.ev(`JSON.stringify(allBoxes().sort((a, c) => a.day.localeCompare(c.day) || a.seq - c.seq).map(b => ({ id: b.id, seq: b.seq, c: b.row.customer, trk: b.row.tracking, w: b.row.weight, row: b.sheetRow || 0, rid: b.rid || '', state: b.rowState || '', view: viewStatus(b), imported: !!b.imported, linked: !!b.photosLinked, photos: b.photos.length })))`).then(JSON.parse);
// The sheet: a row's photo link ids (AV–BJ), its code, and the rows whose A–G are filled.
const linksAt = (sh, r) => Array.from({ length: 15 }, (_, i) => String(sh.get(r, 48 + i) || '')).filter(f => f.startsWith('=')).map(f => (f.match(/\/d\/([\w-]+)/) || [])[1]);
const filled = sh => sh.findRows(r => r.slice(0, 7).some(v => String(v).trim()) && !(!String(r[0]).trim() && /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(r[1])));
const rowsOfCustomer = (sh, name) => sh.findRows(r => r[0] === String(name).toUpperCase());
const snap = (sh, r) => JSON.stringify([...Array.from({ length: 8 }, (_, i) => sh.disp(r, i + 1)), ...Array.from({ length: 16 }, (_, i) => String(sh.get(r, 48 + i) || ''))]);
const WRITE_OPS = /^(photos|photosId|update|updateId|claim|append)$/;
const writes = (X, from = 0) => X.bodies.slice(from).filter(b => WRITE_OPS.test(b.op));
const pageErrors = P => P.t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
function report(name, ok, why) { console.log(ok ? `PASS ${name}` : `FAIL ${name} ${why || ''}`); process.exit(ok ? 0 : 1); }
module.exports = { MAIN, G, G6, L, world, phone, idle, seed, ready, expand, tapCard, hasAct, cardText, barText, noticeText, tapBar, sync, box, boxes, linksAt, filled, rowsOfCustomer, snap, writes, pageErrors, report, v10src, v39html, r7html, gitShow, sentBox: G.G2.sentBox, today: G6.today, daysAgo: G6.daysAgo };
