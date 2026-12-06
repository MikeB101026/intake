// Helpers for the red_migrate_* tests (not a test itself): a phone that already holds data is upgraded. An OLD app —
// v39 (git 3f893b5:index.html, what the phones run) or r7 (git c75b5d6:index.html, the app before box codes, what the
// owner's test phone ran) — is started in the browser against Code.gs itself (the live v10 = 258f790, or this repo's v11)
// and worked the way an operator works it (PHONE CAMERA photos, Finish, Send); then this repo's index.html is served at
// the same address (same storage) and the page is loaded again. The backend can be redeployed meanwhile (v10 → v11,
// setup()) on the same sheet, Drive folder, script properties and cache.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G2 = G.G2, G6 = require('./lib_g6.js');
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const MAIN = 'MAIN LOG (MBS)';
const OLD = { v39: '3f893b5:index.html', r7: 'c75b5d6:index.html' };   // (3f893b5: what main serves to the phones today, as lib_g6.v39html)
// git objects: REPO's own, or (REPO is a plain copy of the tree) the repo these tests sit in
function gitShow(spec) {
  let err;
  for (const dir of [REPO, path.resolve(__dirname, '..')]) {
    try { return cp.execFileSync('git', ['-C', dir, 'show', spec], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { err = e; }
  }
  throw new Error('git show ' + spec + ': ' + String(err && err.message).split('\n')[0]);
}
const memo = {};
const src = spec => memo[spec] || (memo[spec] = gitShow(spec));
const v10src = () => src('258f790:backend/Code.gs');
// index.html as the harness serves it (h.js build): the debug hook, no service worker
function hooked(html) {
  html = html.split(String.fromCharCode(13)).join('');
  const end = html.lastIndexOf('})();\n</script>');
  if (end < 0) throw new Error('could not find the end of the app script');
  html = html.slice(0, end) + 'window.__ev = s => eval(s);\n' + html.slice(end);
  return html.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject('no sw in tests')");
}
const appHtml = which => hooked(which === 'v40' ? fs.readFileSync(path.join(REPO, 'index.html'), 'utf8') : src(OLD[which]));

// One Apps Script project: its sheet, Drive folder, script properties and cache stay; the code deployed on it changes.
function loadCode(v, props) {
  return v === 10 ? G6.loadBackend({ src: v10src(), props }) : G6.loadBackend({ file: path.join(REPO, 'backend/Code.gs'), props });
}
function world({ v = 10, day = G6.today(), sep = 99, props = {} } = {}) {
  const base = Object.assign({ NEXT_ROW: String(sep + 1), LAST_SEP: JSON.stringify({ row: sep, day }) }, v === 11 ? { ID_READY: '1' } : {}, props);
  const W = { v, day, be: loadCode(v === 10 ? 10 : 11, base) };
  W.ss = W.be.ss; W.sh = W.be.sh; W.drive = W.be.drive;
  if (sep) G6.sepRow(W.sh, sep, day);
  // deploy(10 | 11 | '11off'): the other code on the same project; 11 runs setup() (box codes on), '11off' does not.
  W.deploy = nv => {
    const old = W.be, be = loadCode(nv === 10 ? 10 : 11, {});
    be.ss.sheets = old.ss.sheets; be.ss.named = old.ss.named; for (const s of be.ss.sheets.values()) s.ss = be.ss;
    be.sh = old.sh; be.ctx.DriveApp = old.ctx.DriveApp; be.drive = old.drive;
    be.props.clear(); for (const [k, x] of old.props) be.props.set(k, x);
    for (const [k, x] of old.cache.store) be.cache.store.set(k, x);
    W.be = be; W.v = nv;
    if (nv === 11) { be.setup(); if (be.props.get('ID_READY') !== '1') throw new Error('setup() did not turn box codes on: ' + be.logged.slice(-3).join(' | ')); }
    return be;
  };
  return W;
}
// The page's backend: Claude is lib_g1's fake (it answers from the photos' shapes; L.LABELS says what a label reads as),
// everything else Code.gs. ctl.hook(op, body) first ('ABORT': the request never arrives; a value: that answer);
// ctl.lose {op: n}: done, then the answer is lost; ctl.offline: nothing arrives. Records ctl.ops, ctl.bodies.
function handler(W, ctl) {
  const claude = L.makeBackend(ctl.claude = ctl.claude || {});
  ctl.ops = ctl.ops || []; ctl.bodies = ctl.bodies || []; ctl.lose = ctl.lose || {};
  return async (op, body, calls) => {
    if (ctl.offline) return 'ABORT';
    ctl.ops.push(op); ctl.bodies.push(body);
    if (ctl.hook) { const r = await ctl.hook(op, body); if (r === 'ABORT') return 'ABORT'; if (r !== undefined) return r; }
    if (op === 'claude' || op === 'warm') return claude(op, body, calls);
    await L.sleep(30);
    const out = W.be.call(body);
    if (ctl.lose[op] > 0 && !out.error) { ctl.lose[op]--; return 'ABORT'; }
    return out;
  };
}
// → T { t, W, ctl, app }. app: 'v39' | 'r7' | 'v40' (what the phone runs first). v: the backend deployed (10 | 11 | '11off').
// device: the phone is a linked device of that log ('' = the main log) instead of holding the main access code.
// clock: the phone's clock at the start (ms; Playwright's page.clock — setClock(T, ms) moves it on later).
async function open({ app = 'v39', v = 10, day, device, autoSend = '0', ls = {}, clock } = {}) {
  const W = world({ v, day }), ctl = {};
  const dev = device != null ? G6.device(W.be, device) : null;
  // the old app is what the page loads first: a stand-in repo folder for h.js (index.html of that version)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  for (const f of ['sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(path.join(REPO, f), path.join(tmp, f));
  fs.writeFileSync(path.join(tmp, 'index.html'), app === 'v40' ? fs.readFileSync(path.join(REPO, 'index.html'), 'utf8') : src(OLD[app]));
  let t;
  try { t = await start({ repo: tmp, backend: handler(W, ctl), token: dev ? dev.token : 'tok' }); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const T = { t, W, ctl, app, dev, site: path.join(path.dirname(require.resolve('./h.js')), 'site-' + new URL(t.page.url()).port) };
  try {
    await t.page.evaluate(kv => { for (const [k, x] of Object.entries(kv)) localStorage.setItem(k, x); }, Object.assign({ autoSend }, ls));
    if (clock) await t.page.clock.install({ time: clock });
    await load(T, app);
  } catch (e) { await t.close().catch(() => {}); throw e; }   // (no browser, server or site folder left behind)
  return T;
}
// The phone opens the app again (which: the version served now — an update, or a rollback), on the same storage.
async function load(T, which = T.app) {
  fs.writeFileSync(path.join(T.site, 'index.html'), appHtml(which));
  T.app = which;
  await T.t.page.reload({ waitUntil: 'load' });
  await T.t.page.waitForFunction(() => typeof window.__ev === 'function');
  await L.waitFor(T.t, 'PACE.ready || PACE.off', 15000);
  await T.t.page.waitForTimeout(400);
  await idle(T);
}
const setClock = (T, ms) => T.t.page.clock.setSystemTime(ms);
const idle = (T, ms = 45000) => G.idle(T.t, ms);
const ev = (T, s) => T.t.ev(s);
// The operator shoots a box with PHONE CAMERA (shapes: lib_g1's, the label first) and taps Finish; it is read.
// label: what its label reads as ({customer, tracking, weight}).
async function shoot(T, shapes, label) {
  const lab = shapes.find(s => /^L\d$/.test(s));
  if (label && lab) L.LABELS[lab] = Object.assign({ weight: '4' }, label);
  const before = new Set(JSON.parse(await ev(T, 'JSON.stringify([...S.boxes.keys()])')));
  for (const s of shapes) await L.phonePhoto(T.t, s);
  await L.waitFor(T.t, '!S.sortP.size', 20000);
  await T.t.page.click('#curFinish');
  await T.t.page.waitForTimeout(300);
  await idle(T);
  const ids = JSON.parse(await ev(T, 'JSON.stringify([...S.boxes.keys()])')).filter(id => !before.has(id));
  if (ids.length !== 1) throw new Error('setup: shooting a box made ' + ids.length + ' boxes');
  return ids[0];
}
// The operator taps Send (every ready box of the day goes). → false when the bar offers no Send (nothing was tapped).
async function send(T) {
  const can = await T.t.page.evaluate(() => { const b = document.querySelector('#sendBtn'); return !!b && !b.disabled && /^Send /.test(b.textContent.trim()); });
  if (!can) return false;
  await T.t.page.click('#sendBtn');
  await T.t.page.waitForTimeout(300);
  await idle(T, 60000);
  return true;
}
// A box as the phone holds it now (memory), and as stored (IndexedDB).
const box = (T, id) => ev(T, `JSON.stringify(S.boxes.get(${JSON.stringify(id)}) || null)`).then(JSON.parse);
const boxes = T => ev(T, 'JSON.stringify([...S.boxes.values()])').then(JSON.parse);
const view = (T, id) => ev(T, `(b => b ? viewStatus(b) : '')(S.boxes.get(${JSON.stringify(id)}))`);
const stored = (T, store) => T.t.page.evaluate(store => new Promise((res, rej) => {
  const r = indexedDB.open('intake', 1);
  r.onsuccess = () => { const d = r.result, q = d.transaction(store, 'readonly').objectStore(store).getAll(); q.onsuccess = () => { d.close(); res(q.result.map(x => { const o = Object.assign({}, x); if (o.blob) o.blob = o.blob.size; return o; })); }; q.onerror = () => { d.close(); rej(q.error); }; };
  r.onerror = () => rej(r.error);
}), store);
const cardText = (T, id) => ev(T, `((b => { if (b && S.day !== b.day) S.day = b.day; })(S.boxes.get(${JSON.stringify(id)})), S.expanded.add(${JSON.stringify(id)}), render(), (document.querySelector('[data-id="${id}"]') || {}).textContent || '')`).then(s => s.replace(/\s+/g, ' '));
// The operator taps a button (data-act) on a box's opened card; a confirm() is answered `answer`.
async function tap(T, id, act, { answer = true, row } = {}) {
  await cardText(T, id);
  if (answer !== null) T.t.page.once('dialog', d => (answer ? d.accept() : d.dismiss()).catch(() => {}));
  await T.t.page.click(`[data-id="${id}"] [data-act="${act}"]${row ? `[data-row="${row}"]` : ''}`, { timeout: 5000 });
  await T.t.page.waitForTimeout(300); await idle(T, 60000);
}
// The operator types into a field of a box's opened card (cu customer, tr tracking, wt weight, sh shipper, co contents, no note).
async function edit(T, id, field, value) {
  await cardText(T, id);
  const sel = `[id="${field}-${id}"]`;
  await T.t.page.fill(sel, value); await T.t.page.press(sel, 'Tab');
  await T.t.page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });   // (a tap outside the card)
  await T.t.page.waitForTimeout(600);
}
// The sheet: a row's A–H as shown, its links (Drive ids in AV–BJ), its box code; rows whose A–G hold a customer.
const linksAt = (sh, r) => Array.from({ length: 15 }, (_, i) => String(sh.get(r, 48 + i) || '')).filter(f => f.startsWith('=')).map(f => (f.match(/\/d\/([\w-]+)/) || [])[1]);
const rowsOf = (sh, customer) => sh.findRows(row => row[0] === String(customer).toUpperCase());
const ops = (T, re, from = 0) => T.ctl.bodies.slice(from).filter(b => re.test(b.op));
const mark = T => T.ctl.bodies.length;
const pageErrors = T => G.pageErrors(T.t);
const report = (name, ok, why) => L.report(name, ok, why);
module.exports = { G, L, G2, G6, MAIN, REPO, world, open, load, setClock, idle, ev, shoot, send, box, boxes, view, stored, cardText, tap, edit, linksAt, rowsOf, ops, mark, pageErrors, report, appHtml, hooked, handler, src, v10src };
