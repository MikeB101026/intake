// Test harness for the intake app: serves a copy of the repo with one debug hook (window.__ev = direct eval inside the
// app's private scope), a fake camera (Chromium fake media device), and a fake backend (page.route) the test can steer.
const { chromium } = require('playwright');
const { auditFakeSheet } = require('./lib_sheet_audit.js');
const fs = require('fs'), path = require('path'), http = require('http');
function build(repo, SITE) {
  fs.rmSync(SITE, { recursive: true, force: true }); fs.mkdirSync(SITE, { recursive: true });
  for (const f of ['index.html', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(path.join(repo, f), path.join(SITE, f));
  let html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8').split(String.fromCharCode(13)).join('');
  const end = html.lastIndexOf('})();\n</script>');
  if (end < 0) throw new Error('could not find the end of the app script');
  html = html.slice(0, end) + 'window.__ev = s => eval(s);\n' + html.slice(end);
  html = html.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject('no sw in tests')");   // no SW cache in tests
  fs.writeFileSync(path.join(SITE, 'index.html'), html);
}
function serve(port, SITE) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((q, r) => {
    const f = path.join(SITE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html');
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); } });
  });
  return new Promise((res, rej) => { srv.once('error', rej); srv.listen(port, '127.0.0.1', () => res(srv)); });
}
// backend(op, body, log) -> reply object (or a Promise of one); default: a calm backend that sorts every photo as 'inside'.
// port: pick a different one per test file if tests run at the same time (each port gets its own site copy).
// token: the access code the linked app uses ('tok' = the main log; a dev_… code = a linked device on the MARC log).
// The default backend's sheet is returned as `fake` (fake.rows[tab]: row n is fake.rows[tab][n - 10]; see defaultReply).
// askPieces: the piece count asked as a box starts (Settings → FEATURES, on for workers) — off in tests unless asked for
// here or turned on in the page (only a phone that never had it set: a test's own choice stays across reloads); null:
// left as a new phone has it (unset: on).
async function start({ repo = process.env.REPO || require('path').resolve(__dirname, '..'), port = 18790 + Math.floor(Math.random() * 1000), backend, linked = true, fakeCam = true, token = 'tok', askPieces = false } = {}) {
  // A port another run is using (the same test in another copy of the repo) is not an error: a free one is taken.
  let SITE, srv;
  for (let tries = 0; ; tries++) {
    SITE = path.join(__dirname, 'site-' + port);
    // Reserve the port before touching its site directory. A parallel test may be serving that directory.
    try { srv = await serve(port, SITE); break; } catch (e) {
      if (e.code !== 'EADDRINUSE' || tries >= 20) throw e;
      port = 18790 + Math.floor(Math.random() * 1000);
    }
  }
  try { build(repo, SITE); }
  catch (e) { srv.close(); fs.rmSync(SITE, { recursive: true, force: true }); throw e; }
  const args = fakeCam ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] : [];
  const browser = await chromium.launch({ args, executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, permissions: ['camera'] });
  if (askPieces !== null) await ctx.addInitScript(on => { try { if (localStorage.getItem('askPieces') === null) localStorage.setItem('askPieces', on ? '1' : '0'); } catch (e) {} }, askPieces);
  const page = await ctx.newPage();
  const errs = [], calls = [];
  const fake = { tab: 'MAIN LOG (MBS)', rows: { 'MAIN LOG (MBS)': [], MARC: [] }, jobs: [], printSeen: 0 };
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  if (linked) await page.addInitScript(tk => { localStorage.setItem('backendUrl', 'https://backend.test/exec'); localStorage.setItem('backendToken', tk); }, token);
  await page.route('https://backend.test/**', async route => {
    let body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
    calls.push({ op: body.op, prompt: (body.prompt || '').slice(0, 60), images: (body.images || []).length });
    let reply;
    try { reply = backend ? await backend(body.op, body, calls) : null; } catch (e) { return route.abort(); }
    if (reply === 'ABORT') return route.abort();
    if (reply == null) reply = defaultReply(body, fake);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) });
  });
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__ev === 'function');
  const ev = s => page.evaluate(s2 => window.__ev(s2), s);
  return { page, ctx, browser, ev, errs, calls, fake, close: async () => { await browser.close(); srv.close(); fs.rmSync(SITE, { recursive: true, force: true }); } };
}
function trackingKey(value) {
  const text = String(value == null ? '' : value).trim().toUpperCase();
  const alnum = s => String(s).replace(/[^a-z0-9]/ig, '').toUpperCase();
  if (!/\d{4}/.test(text)) return '';
  if (/^(DELIVERED BY|PICK ?UP BY|PICKED UP)/.test(text)) {
    const m = text.match(/\b(?:BOL|PRO|PROBILL|BILL OF LADING)\b\s*(?:#|NO\.?|NUMBER)?\s*:?\s*([A-Z0-9][A-Z0-9-]*)\s*$/) || text.match(/\(([^()]*)\)\s*$/);
    const freight = m ? alnum(m[1].replace(/\b(PROBILL|PRO|BOL|BILL OF LADING|REF|NO|NUMBER)\b/g, '')) : '';
    return freight.length >= 4 ? 'F' + freight : '';
  }
  let key = alnum(text);
  if (/^96\d{32}$/.test(key)) key = key.slice(-12);
  else if (/^96\d{20}$/.test(key)) key = key.slice(-15);
  else if (/^420\d{27}$/.test(key) || /^420\d{31}$/.test(key)) key = key.slice(-22);
  return key.length >= 8 ? key : '';
}
function duplicateError(info, what) {
  const month = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  return Object.keys(info).map(track => {
    const i = info[track], name = String(i.name || '').toUpperCase();
    const tab = i.tab === 'MAIN LOG (MBS)' ? i.tab : i.tab + '’S LOG';
    const day = /^\d{4}-\d{2}-\d{2}$/.test(i.day || '') ? `${+i.day.slice(8)} ${month[+i.day.slice(5, 7) - 1]} ${i.day.slice(0, 4)}` : String(i.day || '');
    return `ALREADY LOGGED in ${tab}, row ${i.row}${name ? ` (${name}${day ? ', ' + day : ''})` : ''}: ${track}`;
  }).join('; ') + `. ${what} Check the tracking number.`;
}
function hasAccess(token) { return token === 'tok' || /^dev_[0-9a-f]{12}_[0-9a-f]{64}$/i.test(String(token || '')); }
// The default backend's sheet, as Code.gs keeps it: fake.rows[tab][i] is sheet row i + 10 — a box row {cells: A–G, day:
// its column H} or a day's separator row {separator: true, day} (A empty, the date in B and H). Code.gs dayOf_/'d mmm yyyy'.
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shownDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? `${+d.slice(8)} ${MONS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '';
const sepRow = day => ({ separator: true, day, cells: ['', shownDay(day), '', '', '', '', ''] });
// Each row's day as Code.gs dayRows_/dupesAll_ read it: the main log by its column H; another person's log (MARC: rows
// typed there by hand have one date pre-filled in H) by the separator above the row, H only when there is none.
function rowDays(fake, tab) {
  let sep = '';
  return fake.rows[tab].map(r => { if (r.separator) { sep = r.day; return null; } return tab === 'MAIN LOG (MBS)' ? r.day : (sep || r.day); });
}
function defaultReply(body, fake) {
  const tab = body.token && String(body.token).startsWith('dev_') ? 'MARC' : fake.tab;
  return auditFakeSheet(fake, body, tab, () => Object.entries(fake.rows).flatMap(
    ([name, rows]) => rows.flatMap((row, i) => row ? [[name, i + 10, row]] : [])), () => fakeReply(body, fake, tab));
}
function fakeReply(body, fake, tab) {
  switch (body.op) {
    case 'ping': return { ok: true, v: 10, nextRow: 10 + fake.rows[tab].length, tab, mainTab: 'MAIN LOG (MBS)', tabs: true, logs: ['MAIN LOG (MBS)', 'MARC'] };
    case 'tabs': return { tabs: tab === 'MAIN LOG (MBS)' ? ['MAIN LOG (MBS)', 'MARC'] : ['MARC'], tab, mainTab: 'MAIN LOG (MBS)' };
    case 'setTab': fake.tab = body.tab === 'MARC' ? 'MARC' : 'MAIN LOG (MBS)'; return { ok: true, tab: fake.tab };
    case 'dupes': {                                 // Code.gs dupesAll_: every log, the device's own tab last so its hit wins
      const hits = {}, info = {};
      Object.keys(fake.rows).filter(t => t !== tab).concat([tab]).forEach(t => { const days = rowDays(fake, t); fake.rows[t].forEach((r, i) => !r.separator && (body.trackings || []).forEach(x => {
        const key = trackingKey(x);
        if (key && trackingKey(r.cells[1]) === key) {
          hits[x] = i + 10; info[x] = { tab: t, row: i + 10, name: r.cells[0], day: days[i] };
        }
      })); });
      return { hits, info };
    }
    case 'claude': {
      const p = body.prompt || '';
      if (/Decide "kind"/.test(p)) return { text: '{"kind":"inside","trk4":"","box":null}' };
      return { text: '{}' };
    }
    case 'warm': return { ok: true };
    case 'watch': return { names: [] };
    case 'dayRows': {                              // Code.gs dayRows_: {row, cells: A–H as shown, pics} of the day's rows
      const days = rowDays(fake, tab);
      const rows = fake.rows[tab].map((r, i) => ({ r, i })).filter(({ r, i }) => !r.separator && days[i] === body.day)
        .map(({ r, i }) => ({ row: i + 10, cells: [...r.cells.slice(0, 7).map(v => String(v == null ? '' : v)), shownDay(r.day)], pics: (r.pics || []).slice() }));
      return { rows, tab, from: 10 };
    }
    case 'append': {
      const trackings = (body.rows || []).map(r => String(r.cells[1] || ''));
      const d = fakeReply({ op: 'dupes', trackings }, fake, tab);
      if (Object.keys(d.hits).length) {
        const other = Object.keys(d.info).some(x => d.info[x].tab !== tab);
        const reply = { dupes: d.hits, dupeInfo: d.info, placed: [], tab };
        if (body.checkDupes && ((+body.cv || 0) >= 38 || !other)) return reply;
        return Object.assign({ error: duplicateError(d.info, 'Not sent.') }, reply);
      }
      // Another person's log (MARC) gets a day's separator above a newer day's rows, and one for an older day's box with
      // the newer day's separator again after it (Code.gs appendRows_). The main log's separators are not modelled.
      const marc = tab !== 'MAIN LOG (MBS)', placed = [];
      let sep = marc ? [...fake.rows[tab]].reverse().find(r => r.separator) : null;
      for (const day of [...new Set((body.rows || []).map(r => r.day))].sort()) {
        const newer = marc && sep && day < sep.day ? sep.day : null;
        if (marc && (!sep || day > sep.day || newer)) fake.rows[tab].push(sep = sepRow(day));
        (body.rows || []).filter(r => r.day === day).forEach(r => { fake.rows[tab].push(r); placed.push({ id: r.id, row: 9 + fake.rows[tab].length }); });
        if (newer) fake.rows[tab].push(sep = sepRow(newer));
      }
      return { placed, tab, nextRow: 10 + fake.rows[tab].length };
    }
    case 'photos': {                               // live v10 savePhotos_: the first 15, AV–BJ rewritten with them, {links}
      const r = fake.rows[tab][+body.row - 10], photos = (body.photos || []).slice(0, 15);
      const an = v => String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (r && (r.separator || an(r.cells[1]) !== an(body.expectTracking))) return { error: 'Sheet row ' + body.row + ' no longer holds this box.' };
      if (!photos.length) return { links: [] };
      fake.files = fake.files || 0;
      const links = photos.map(p => ({ label: p.label, url: `https://drive.google.com/file/d/H${String(++fake.files).padStart(5, '0')}xxxxxxxxxxxxxxxxxxxx/view` }));
      if (r) r.pics = links.map(l => ({ id: l.url.split('/d/')[1].split('/')[0], label: l.label }));   // (a row the test didn't put in the sheet: links only)
      return { links };
    }
    case 'printAdd': {
      if (!hasAccess(body.token)) return { error: 'Wrong access code.' };
      const job = { id: 'fake-label-' + (fake.jobs.length + 1), name: body.name, piece: body.piece || '1 / 1', copies: body.copies || 1, tag: tab === 'MARC' ? 'MRK' : 'MBS' };
      fake.jobs.push(job); return { ok: true, id: job.id, waiting: fake.jobs.length, printerOnline: Date.now() - fake.printSeen < 60000 };
    }
    case 'printPeek': if (hasAccess(body.token)) fake.printSeen = Date.now(); return { n: fake.jobs.length };
    case 'printTake': if (!hasAccess(body.token)) return { error: 'Wrong access code.' }; fake.printSeen = Date.now(); return { jobs: fake.jobs.splice(0) };
    case 'printWait': if (!hasAccess(body.token)) return { error: 'Wrong access code.' }; fake.printSeen = Date.now(); return { jobs: [] };
    case 'printDone': return hasAccess(body.token) ? { ok: true } : { error: 'Wrong access code.' };
    default: return { ok: true };
  }
}
module.exports = { start, sepRow, shownDay, trackingKey };
