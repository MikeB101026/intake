// Owner, Dec 8 2026: "HAVE ALL OF THE BE ABLE TO BE ENABLED OR DISABLED." Settings → FEATURES: four switches, on on a new
// phone, saved on the phone at once and kept across a reload (also when the app is opened again).
//  - "Ask for the piece count on each new box": on, QUICK CAM asks, and its camera has PIECES − N + in the top bar;
//    off, it opens the camera at once, with no PIECES.
//  - "Error flag (red messages stay at the top, as a list)": on, red messages are kept as a list in the sticky header with
//    its head strip; off, as before the flag: one message under the header (not in it), a new one takes its place, Dismiss
//    leaves none, an answer to a tap sits over the bottom bar.
//  - "Labels of each number in the print pop-up": on, the row shows (the box's 3 of each); off, hidden and 1 of each.
//  - "Open old version (v39) button": on, Settings shows OLD VERSION; off, hidden.
// At 360 px, light and dark: FEATURES fits. No page errors.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_pieces_switches';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SW = { askPieces: ['#setAskPieces', 'Ask for the piece count on each new box'], errFlag: ['#setErrFlag', 'Error flag (red messages stay at the top, as a list)'],
  printEach: ['#setPrintEach', 'Labels of each number in the print pop-up'], oldVersion: ['#setOldVersion', 'Open old version (v39) button'] };
(async () => {
  const ctl = { bodies: [] };
  const backend = async (op, body) => {
    if (op !== 'printAdd') return null;
    await sleep(40); ctl.bodies.push({ piece: body.piece, copies: body.copies });
    return { ok: true, id: 'j' + ctl.bodies.length, waiting: 1, max: 200, printerOnline: true };
  };
  const t = await start({ backend, askPieces: null });          // a new phone: nothing set
  const page = t.page;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const vis = sel => t.ev(`(e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')(document.querySelector(${JSON.stringify(sel)}))`);
  const state = () => t.ev(`JSON.stringify({ s: [S.askPieces, S.errFlag, S.printEach, S.oldVersion], c: ${JSON.stringify(Object.values(SW).map(x => x[0]))}.map(s => document.querySelector(s).checked),
    ls: ['askPieces', 'errFlag', 'printEach', 'oldVersion'].map(k => localStorage.getItem(k)) })`).then(JSON.parse);
  const settings = async () => { await page.click('#gearBtn'); await L.waitFor(t, '!document.querySelector("#settings").hidden', 5000); };
  const back = async () => { await page.click('#setBack'); await L.waitFor(t, 'document.querySelector("#settings").hidden', 5000); };
  const flip = async (k, on) => { await settings(); const cb = page.locator(SW[k][0]); if (on) await cb.check(); else await cb.uncheck(); await back(); };
  const reload = async () => { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => typeof window.__ev === 'function'); await L.waitFor(t, 'S.ready', 15000); await page.waitForTimeout(300); };
  const quickCam = async go => {                                // → 'asked' (go: 'asked, PIECES') | 'camera' | 'camera, PIECES'; the camera is closed again
    await page.click('#camBtn'); await page.waitForTimeout(400);
    let how = '';
    if (await vis('#pcPrompt')) {
      if (!go) { await page.click('#pcCancel'); await page.waitForTimeout(200); if (await vis('#cam')) fail('Cancel on the QUICK CAM piece count opened the camera'); return 'asked'; }   // (a real Cancel: nothing opens)
      await page.click('#pcGo'); await L.waitFor(t, '!document.querySelector("#cam").hidden', 5000); how = 'asked, ';
    }
    const cam = await vis('#cam'), pcs = cam && await vis('#camPcs'); if (cam) { await page.click('#camClose'); await L.waitFor(t, 'document.querySelector("#cam").hidden', 10000); }
    return how + (cam ? 'camera' + (pcs ? ', PIECES' : '') : 'nothing');
  };
  const flag = () => t.ev(`JSON.stringify({ inTop: !!document.querySelector('.top #flag'), shown: !document.querySelector('#flag').hidden, notice: document.querySelector('#notice').hidden ? '' : document.querySelector('#notice').firstChild.textContent,
    head: (e => e.getClientRects().length > 0)(document.querySelector('#flagHead')), rows: [...document.querySelectorAll('#flagOld .flag-row')].filter(e => e.getClientRects().length).length,
    pos: getComputedStyle(document.querySelector('#notice')).position })`).then(JSON.parse);
  const printEach = async () => {                               // the 3-piece box's Print label: the row, K, and what it prints
    await t.ev(`(S.expanded.add('sw-box'), render(), 1)`);
    await page.locator('[data-id="sw-box"] [data-act="print"]').click();
    const out = { row: await vis('#ppEachRow'), k: (await page.locator('#ppEach').textContent()).trim(), go: (await page.locator('#ppGo').textContent()).trim() };
    const from = ctl.bodies.length; await t.ev('notice(null), 1'); await page.click('#ppGo');
    await L.waitFor(t, '!S.printing.size && !S.pp', 15000); await page.waitForTimeout(200);
    out.jobs = ctl.bodies.slice(from).map(j => j.piece + ' x' + j.copies).join(', ');
    return out;
  };
  const seedBox = () => t.ev(`(() => { S.watch = [];
    const b = { id: 'sw-box', seq: 1, day: TODAY(), createdAt: Date.now(), status: 'read', ok: true, imported: false, noTotals: false, lastPrintEach: 3,
      row: { customer: 'ACME', tracking: 'DELIVERED BY ACMECO', pieces: 3, weight: '1', shipper: 'UPS', invoice: false, contents: 'WIDGET (1 TOTAL)' }, note: '', photos: [],
      proof: [{ line: 'WIDGET (1 TOTAL)', photos: [] }], flags: [], badges: [], edited: {}, sheetRow: null, sentCells: null, trk4s: [] };
    return saveBox(b).then(() => { S.expanded = new Set([b.id]); render(); return 1; }); })()`);
  try {
    await page.route('https://script.google.com/**', r => r.abort());
    await page.setViewportSize({ width: 360, height: 780 });
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev('S.autoSend = false, 1');
    await seedBox();

    // a new phone: all four on; FEATURES at 360 px, light and dark
    let s = await state();
    if (JSON.stringify(s.s) !== '[true,true,true,true]' || JSON.stringify(s.c) !== '[true,true,true,true]') fail('a new phone: ' + JSON.stringify(s));
    await settings();
    const words = await t.ev(`JSON.stringify(${JSON.stringify(Object.values(SW).map(x => x[0]))}.map(s => document.querySelector(s).closest('label').textContent.trim()))`).then(JSON.parse);
    if (JSON.stringify(words) !== JSON.stringify(Object.values(SW).map(x => x[1]))) fail('switch words: ' + JSON.stringify(words));
    const head = await t.ev(`(e => e && e.textContent.trim())(document.querySelector('#settingsFeatures').previousElementSibling)`);
    if (head !== 'FEATURES') fail('the switches are not under FEATURES: ' + head);
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme }); await page.waitForTimeout(50);
      const fit = await t.ev(`(() => { const out = [], w = document.documentElement.clientWidth, sh = document.querySelector('#settings');
        if (sh.scrollWidth > sh.clientWidth) out.push('settings scroll sideways');
        for (const l of document.querySelectorAll('#settingsFeatures label')) { const r = l.getBoundingClientRect(), c = l.querySelector('input').getBoundingClientRect(); if (r.left < 0 || r.right > w || c.width < 12) out.push(l.textContent.trim().slice(0, 20) + ' off screen'); }
        const st = getComputedStyle(document.querySelector('#settingsFeatures label')); if (st.color === getComputedStyle(sh).backgroundColor) out.push('words the colour of the page');
        return out.join(', '); })()`);
      if (fit) fail(scheme + ' at 360 px: ' + fit);
    }
    if (!await vis('#oldBox') || !await vis('#oldHead')) fail('OLD VERSION not shown with its switch on');
    await back();

    // on: asked; the flag keeps a list in the header; labels of each number shows
    if (await quickCam() !== 'asked') fail('ask on: QUICK CAM did not ask');
    await t.ev(`notice('First red message', true), notice('Second red message', true), 1`);
    let f = await flag();
    if (!f.inTop || !f.head || f.rows !== 1 || f.notice !== 'Second red message') fail('flag on: ' + JSON.stringify(f));
    await t.ev('FLAG.errs = [], drawFlag(), 1');
    const e1 = await printEach();
    if (!e1.row || e1.k !== '3' || e1.jobs !== '1 / 3 x3, 2 / 3 x3, 3 / 3 x3') fail('labels of each number on: ' + JSON.stringify(e1));

    // off, one by one
    await flip('askPieces', false);
    if (await quickCam() !== 'camera') fail('ask off: QUICK CAM did not open the camera at once');
    await t.ev(`notice('First red message', true), notice('Second red message', true), 1`);
    await flip('errFlag', false);
    f = await flag();
    if (f.inTop || f.head || f.rows || f.notice !== 'Second red message') fail('flag turned off with two messages up: ' + JSON.stringify(f));
    await t.ev(`notice('Third red message', true), 1`);
    f = await flag();
    if (f.inTop || f.head || f.rows || f.notice !== 'Third red message' || await t.ev('FLAG.errs.length') !== 1) fail('flag off, a new message: ' + JSON.stringify(f));
    await page.click('#notice button'); await page.waitForTimeout(100);
    f = await flag();
    if (f.shown) fail('flag off: Dismiss left a message: ' + JSON.stringify(f));
    await t.ev(`notice('Answer to a tap', false, true), 1`);
    f = await flag();
    if (f.pos !== 'fixed' || f.notice !== 'Answer to a tap') fail('flag off: an answer to a tap is not over the bottom bar: ' + JSON.stringify(f));
    await t.ev('notice(null), 1');
    await flip('printEach', false);
    const e0 = await printEach();
    if (e0.row || e0.go !== 'Print 1 / 3 … 3 / 3' || e0.jobs !== '1 / 3 x1, 2 / 3 x1, 3 / 3 x1') fail('labels of each number off: ' + JSON.stringify(e0));
    await flip('oldVersion', false);
    await settings();
    if (await vis('#oldBox') || await vis('#oldHead')) fail('OLD VERSION still shown with its switch off');
    await back();
    s = await state();
    if (JSON.stringify(s.s) !== '[false,false,false,false]' || JSON.stringify(s.ls) !== '["0","0","0","0"]') fail('all off: ' + JSON.stringify(s));

    // reload: still off
    await reload();
    s = await state();
    if (JSON.stringify(s.s) !== '[false,false,false,false]' || JSON.stringify(s.c) !== '[false,false,false,false]') fail('off after a reload: ' + JSON.stringify(s));
    if (await quickCam() !== 'camera') fail('ask off after a reload: QUICK CAM did not open the camera at once');
    await t.ev(`notice('After reload one', true), notice('After reload two', true), 1`);
    f = await flag();
    if (f.inTop || f.head || f.rows || f.notice !== 'After reload two') fail('flag off after a reload: ' + JSON.stringify(f));
    await t.ev('notice(null), 1');
    await settings();
    if (await vis('#oldBox')) fail('OLD VERSION shown after a reload with its switch off');
    await back();
    const e2 = await printEach();
    if (e2.row || e2.jobs !== '1 / 3 x1, 2 / 3 x1, 3 / 3 x1') fail('labels of each number off after a reload: ' + JSON.stringify(e2));

    // all on again, reload: on
    await settings();
    for (const [sel] of Object.values(SW)) await page.locator(sel).check();
    await back();
    await reload();
    s = await state();
    if (JSON.stringify(s.s) !== '[true,true,true,true]' || JSON.stringify(s.c) !== '[true,true,true,true]' || JSON.stringify(s.ls) !== '["1","1","1","1"]') fail('on again after a reload: ' + JSON.stringify(s));
    if (await quickCam() !== 'asked') fail('ask on again: QUICK CAM did not ask');
    const qc = await quickCam(true);
    if (qc !== 'asked, camera, PIECES') fail('ask on again, OK: ' + qc + ' (want the camera with PIECES in its top bar)');
    await t.ev(`notice('On again one', true), notice('On again two', true), 1`);
    f = await flag();
    if (!f.inTop || !f.head || f.rows !== 1) fail('flag on again: ' + JSON.stringify(f));
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
