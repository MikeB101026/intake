// Owner, Dec 8 2026: "I NEED TO BE ABLE TO PRINT FOR EXAMPLE 1/12... 1/12... 1/12 ... 2/12 ... 2/12 ... 2/12... BOXES NEED TO
// HAVE 2..3...4...5 OR HOW MANY NEEDED OF LABELS". The print pop-up's "Labels of each number" (1–5) prints a numbered set
// with K labels of each number: one backend job per number with copies K (the helper prints a job's copies together, so
// the set comes out 1 / 12 ×3, 2 / 12 ×3 …). Checks the jobs sent (12 numbers, copies 3, all of them), the Print button's
// words, a range with K, a failure part way and its retry (only the numbers that didn't go, each still K), K kept with the
// box, K = 1 and plain / automatic prints as before, the pop-up at 360 px, and Code.gs keeping copies 3 on a numbered piece.
// Review, Dec 8 2026: the row says its limit, "Labels of each number (up to 5)".
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const G = require('./lib_g6.js');
const NAME = 'v40_platform_print_each';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  // backend v11 (the real Code.gs): a numbered piece keeps its copies (1–5) and the helper gets them
  try {
    const be = G.loadBackend();
    const r3 = be.call({ op: 'printAdd', name: 'ACME', piece: '3 / 12', copies: 3 });
    const r9 = be.call({ op: 'printAdd', name: 'ACME', piece: '4 / 12', copies: 9 });
    const jobs = be.call({ op: 'printTake' }).jobs || [];
    const j3 = jobs.find(j => j.piece === '3 / 12'), j4 = jobs.find(j => j.piece === '4 / 12');
    if (!r3.ok || !r9.ok) fail('Code.gs refused a numbered job with copies: ' + JSON.stringify([r3, r9]));
    if (!j3 || j3.copies !== 3) fail('Code.gs did not keep copies 3 on 3 / 12: ' + JSON.stringify(jobs));
    if (!j4 || j4.copies !== 5) fail('Code.gs copies past 5 not held at 5: ' + JSON.stringify(j4));
  } catch (e) { fail('backend: ' + (e && e.stack || e)); }

  const ctl = { bodies: [], failOnce: new Set() };
  const backend = async (op, body) => {
    if (op !== 'printAdd') return null;
    await sleep(60);
    if (ctl.failOnce.has(body.piece)) { ctl.failOnce.delete(body.piece); return { error: 'The backend is busy. Try again in a moment.' }; }
    ctl.bodies.push({ name: body.name, piece: body.piece, copies: body.copies });
    return { ok: true, id: 'j' + ctl.bodies.length, waiting: 1, max: 200, printerOnline: true };
  };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend });
  const page = t.page;
  const text = sel => page.locator(sel).textContent().then(s => (s || '').trim());
  const shown = sel => t.ev(`!document.querySelector(${JSON.stringify(sel)}).hidden && document.querySelector(${JSON.stringify(sel)}).getClientRects().length > 0`);
  const noticeText = () => t.ev('document.querySelector("#notice").hidden ? "" : document.querySelector("#notice").textContent');
  const DONE = '!S.printing.size && !S.pp && !document.querySelector("#notice").hidden && /sent to the printer\\.|Only some labels/.test(document.querySelector("#notice").textContent)';
  const go = async () => {                                     // tap Print; back when the print has ended and said so
    const from = ctl.bodies.length;
    await t.ev('notice(null); 1');
    await page.locator('#ppGo').click();
    await L.waitFor(t, DONE, 15000);
    return ctl.bodies.slice(from);
  };
  const box = () => t.ev("JSON.stringify({ total: S.boxes.get('pe-box').lastPrintTotal, each: S.boxes.get('pe-box').lastPrintEach })").then(JSON.parse);
  const range = async (f, to) => { await page.locator('#ppFrom').fill(String(f)); await page.locator('#ppFrom').press('Tab'); await page.locator('#ppTo').fill(String(to)); await page.locator('#ppTo').press('Tab'); };
  const nums = js => js.map(j => parseInt(j.piece, 10)).sort((a, c) => a - c);
  try {
    await page.route('https://script.google.com/**', r => r.abort());
    await page.setViewportSize({ width: 360, height: 780 });
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev(`(() => {
      S.boxes.clear(); S.photos.clear(); S.readQ = []; S.current = null; S.watch = [];
      S.active.clear(); S.sending.clear(); S.autoSend = false; S.autoPrint = false; S.busy = false;
      const b = { id: 'pe-box', seq: 1, day: TODAY(), createdAt: Date.now(), status: 'read', ok: true,
        imported: false, noTotals: false, row: { customer: 'ACME', tracking: 'TRK5551234', pieces: 1, weight: '1',
          shipper: 'UPS', invoice: false, contents: 'WIDGET (2 TOTAL)' }, note: '', photos: [],
        proof: [{ line: 'WIDGET (2 TOTAL)', photos: [] }], flags: [], badges: [], edited: {}, sheetRow: null };
      S.boxes.set(b.id, b); S.expanded = new Set([b.id]); render(); return 1;
    })()`);

    // 1) "Print label", 12, Number them: the new row shows (K = 1: today's words), + twice → 3 of each, at 360 px
    await page.locator('[data-id="pe-box"] [data-act="print"]').click();
    if (await shown('#ppEachRow')) fail('"Labels of each number" shows on a label that is not numbered');
    await page.locator('#ppN').fill('12');
    await page.locator('#ppNumber').check();
    if (!await shown('#ppEachRow')) fail('"Labels of each number" does not show once "Number them" is on');
    if (await text('#ppEach') !== '1') fail('labels of each number does not start at 1: ' + await text('#ppEach'));
    if (await text('#ppEachRow span') !== 'Labels of each number (up to 5)') fail('the row does not say its limit: ' + await text('#ppEachRow span'));
    if (await text('#ppGo') !== 'Print 1 / 12 … 12 / 12') fail('K = 1 button changed: ' + await text('#ppGo'));
    for (let i = 0; i < 6; i++) if (!await page.locator('#ppEachPlus').isDisabled()) await page.locator('#ppEachPlus').click();
    if (await text('#ppEach') !== '5' || !await page.locator('#ppEachPlus').isDisabled()) fail('labels of each number not held at 5: ' + await text('#ppEach'));
    await page.locator('#ppEachMinus').click(); await page.locator('#ppEachMinus').click();
    if (await text('#ppEach') !== '3') fail('− did not take labels of each number to 3: ' + await text('#ppEach'));
    if (await text('#ppGo') !== 'Print 1 / 12 … 12 / 12 · 3 of each (36 labels)') fail('button: ' + await text('#ppGo'));
    const fit = await t.ev(`(() => { const out = [], w = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth > w) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth);
      const pin = document.querySelector('#printPrompt .pp-in'); if (pin.scrollWidth > pin.clientWidth) out.push('pop-up wider than the screen');
      for (const id of ['ppEachMinus', 'ppEach', 'ppEachPlus', 'ppGo']) { const r = document.getElementById(id).getBoundingClientRect();
        if (r.left < 0 || r.right > w) out.push(id + ' off screen (' + Math.round(r.left) + '–' + Math.round(r.right) + ')');
        if (id !== 'ppEach' && (r.width < 40 || r.height < 44)) out.push(id + ' too small ' + Math.round(r.width) + '×' + Math.round(r.height)); }
      return out.join(', '); })()`);
    if (fit) fail('at 360 px: ' + fit);

    // 2) Print: 12 jobs, 1 / 12 … 12 / 12, each copies 3, all sent; the notice counts 36 labels; the box keeps 12 and 3
    const a = await go();
    if (a.length !== 12) fail('jobs sent for 12 numbered ×3: ' + a.length);
    if (nums(a).join() !== [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].join()) fail('pieces sent: ' + nums(a).join());
    if (a.some(j => j.piece !== `${parseInt(j.piece, 10)} / 12` || j.copies !== 3 || j.name !== 'ACME')) fail('a job without copies 3: ' + JSON.stringify(a.find(j => j.copies !== 3) || a[0]));
    const m2 = await noticeText();
    if (!/36 labels for ACME/.test(m2) || !/3 of each/.test(m2)) fail('notice after 12 ×3: "' + m2 + '"');
    let kept = await box();
    if (kept.total !== 12 || kept.each !== 3) fail('box does not keep 12 and 3: ' + JSON.stringify(kept));

    // 3) a plain label (not numbered) and the automatic print ignore K: one job '1 / 1' with the count as copies
    await page.locator('[data-id="pe-box"] [data-act="print"]').click();
    if (await shown('#ppEachRow')) fail('"Labels of each number" shows on a plain print');
    await page.locator('#ppPlus').click(); await page.locator('#ppPlus').click();
    if (await text('#ppGo') !== 'Print 3 labels') fail('plain button: ' + await text('#ppGo'));
    const p3 = await go();
    if (p3.length !== 1 || p3[0].piece !== '1 / 1' || p3[0].copies !== 3) fail('plain 3 labels: ' + JSON.stringify(p3));
    if (!/^3 labels for ACME sent to the printer\./.test(await noticeText())) fail('plain notice: "' + await noticeText() + '"');
    const before = ctl.bodies.length;
    await t.ev("printLabel(S.boxes.get('pe-box'), true, 2).then(() => 1)");
    const auto = ctl.bodies.slice(before);
    if (auto.length !== 1 || auto[0].piece !== '1 / 1' || auto[0].copies !== 2) fail('automatic print changed: ' + JSON.stringify(auto));
    kept = await box();
    if (kept.total !== 12 || kept.each !== 3) fail('a plain print changed the box\'s numbered print: ' + JSON.stringify(kept));

    // 4) "Print 1/N…" opens with the box's 12 and 3; a range 4 – 6 with K: 3 jobs, copies 3, 9 labels
    await page.locator('[data-id="pe-box"] [data-act="printn"]').click();
    if (await page.locator('#ppN').inputValue() !== '12' || await text('#ppEach') !== '3') fail('pop-up did not open with the box\'s 12 and 3: ' + await page.locator('#ppN').inputValue() + ' ' + await text('#ppEach'));
    if (await text('#ppGo') !== 'Print 1 / 12 … 12 / 12 · 3 of each (36 labels)') fail('reopened button: ' + await text('#ppGo'));
    await range(4, 4);
    if (await text('#ppGo') !== 'Print 4 / 12 · 3 labels') fail('one number ×3 button: ' + await text('#ppGo'));
    await range(4, 6);
    if (await text('#ppGo') !== 'Print 4 / 12 … 6 / 12 · 3 of each (9 labels)') fail('range button: ' + await text('#ppGo'));
    const r = await go();
    if (nums(r).join() !== '4,5,6' || r.some(j => j.copies !== 3)) fail('range 4 – 6 ×3 sent: ' + JSON.stringify(r));
    const m4 = await noticeText();
    if (!/9 labels for ACME \(4 \/ 12 … 6 \/ 12, 3 of each\) sent to the printer\./.test(m4)) fail('range notice: "' + m4 + '"');

    // 5) 6 / 12 fails part way: the notice names what didn't go; the same Print sends only those, each copies 3
    ctl.failOnce.add('6 / 12');
    await page.locator('[data-id="pe-box"] [data-act="printn"]').click();
    const f1 = await go();
    const m5 = await noticeText();
    if (!/Only some labels for ACME/.test(m5) || !/Not sent: [^—]*6/.test(m5) || !/3 of each/.test(m5)) fail('partial notice: "' + m5 + '"');
    if (f1.some(j => j.piece === '6 / 12') || f1.some(j => j.copies !== 3)) fail('setup: first try ' + JSON.stringify(f1));
    await page.locator('[data-id="pe-box"] [data-act="printn"]').click();
    if (await text('#ppEach') !== '3') fail('retry pop-up lost K: ' + await text('#ppEach'));
    const f2 = await go();
    const got = [...nums(f1), ...nums(f2)].sort((x, y) => x - y);
    if (got.join() !== [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].join()) fail(`retry: first ${nums(f1).join()} then ${nums(f2).join()} (each number once expected)`);
    if (!f2.length || f2.some(j => j.copies !== 3)) fail('retry jobs not copies 3: ' + JSON.stringify(f2));
    const m5b = await noticeText();
    if (!/The rest of the labels for ACME \(3 of each\) sent to the printer\./.test(m5b)) fail('retry notice: "' + m5b + '"');

    // 6) a failure with K = 3, then the same set with K = 2: a different print (the left-over key includes K), all 12 ×2
    ctl.failOnce.add('2 / 12');
    await page.locator('[data-id="pe-box"] [data-act="printn"]').click();
    await go();
    await page.locator('[data-id="pe-box"] [data-act="printn"]').click();
    await page.locator('#ppEachMinus').click();
    if (await text('#ppGo') !== 'Print 1 / 12 … 12 / 12 · 2 of each (24 labels)') fail('K = 2 button: ' + await text('#ppGo'));
    const k2 = await go();
    if (k2.length !== 12 || k2.some(j => j.copies !== 2)) fail('K = 2 after a K = 3 failure: ' + JSON.stringify(nums(k2)) + ' ' + JSON.stringify(k2.find(j => j.copies !== 2)));

    // 7) K back to 1: today's words, jobs and notice
    await page.locator('[data-id="pe-box"] [data-act="printn"]').click();
    if (await text('#ppEach') !== '2') fail('box did not keep K = 2: ' + await text('#ppEach'));
    await page.locator('#ppEachMinus').click();
    if (await text('#ppGo') !== 'Print 1 / 12 … 12 / 12') fail('K = 1 button: ' + await text('#ppGo'));
    const k1 = await go();
    if (k1.length !== 12 || k1.some(j => j.copies !== 1)) fail('K = 1 jobs: ' + JSON.stringify(k1.find(j => j.copies !== 1) || k1.length));
    if (!/^12 labels for ACME sent to the printer\./.test(await noticeText())) fail('K = 1 notice: "' + await noticeText() + '"');
    kept = await box();
    if (kept.each !== 1) fail('box did not keep K = 1: ' + JSON.stringify(kept));
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + (e && e.stack || e)); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
