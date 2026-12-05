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
  const fake = { tab: 'MAIN LOG (MBS)', rows: { 'MAIN LOG (MBS)': [], MARC: [] }, jobs: [] };
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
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
function defaultReply(body, fake) {
  const tab = body.token && String(body.token).startsWith('dev_') ? 'MARC' : fake.tab;
  switch (body.op) {
    case 'ping': return { ok: true, v: 10, nextRow: 10 + fake.rows[tab].length, tab, mainTab: 'MAIN LOG (MBS)', tabs: true, logs: ['MAIN LOG (MBS)', 'MARC'] };
    case 'tabs': return { tabs: tab === 'MAIN LOG (MBS)' ? ['MAIN LOG (MBS)', 'MARC'] : ['MARC'], tab, mainTab: 'MAIN LOG (MBS)' };
    case 'setTab': fake.tab = body.tab === 'MARC' ? 'MARC' : 'MAIN LOG (MBS)'; return { ok: true, tab: fake.tab };
    case 'dupes': {
      const hits = {}, info = {};
      Object.keys(fake.rows).forEach(t => fake.rows[t].forEach((r, i) => (body.trackings || []).forEach(x => {
        if (String(r.cells[1]).replace(/[^a-z0-9]/ig, '').toUpperCase() === String(x).replace(/[^a-z0-9]/ig, '').toUpperCase()) {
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
    case 'dayRows': return { rows: fake.rows[tab].filter(r => r.day === body.day), tab };
    case 'append': {
      const trackings = (body.rows || []).map(r => String(r.cells[1] || ''));
      const d = defaultReply({ op: 'dupes', trackings, token: body.token }, fake);
      if (Object.keys(d.hits).length) return { dupes: d.hits, dupeInfo: d.info, placed: [], tab };
      const placed = (body.rows || []).map(r => { fake.rows[tab].push(r); return { id: r.id, row: 9 + fake.rows[tab].length }; });
      return { placed, tab, nextRow: 10 + fake.rows[tab].length };
    }
    case 'printAdd': {
      const job = { id: 'fake-label-' + (fake.jobs.length + 1), name: body.name, piece: body.piece || '1 / 1', copies: body.copies || 1, tag: tab === 'MARC' ? 'MRK' : 'MBS' };
      fake.jobs.push(job); return { ok: true, id: job.id, waiting: fake.jobs.length, printerOnline: false };
    }
    case 'printPeek': return body.token ? { n: fake.jobs.length } : { error: 'Wrong access code.' };
    case 'printTake': return body.token ? { jobs: fake.jobs.splice(0) } : { error: 'Wrong access code.' };
    case 'printWait': return body.token ? { jobs: [] } : { error: 'Wrong access code.' };
    case 'printDone': return { ok: true };
    default: return { ok: true };
  }
}
module.exports = { start };
