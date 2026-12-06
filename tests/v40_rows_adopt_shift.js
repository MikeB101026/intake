// ROWS (recheck 5, item 2): "mark as sent" in the repeat bar marks the box as the row the repeat check found. While the
// bar is open the office deletes a row above it: that row number now holds the NEXT box (another tracking, no photo
// links yet). The tap must refuse — the row at that number is no longer the repeat (its tracking, the customer on the
// button) — and nothing may go to that row (v40 round 5: the box was bound to the other box's row, its sent cells became
// that row's, its photos were saved there under that row's own tracking, and Update would write over it).
// Then (control) Cancel and Send again: the bar names the row's new number, and mark as sent works there.
// Backend v10 (the live one) and v11 (lib_g4), no sheet check in between.
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_adopt_shift';
const holdSync = (t, on) => t.ev(on ? 'Object.defineProperty(document, "hidden", { configurable: true, get: () => true }), 1' : 'delete document.hidden, 1');
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  for (const V of [10, 11]) {
    const ctl = { start: 119, v: V, sendFrom: V >= 11 };
    const t = await G.begin(ctl);
    try {
      const day = G.today();
      await G.setLs(t, { autoSend: '0', nextRowSeen: '123' });
      await G.seed(t, [G.readyBox({ id: 'p1', seq: 5, row: { customer: 'ACME CORP', tracking: 'TBA111111111111', weight: '7', contents: 'LAMP (1 TOTAL)' } })]);
      await G.idle(t);
      await holdSync(t, true);
      ctl.sheet.set(120, G.sheetRow(day, ['OLD GUY', 'TBA909090909090', '1', '2', 'AMAZON', 'NO INVOICE', 'CUP (1 TOTAL)'], [{ id: 'OLDGUYLABELFILExxxxxxxxxx', label: 'LABEL 1' }]));
      ctl.sheet.set(121, G.sheetRow(day, ['ACME CORP', 'TBA111111111111', '1', '7', 'AMAZON', 'NO INVOICE', 'LAMP (1 TOTAL)']));
      ctl.sheet.set(122, G.sheetRow(day, ['BETA LLC', 'TBA222222222222', '1', '9', 'AMAZON', 'NO INVOICE', 'VASE (1 TOTAL)']));
      await t.ev('planSend([S.boxes.get("p1")])'); await G.idle(t);
      const bar = () => t.page.evaluate(() => { const el = document.querySelector('#plan'); return { shown: !el.hidden, text: el.textContent.replace(/\s+/g, ' '), adopt: el.querySelectorAll('[data-adopt]').length }; });
      let p = await bar();
      if (!p.shown || !p.adopt || !/row 121/.test(p.text)) throw new Error('setup: no "mark as sent" for row 121: ' + (p.shown ? p.text : await G.noticeText(t)));
      G.deleteRow(ctl, 120);                                      // the office deletes a row above: BETA is at 121 now
      const beta = JSON.stringify(ctl.sheet.get(121));
      await t.page.click('#plan [data-adopt]'); await t.page.waitForTimeout(300); await G.idle(t);
      const b = await G.box(t, 'p1');
      if (b.sheetRow) fail(`v${V}: p1 marked as sent at row ${b.sheetRow} (now BETA's): sent cells ${JSON.stringify(b.sentCells)}`);
      if (ctl.uploads.length) fail(`v${V}: photos saved to rows ${JSON.stringify(ctl.uploads.map(u => u.row))}`);
      if (JSON.stringify(ctl.sheet.get(121)) !== beta) fail(`v${V}: BETA's row 121 changed: ${JSON.stringify(ctl.sheet.get(121))}`);
      if (!/changed/i.test(await G.noticeText(t))) fail(`v${V}: notice: ${await G.noticeText(t)}`);
      // control: Cancel, Send again — the repeat is at 120 now, and marking it there works
      if ((await bar()).shown) { await t.page.click('#planCancel'); await G.idle(t); }
      await t.ev('planSend([S.boxes.get("p1")])'); await G.idle(t);
      p = await bar();
      if (!p.shown || !p.adopt || !/row 120/.test(p.text)) fail(`v${V}: control: the bar doesn't name row 120: ${p.shown ? p.text : await G.noticeText(t)}`);
      else {
        await t.page.click('#plan [data-adopt]'); await t.page.waitForTimeout(300); await G.idle(t);
        const c = await G.box(t, 'p1');
        if (c.sheetRow !== 120 || !c.linked) fail(`v${V}: control: not marked as sent at row 120: ${JSON.stringify({ row: c.sheetRow, linked: c.linked, notice: await G.noticeText(t) })}`);
        if (ctl.uploads.some(u => u.row !== 120)) fail(`v${V}: control: photos saved to rows ${JSON.stringify(ctl.uploads.map(u => u.row))}`);
      }
      await holdSync(t, false);
      if (G.pageErrors(t).length) fail(`v${V}: page errors ` + JSON.stringify(G.pageErrors(t)));
    } catch (e) { fail(`v${V}: exception ` + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { await t.close(); }
  }
  L.report(NAME, ok, why);
})();
