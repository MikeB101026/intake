// Test harness for the intake app: serves a copy of the repo with one debug hook (window.__ev = direct eval inside the
// app's private scope), a fake camera (Chromium fake media device), and a fake backend (page.route) the test can steer.
const { chromium } = require('playwright');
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
  return new Promise(res => srv.listen(port, '127.0.0.1', () => res(srv)));
}
// backend(op, body, log) -> reply object (or a Promise of one); default: a calm backend that sorts every photo as 'inside'.
// port: pick a different one per test file if tests run at the same time (each port gets its own site copy).
async function start({ repo = process.env.REPO || require('path').resolve(__dirname, '..'), port = 18790 + Math.floor(Math.random() * 1000), backend, linked = true, fakeCam = true } = {}) {
  const SITE = path.join(__dirname, 'site-' + port);
  build(repo, SITE);
  const srv = await serve(port, SITE);
  const args = fakeCam ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] : [];
  const browser = await chromium.launch({ args, executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, permissions: ['camera'] });
  const page = await ctx.newPage();
  const errs = [], calls = [];
  const fake = { tab: 'MAIN LOG (MBS)', rows: { 'MAIN LOG (MBS)': [], MARC: [] }, jobs: [], printSeen: 0 };
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  if (linked) await page.addInitScript(() => { localStorage.setItem('backendUrl', 'https://backend.test/exec'); localStorage.setItem('backendToken', 'tok'); });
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
  return { page, ctx, browser, ev, errs, calls, close: async () => { await browser.close(); srv.close(); fs.rmSync(SITE, { recursive: true, force: true }); } };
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
function defaultReply(body, fake) {
  const tab = body.token && String(body.token).startsWith('dev_') ? 'MARC' : fake.tab;
  switch (body.op) {
    case 'ping': return { ok: true, v: 10, nextRow: 10 + fake.rows[tab].length, tab, mainTab: 'MAIN LOG (MBS)', tabs: true, logs: ['MAIN LOG (MBS)', 'MARC'] };
    case 'tabs': return { tabs: tab === 'MAIN LOG (MBS)' ? ['MAIN LOG (MBS)', 'MARC'] : ['MARC'], tab, mainTab: 'MAIN LOG (MBS)' };
    case 'setTab': fake.tab = body.tab === 'MARC' ? 'MARC' : 'MAIN LOG (MBS)'; return { ok: true, tab: fake.tab };
    case 'dupes': {
      const hits = {}, info = {};
      Object.keys(fake.rows).forEach(t => fake.rows[t].forEach((r, i) => (body.trackings || []).forEach(x => {
        const key = trackingKey(x);
        if (key && trackingKey(r.cells[1]) === key) {
          hits[x] = i + 10; info[x] = { tab: t, row: i + 10, name: r.cells[0], day: r.day };
        }
      })));
      return { hits, info };
    }
    case 'claude': {
      const p = body.prompt || '';
      if (/Decide "kind"/.test(p)) return { text: '{"kind":"inside","trk4":"","box":null}' };
      return { text: '{}' };
    }
    case 'warm': return { ok: true };
    case 'watch': return { names: [] };
    case 'dayRows': {
      // MARC can contain a late separator for the requested day; continue across it to collect the original block too.
      const rows = fake.rows[tab], matches = tab === 'MARC'
        ? rows.filter(r => (r.separatorDay || r.day) === body.day && !r.separator)
        : rows.filter(r => r.day === body.day);
      return { rows: matches, tab, from: 10 };
    }
    case 'append': {
      const trackings = (body.rows || []).map(r => String(r.cells[1] || ''));
      const d = defaultReply({ op: 'dupes', trackings, token: body.token }, fake);
      if (Object.keys(d.hits).length) {
        const other = Object.keys(d.info).some(x => d.info[x].tab !== tab);
        const reply = { dupes: d.hits, dupeInfo: d.info, placed: [], tab };
        if (body.checkDupes && ((+body.cv || 0) >= 38 || !other)) return reply;
        return Object.assign({ error: duplicateError(d.info, 'Not sent.') }, reply);
      }
      const placed = (body.rows || []).map(r => { fake.rows[tab].push(r); return { id: r.id, row: 9 + fake.rows[tab].length }; });
      return { placed, tab, nextRow: 10 + fake.rows[tab].length };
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
module.exports = { start };
