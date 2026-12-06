// ROWS (recheck 6, low 2): two pallets of one freight delivery (one BOL, one customer) were typed in by hand at rows
// 120 (400 lb) and 121 (380 lb), no photo links. The operator sends box P with that BOL — its first try — and the repeat
// bar says "#P is row 121 (ACME CORP) · mark as sent". Before the tap a row is inserted above them, so row 121 holds the
// 400-lb pallet now: the same BOL and customer. The tap must refuse: the row's cells aren't what the bar was opened on
// (v40 round 6: a first try's check compared only the BOL and the customer, so P was marked as the 400-lb pallet, took
// its weight, and its photos went there). If the row couldn't be read when the bar opened (no signal), a BOL on two of the
// day's rows can't be told apart at the tap either: nothing is marked. Control: Cancel, Send again, and mark as sent at
// the row the bar names then works. Backend v10 (the live one) and v11, lib_g4, no sheet check in between.
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_adopt_pallets';
const holdSync = (t, on) => t.ev(on ? 'Object.defineProperty(document, "hidden", { configurable: true, get: () => true }), 1' : 'delete document.hidden, 1');
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  for (const V of [10, 11]) {
    const ctl = { start: 119, v: V, sendFrom: V >= 11 };
    const t = await G.begin(ctl);
    try {
      const day = G.today(), BOL = 'DELIVERED BY ESTES BOL: 55512345';
      await G.setLs(t, { autoSend: '0', nextRowSeen: '122' });
      await G.seed(t, [G.readyBox({ id: 'p', seq: 5, row: { customer: 'ACME CORP', tracking: BOL, weight: '385', shipper: 'ESTES', contents: 'CHAIRS (1 TOTAL)' } }),
        G.readyBox({ id: 'q', seq: 6, row: { customer: 'ACME CORP', tracking: BOL, weight: '390', shipper: 'ESTES', contents: 'TABLES (1 TOTAL)' } })]);
      await G.idle(t);
      await holdSync(t, true);
      ctl.sheet.set(120, G.sheetRow(day, ['ACME CORP', BOL, '1', '400', 'ESTES', 'NO INVOICE', 'DESKS (1 TOTAL)']));
      ctl.sheet.set(121, G.sheetRow(day, ['ACME CORP', BOL, '1', '380', 'ESTES', 'NO INVOICE', 'CHAIRS (1 TOTAL)']));
      const bar = () => t.page.evaluate(() => { const el = document.querySelector('#plan'); return { shown: !el.hidden, text: el.textContent.replace(/\s+/g, ' '), adopt: el.querySelectorAll('[data-adopt]').length }; });
      const marked = async (id = 'p') => (await G.box(t, id)).sheetRow;
      // 1) a row inserted above the pallets while the bar is open
      await t.ev('planSend([S.boxes.get("p")])'); await G.idle(t);
      let p = await bar();
      if (!p.shown || !p.adopt || !/row 121/.test(p.text)) throw new Error('setup: no "mark as sent" for row 121: ' + (p.shown ? p.text : await G.noticeText(t)));
      G.insertRow(ctl, 118, G.sheetRow(day, ['HAND ROW', 'TBA909090909090', '1', '2', 'AMAZON', 'NO INVOICE', 'CUP (1 TOTAL)']));   // 120→121, 121→122
      const at121 = JSON.stringify(ctl.sheet.get(121));
      await t.page.click('#plan [data-adopt]'); await t.page.waitForTimeout(300); await G.idle(t);
      if (await marked()) fail(`v${V}: 1) p marked as sent at row ${await marked()} (the 400-lb pallet's now): ${JSON.stringify((await G.box(t, 'p')).sentCells)}`);
      if (!/not marked as sent/.test(await G.noticeText(t))) fail(`v${V}: 1) notice: ${await G.noticeText(t)}`);
      if (ctl.uploads.length || JSON.stringify(ctl.sheet.get(121)) !== at121) fail(`v${V}: 1) the 400-lb pallet's row was written`);
      if ((await bar()).shown) { await t.page.click('#planCancel'); await G.idle(t); }
      // 2) another pallet's box (its first try): the row couldn't be read when the bar opened — the BOL is on two of the
      //    day's rows, so nothing is marked
      let lose = true;
      ctl.hook = op => (op === 'dayRows' && lose ? (lose = false, 'ABORT') : undefined);
      await t.ev('planSend([S.boxes.get("q")])'); await G.idle(t);
      ctl.hook = null;
      p = await bar();
      if (!p.shown || !p.adopt || !/row 122/.test(p.text)) fail(`v${V}: 2) no "mark as sent" for row 122: ${p.shown ? p.text : await G.noticeText(t)}`);
      else {
        await t.page.click('#plan [data-adopt]'); await t.page.waitForTimeout(300); await G.idle(t);
        if (await marked('q')) fail(`v${V}: 2) q marked as sent at row ${await marked('q')} with no row read when the bar opened`);
        if (!/more than one row/.test(await G.noticeText(t))) fail(`v${V}: 2) notice: ${await G.noticeText(t)}`);
      }
      if ((await bar()).shown) { await t.page.click('#planCancel'); await G.idle(t); }
      // 3) control: P sent again (the row read now) — mark as sent at row 122 (the 380-lb pallet the bar names) works
      await t.ev('planSend([S.boxes.get("p")])'); await G.idle(t);
      p = await bar();
      if (!p.shown || !p.adopt || !/row 122/.test(p.text)) fail(`v${V}: 3) the bar doesn't name row 122: ${p.shown ? p.text : await G.noticeText(t)}`);
      else {
        await t.page.click('#plan [data-adopt]'); await t.page.waitForTimeout(300); await G.idle(t);
        const c = await G.box(t, 'p');
        if (c.sheetRow !== 122) fail(`v${V}: 3) not marked as sent at row 122: ${JSON.stringify({ row: c.sheetRow, notice: await G.noticeText(t) })}`);
        // the next sheet check takes the row's weight over (one field at its own number); its photos go there
        await holdSync(t, false);
        await t.ev('syncDay()'); await G.idle(t);
        await t.ev('patchBox("p", x => { linkFresh(x); }).then(() => { retryLinks(); return 1; })');
        await L.waitFor(t, 'S.boxes.get("p").photosLinked', 15000).catch(() => {}); await G.idle(t);
        const d = await G.box(t, 'p');
        if (d.sheetRow !== 122 || d.row.weight !== '380' || !d.linked) fail(`v${V}: 3) after the sheet check: ${JSON.stringify({ row: d.sheetRow, w: d.row.weight, linked: d.linked })}`);
        if (!ctl.uploads.length || ctl.uploads.some(u => u.row !== 122)) fail(`v${V}: 3) photos saved to rows ${JSON.stringify(ctl.uploads.map(u => u.row))}`);
      }
      await holdSync(t, false);
      if (G.pageErrors(t).length) fail(`v${V}: page errors ` + JSON.stringify(G.pageErrors(t)));
    } catch (e) { fail(`v${V}: exception ` + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { await t.close(); }
  }
  L.report(NAME, ok, why);
})();
