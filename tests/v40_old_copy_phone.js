// Owner, Dec 8 2026: "make a button that shows the user the old v39 version before today's update", for real work.
// Settings → "Open old version (v39)" opens v39's own copy (v39/, tools/make_v39_copy.py) on the same phone; backend v11.
//  1) A v40 phone with one box not in the sheet yet and one in the sheet whose photos wait to be saved (no signal: they
//     wait up to an hour): while photos are on their way (into the phone, into a card or to Drive), labels go to the
//     printer or a box's row is fixed it refuses; the first tap names both boxes (red), and the button says "Tap
//     again…"; the second opens the old version in place of the new one (no step back into it).
//  2) The copy: its bar (OLD VERSION, "Back to the new version") is the first row of its sticky header; it is set up with
//     the current app's address, access code and settings (auto-send off here); installing it installs the current app;
//     it shows none of v40's boxes (its own list), and while it works the current app's box and settings stay as they
//     were before it opened.
//  3) A box in the old version goes to the real sheet (backend v11) at its row, as on a phone still on v39.
//  4) Back: never while it sends; a box of the old version not in the sheet yet is named first; another box than the one
//     named (as many) is named again, and so is one after the message went (10 s); then the second tap opens the current
//     app again (no step back) with its box as before, and its Settings say the old version keeps photos here.
//     No page errors anywhere.
const R = require('./lib_loop_oldphones.js');
const NAME = 'v40_old_copy_phone';
// The current app's own storage, raw: its IndexedDB box record and every setting that isn't the copy's.
const mine = P => P.t.page.evaluate(async () => {
  const d = await new Promise((res, rej) => { const r = indexedDB.open('intake', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const b = await new Promise(res => { const q = d.transaction('boxes').objectStore('boxes').get('newboxaaaa'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
  d.close();
  const ls = {};
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).sort();   // (in order: the browser's own order changes as keys come and go)
  for (const k of keys) if (!k.startsWith('intake-v39:') && !k.startsWith('pace:')) ls[k] = localStorage.getItem(k);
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
    // a box in the sheet (its row has its code) whose photos didn't save yet: they wait (Drive busy, or no signal)
    const wait = R.sentBox({ id: 'newboxwait', seq: 2, tab: R.MAIN, linkError: 'Drive is busy', linkErrAt: Date.now(), linkFails: 1, linkRefused: true,
      row: { customer: 'WAIT PHOTOS', tracking: 'DELIVERED BY CHARLIE', weight: '4', shipper: 'UPS', contents: 'C (1 TOTAL)' } });
    const put = W.call({ op: 'append', cv: 40, rows: [{ id: wait.id, day: wait.day, cells: wait.sentCells.slice(0, 7) }] });
    if (!put.placed || put.placed.length !== 1) throw new Error('setup: the waiting box\'s row: ' + JSON.stringify(put));
    wait.sheetRow = put.placed[0].row;
    await R.seed(P, [R.ready({ id: 'newboxaaaa', seq: 1, row: { customer: 'NEW APP', tracking: 'DELIVERED BY ALPHA', weight: '3', contents: 'A (1 TOTAL)' } }), wait]);
    const before = await R.box(P, 'newboxaaaa'), w0 = await R.box(P, 'newboxwait');
    if (!before || before.row || !w0 || !w0.row || w0.linked) throw new Error('setup: ' + JSON.stringify([before, w0]));

    // 1) photos on their way: no; then the first tap names both boxes that wait here; the second opens the old version
    await page.click('#gearBtn');
    for (const [on, off, want] of [['S.printing.add("newboxaaaa")', 'S.printing.delete("newboxaaaa")', 'Still sending labels to the printer: open it when that is done.'],
      ['PHONE.saving.set("newboxaaaa", 1)', 'PHONE.saving.delete("newboxaaaa")', 'Still sending or saving photos: open it when that is done.'],   // (photos into its card)
      ['rowActions.add("newboxwait")', 'rowActions.delete("newboxwait")', 'Still fixing a box’s row in the sheet: open it when that is done.']]) {   // (Not this box, Attach…)
      await P.t.ev(`${on}, 1`);
      await page.click('#oldBtn'); await page.waitForTimeout(300);
      const m = (await page.textContent('#oldMsg')).trim();
      await P.t.ev(`${off}, 1`);
      if (m !== want || /\/v39\//.test(page.url())) fail(`${on}: "${m}" at ${page.url()} (want "${want}")`);
    }
    await P.t.ev('LINK.cur = "newboxwait", 1');               // (a photo save on its way: runLinks marks it so)
    await page.click('#oldBtn'); await page.waitForTimeout(300);
    let msg = (await page.textContent('#oldMsg')).trim();
    if (msg !== 'Still sending a hold or photos: open it when that is done.' || /\/v39\//.test(page.url())) fail(`photos on their way: "${msg}" at ${page.url()}`);
    await P.t.ev('LINK.cur = null, 1');
    await page.click('#oldBtn'); await page.waitForTimeout(300);
    msg = (await page.textContent('#oldMsg')).trim();
    const look = await page.evaluate(() => ({ cls: document.querySelector('#oldMsg').className, btn: document.querySelector('#oldBtn').textContent.trim() }));
    if (msg !== '2 boxes on this phone still have something to send, update, check, hold or photos to save. They stay here, and the old version can’t see them. Tap again to open it anyway.'
      || look.cls !== 'err' || look.btn !== 'Tap again to open old version' || /\/v39\//.test(page.url()))
      fail(`first tap: "${msg}" ${JSON.stringify(look)} at ${page.url()} (want both boxes named in red, the button "Tap again…", still in the new version)`);
    const kept = await mine(P), hist = await page.evaluate(() => history.length);   // (before the old version runs)
    await Promise.all([page.waitForURL(/\/v39\/$/, { timeout: 10000 }), page.click('#oldBtn')]);
    P.app = 'v39';
    await page.waitForFunction(() => typeof window.__ev === 'function');
    await page.waitForTimeout(900); await R.idle(P);
    if (await page.evaluate(() => history.length) !== hist) fail(`opening the old version added a step back (history ${hist} -> ${await page.evaluate(() => history.length)})`);

    // 2) the old version: its bar in the sticky header, set up with the current app's settings, its own list
    const st = JSON.parse(await P.t.ev(`JSON.stringify({ bar: (document.querySelector('#oldVersionBar') || {}).textContent || '', back: !!document.querySelector('#oldVersionBar button#oldBack'),
      inTop: (document.querySelector('header.top') || {}).firstElementChild === document.querySelector('#oldVersionBar'), sticky: getComputedStyle(document.querySelector('header.top')).position,
      manifest: (document.querySelector('link[rel=manifest]') || {}).href || '', autoSend: S.autoSend, ownAutoSend: window.localStorage.getItem('intake-v39:autoSend'),
      url: S.cfg.url, tok: S.cfg.token === 'tok', boxes: allBoxes().filter(b => b.photos.length).map(b => b.id), title: document.title })`));
    const origin = new URL(page.url()).origin + '/';
    if (!/^OLD VERSION \(v39\)/.test(st.bar) || !st.back || !st.inTop || st.sticky !== 'sticky' || !/^OLD v39/.test(st.title))
      fail(`old version's bar ${JSON.stringify([st.bar, st.back, st.inTop, st.sticky, st.title])} (want OLD VERSION with a Back button, the first row of the sticky header)`);
    if (st.manifest !== origin + 'manifest.webmanifest') fail(`old version's manifest ${st.manifest} (want the current app's, ${origin}manifest.webmanifest)`);
    if (st.url !== 'https://backend.test/exec' || !st.tok) fail(`old version not set up with the current app's address and code: ${JSON.stringify([st.url, st.tok])}`);
    if (st.autoSend !== false || st.ownAutoSend !== null) fail(`old version's auto-send ${st.autoSend} (own setting ${st.ownAutoSend}): want the current app's (off), read, not copied`);
    if (st.boxes.length) fail(`old version shows boxes ${JSON.stringify(st.boxes)} (want its own empty list)`);

    // 3) a box in the old version goes to the real sheet (another waits there)
    await R.seed(P, [R.ready({ id: 'oldboxbbbb', seq: 1, row: { customer: 'OLD APP', tracking: 'DELIVERED BY BRAVO', weight: '5', contents: 'B (1 TOTAL)' } }),
      R.ready({ id: 'oldboxcccc', seq: 2, row: { customer: 'OLD WAITS', tracking: 'DELIVERED BY DELTA', weight: '6', contents: 'D (1 TOTAL)' } })], undefined, 'intake-v39');
    await R.tapCard(P, 'oldboxbbbb', 'send1'); await R.idle(P);
    const rows = R.rowsOfCustomer(W.sh, 'OLD APP'), ob = await R.box(P, 'oldboxbbbb');
    if (rows.length !== 1 || ob.row !== rows[0] || !ob.linked) fail(`old version's box: sheet rows ${JSON.stringify(rows)}, the phone has it at row ${ob.row} (photos saved: ${ob.linked})`);
    if (R.rowsOfCustomer(W.sh, 'OLD WAITS').length) fail('the old version sent the box that waits for a tap');
    const after = await mine(P);
    if (after !== kept) fail(`the current app's box or settings changed while the old version worked: ${kept} -> ${after}`);

    // 4) back to the new version: never while it sends; the box that waits is named first
    const backMsg = () => page.evaluate(() => { const m = document.querySelector('#oldBackMsg'); return !m ? '(not in the old version)' : m.hidden ? '' : m.textContent.trim(); });
    // a gallery photo still on its way into the phone (held in scaleTo; then refused, so nothing is added): Back waits
    await P.t.ev("(window.__hold = new Promise((ok, no) => { window.__drop = no; }), (s => { window.__scale = s; scaleTo = async (...a) => { await window.__hold; return s(...a); }; })(scaleTo), 1)");
    await page.setInputFiles('#pickAll', { name: 'held.jpg', mimeType: 'image/jpeg', buffer: await R.L.jpeg(page, 'A') });
    await page.waitForTimeout(300);
    await page.click('#oldBack'); await page.waitForTimeout(300);
    let bm = await backMsg();
    if (bm !== 'Still saving photos: go back when that is done.' || !/\/v39\/$/.test(page.url())) fail(`Back while a photo is saved: "${bm}" at ${page.url()}`);
    await P.t.ev("(window.__drop(new Error('test: dropped')), scaleTo = window.__scale, 1)");
    await R.L.waitFor(P.t, 'oldSaves === 0', 5000);
    await P.t.ev('S.busy = true, 1');
    await page.click('#oldBack'); await page.waitForTimeout(300);
    bm = await backMsg();
    if (bm !== 'Still sending, reading or saving photos: go back when that is done.' || !/\/v39\/$/.test(page.url())) fail(`Back while sending: "${bm}" at ${page.url()}`);
    await P.t.ev('S.busy = false, 1');
    await page.click('#oldBack'); await page.waitForTimeout(300);
    bm = await backMsg();
    const one = '1 box in the old version isn’t in the sheet yet. It stays here; the new version can’t see it. Tap again to go back anyway.';
    if (bm !== one || !/\/v39\/$/.test(page.url())) fail(`Back, first tap: "${bm}" at ${page.url()} (want the waiting box named, still in the old version)`);
    // the box named goes to the sheet and a sent one is changed (not updated yet): one box again, but not the one named
    await R.tapCard(P, 'oldboxcccc', 'send1'); await R.idle(P);
    await P.t.ev("patchBox('oldboxbbbb', x => { x.row.weight = '9'; }), 1"); await page.waitForTimeout(200);
    const shown = await backMsg();                            // (within the first tap's 10 s)
    await page.click('#oldBack'); await page.waitForTimeout(300);
    bm = await backMsg();
    if (!shown) fail('setup: the first tap\'s message went before the boxes changed (over 10 s)');
    else if (bm !== one || !/\/v39\/$/.test(page.url())) fail(`Back, another box than the one named: "${bm}" at ${page.url()} (want it named, still in the old version)`);
    // the message goes after 10 s, and the first tap with it
    await page.waitForTimeout(10500);
    const went = await page.evaluate(() => { const m = document.querySelector('#oldBackMsg'); return m.hidden && !('sure' in m.dataset); });
    await page.click('#oldBack'); await page.waitForTimeout(300);
    bm = await backMsg();
    if (!went || bm !== one || !/\/v39\/$/.test(page.url())) fail(`Back 10 s after the first tap: message gone ${went}, then "${bm}" at ${page.url()} (want it gone, then the box named again)`);
    const hist2 = await page.evaluate(() => history.length);
    await Promise.all([page.waitForURL(u => new URL(u).pathname === '/', { timeout: 10000 }), page.click('#oldBack')]);
    P.app = 'v40';
    await page.waitForFunction(() => typeof window.__ev === 'function');
    await R.L.waitFor(P.t, 'S.ready', 15000); await R.idle(P);
    if (await page.evaluate(() => history.length) !== hist2) fail(`going back added a step back (history ${hist2} -> ${await page.evaluate(() => history.length)})`);
    const back = await R.box(P, 'newboxaaaa');
    if (!back || back.row || back.c !== 'NEW APP' || back.photos !== before.photos) fail(`the new version's box after coming back: ${JSON.stringify(back)}`);
    await page.click('#gearBtn');
    const info = await page.waitForFunction(() => /\(and \d+ in the old version\)/.test(document.querySelector('#storeInfo').textContent) && document.querySelector('#storeInfo').textContent, null, { timeout: 5000 })
      .then(h => h.jsonValue(), () => page.textContent('#storeInfo'));
    if (!/^Photos on this phone: \d+ \(and 4 in the old version\) · \d+ MB used$/.test(info)) fail(`the new version's storage line: "${info}" (want the old version's 4 photos named)`);
    if (W.violations().length) fail('harness invariant: ' + W.violations().join(' | '));
    if (R.pageErrors(P).length) fail('page errors ' + JSON.stringify(R.pageErrors(P)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (W) await W.close().catch(() => {}); }
  R.report(NAME, ok, why);
})();
