// Owner, Dec 8 2026: "make a button that shows the user the old v39 version before today's update", for real work.
// Settings → "Open old version (v39)" opens v39's own copy (v39/, tools/make_v39_copy.py) on the same phone; backend v11.
//  1) A v40 phone with one box not in the sheet yet: the first tap names it and stays; the second opens the old version.
//  2) The copy: a bar says OLD VERSION with a link back; it is set up with the current app's address and access code; it
//     shows none of v40's boxes (its own list), and while it works the current app's box and settings stay as they were.
//  3) A box in the old version goes to the real sheet (backend v11) at its row, as on a phone still on v39.
//  4) "Back to the new version" opens the current app again with its box as before; no page errors anywhere.
const R = require('./lib_loop_oldphones.js');
const NAME = 'v40_old_copy_phone';
// The current app's own storage, raw: its IndexedDB box record and every setting that isn't the copy's.
const mine = P => P.t.page.evaluate(async () => {
  const d = await new Promise((res, rej) => { const r = indexedDB.open('intake', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const b = await new Promise(res => { const q = d.transaction('boxes').objectStore('boxes').get('newboxaaaa'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
  d.close();
  const ls = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k.startsWith('intake-v39:') && !k.startsWith('pace:')) ls[k] = localStorage.getItem(k); }
  return JSON.stringify({ b, ls });
});
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    W = R.world({ v: 11 });
    const P = await R.phone(W, { app: 'v40' });
    const page = P.t.page;
    await page.route('https://script.google.com/**', r => r.abort());   // never the real backend
    await R.seed(P, [R.ready({ id: 'newboxaaaa', seq: 1, row: { customer: 'NEW APP', tracking: 'DELIVERED BY ALPHA', weight: '3', contents: 'A (1 TOTAL)' } })]);
    const before = await R.box(P, 'newboxaaaa');
    if (!before || before.row) throw new Error('setup: ' + JSON.stringify(before));
    await page.evaluate(() => localStorage.setItem('intake-v39:autoSend', '0'));   // the old version sends by tap here

    // 1) the first tap names the box that waits here; the second opens the old version
    await page.click('#gearBtn');
    await page.click('#oldBtn'); await page.waitForTimeout(300);
    const msg = (await page.textContent('#oldMsg')).trim();
    if (!/^1 box on this phone isn’t in the sheet yet\. It stays here, and the old version can’t see it\. Tap again/.test(msg) || /\/v39\//.test(page.url()))
      fail(`first tap: "${msg}" at ${page.url()} (want the box named, still in the new version)`);
    await Promise.all([page.waitForURL(/\/v39\/$/, { timeout: 10000 }), page.click('#oldBtn')]);
    P.app = 'v39';
    await page.waitForFunction(() => typeof window.__ev === 'function');
    await page.waitForTimeout(900); await R.idle(P);
    const kept = await mine(P);

    // 2) the old version: its bar, set up, its own list
    const st = JSON.parse(await P.t.ev(`JSON.stringify({ bar: (document.querySelector('#oldVersionBar') || {}).textContent || '', back: (document.querySelector('#oldVersionBar a') || {}).href || '',
      url: S.cfg.url, tok: S.cfg.token === 'tok', boxes: allBoxes().filter(b => b.photos.length).map(b => b.id), title: document.title })`));
    const origin = new URL(page.url()).origin + '/';
    if (!/^OLD VERSION \(v39\)/.test(st.bar) || st.back !== origin || !/^OLD v39/.test(st.title)) fail(`old version's bar ${JSON.stringify([st.bar, st.back, st.title])} (want OLD VERSION and a link to ${origin})`);
    if (st.url !== 'https://backend.test/exec' || !st.tok) fail(`old version not set up with the current app's address and code: ${JSON.stringify([st.url, st.tok])}`);
    if (st.boxes.length) fail(`old version shows boxes ${JSON.stringify(st.boxes)} (want its own empty list)`);

    // 3) a box in the old version goes to the real sheet
    await R.seed(P, [R.ready({ id: 'oldboxbbbb', seq: 1, row: { customer: 'OLD APP', tracking: 'DELIVERED BY BRAVO', weight: '5', contents: 'B (1 TOTAL)' } })], undefined, 'intake-v39');
    await R.tapCard(P, 'oldboxbbbb', 'send1'); await R.idle(P);
    const rows = R.rowsOfCustomer(W.sh, 'OLD APP'), ob = await R.box(P, 'oldboxbbbb');
    if (rows.length !== 1 || ob.row !== rows[0]) fail(`old version's box: sheet rows ${JSON.stringify(rows)}, the phone has it at row ${ob.row}`);
    const after = await mine(P);
    if (after !== kept) fail(`the current app's box or settings changed while the old version worked: ${kept} -> ${after}`);

    // 4) back to the new version
    await Promise.all([page.waitForURL(u => new URL(u).pathname === '/', { timeout: 10000 }), page.click('#oldVersionBar a')]);
    P.app = 'v40';
    await page.waitForFunction(() => typeof window.__ev === 'function');
    await R.L.waitFor(P.t, 'S.ready', 15000); await R.idle(P);
    const back = await R.box(P, 'newboxaaaa');
    if (!back || back.row || back.c !== 'NEW APP' || back.photos !== before.photos) fail(`the new version's box after coming back: ${JSON.stringify(back)}`);
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
    if (R.pageErrors(P).length) fail('page errors ' + JSON.stringify(R.pageErrors(P)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (W) await W.close().catch(() => {}); }
  R.report(NAME, ok, why);
})();
