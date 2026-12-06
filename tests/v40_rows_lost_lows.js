// ROWS (recheck 6, lows 0 and 1): a box that lost its row keeps its old row number, but that number is no evidence of
// anything any more.
//  A) A weak box (tracking with no number, photos not saved yet) is the day's first row. Overnight the office fixes its
//     weight AND inserts an earlier day's row above it, so its old number holds an earlier day's box now. It is rowLost —
//     never flagged "Not in sheet" (wrongRow) with "Send as a new row", as if it never went in (v40 round 6: it was, and
//     OK wrote it a second time). The card says what to do; doing it (the row typed back as it was) brings it back to
//     its row, and its photos are saved there; the weight fixed again then is taken over.
//  B) A weak box's row (the log's last) is deleted: it lost its row (on the live v10: no row of its day at its number).
//     This phone then sends box X (a numbered tracking); the backend puts it at that number, and the answer is lost. Send
//     again: the repeat bar names that row, and "mark as sent" takes it — the lost box's old number doesn't make it
//     "box #1's" (v40 round 6: refused for good; Skip only held X).
//  C) The same with a vendor-name tracking (no number: no repeat check), sent before this phone knew where the log ends:
//     Send again finds its own lost row and takes it — never a second row (v40 round 6: written twice).
// Backend v11 (and v10 for B), lib_g4.
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_lost_lows';
const holdSync = (t, on) => t.ev(on ? 'Object.defineProperty(document, "hidden", { configurable: true, get: () => true }), 1' : 'delete document.hidden, 1');
const lostOf = (t, id) => t.ev(`JSON.stringify((b => ({ row: b.sheetRow, lost: !!b.rowLost, unseen: !!b.rowUnseen, wrong: !!b.wrongRow, view: viewStatus(b), w: b.row.weight, linked: !!b.photosLinked }))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const day = G.today(), y = G.daysAgo(1), ACME = 'DELIVERED BY ACME FURNITURE';
  const weakA = extra => G.G2.sentBox(Object.assign({ id: 'a', seq: 1, sheetRow: 100, linkedBv: 11, photosLinked: false, linkError: 'No connection to the backend. Check your signal and try again.', linkErrAt: Date.now(),
    row: { customer: 'ANNA LEE', tracking: ACME, weight: '30', shipper: 'ACME', contents: 'SOFA (1 TOTAL)' } }, extra || {}));

  // A) wrongRow
  {
    const ctl = { start: 99, v: 11, sendFrom: true, fail: ['photos'] }, t = await G.begin(ctl);   // (no signal for photos yet)
    try {
      const a = weakA(), c = G.G2.sentBox({ id: 'c', seq: 2, sheetRow: 101, linkedBv: 11, photosLinked: true, row: { customer: 'CARL DOE', tracking: 'TBA444444444444', weight: '5', contents: 'MUG (1 TOTAL)' } });
      ctl.sheet.set(99, G.sheetRow(y, ['OLD DAY', 'TBA909090909090', '1', '2', 'AMAZON', 'NO INVOICE', 'CUP (1 TOTAL)']));
      for (const b of [a, c]) ctl.sheet.set(b.sheetRow, G.sheetRow(day, b.sentCells.slice(0, 7)));
      await G.setLs(t, { autoSend: '0', nextRowSeen: '102' });
      await G.seed(t, [a, c]);
      await t.ev('syncDay()'); await G.idle(t);
      if ((await lostOf(t, 'a')).lost) throw new Error('A: setup: a lost');
      const up0 = ctl.uploads.length;
      ctl.sheet.get(100).cells[3] = '32';                                         // a's weight fixed by hand
      G.insertRow(ctl, 100, G.sheetRow(y, ['LATE ONE', 'TBA808080808080', '1', '4', 'AMAZON', 'NO INVOICE', 'BOWL (1 TOTAL)']));   // an earlier day's row typed in above
      await t.ev('syncDay()'); await G.idle(t);
      await t.ev('retryLinks(true), 1'); await G.idle(t);
      let s = await lostOf(t, 'a');
      if (!s.lost || s.wrong || s.view === 'wrong') fail(`A: a after the insert: ${JSON.stringify(s)} (expected rowLost, never "Not in sheet")`);
      await t.ev('S.expanded.add("a"), render(), 1');
      const html = await t.page.evaluate(() => (document.querySelector('[data-id="a"]') || {}).innerHTML || '');
      if (/data-act="resend"/.test(html) || /never went into the sheet/.test(html)) fail('A: the card offers "Send as a new row"');
      if (!/can’t be found for sure/.test(html) || !/ANNA LEE · DELIVERED BY ACME FURNITURE · 1 · 30 ·/.test(html) || !/delete this card/.test(html)) fail('A: the card doesn\'t say what to do: ' + html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 500));
      if ((await G.boxes(t)).some(x => x.imported)) fail('A: new cards ' + JSON.stringify((await G.boxes(t)).filter(x => x.imported)));
      if (ctl.uploads.length !== up0) fail('A: photos saved to rows ' + JSON.stringify(ctl.uploads.slice(up0).map(u => u.row)));
      if ((await lostOf(t, 'c')).row !== 102) fail('A: c did not follow its number to 102');
      // what the card says: its row typed back as it was — a takes it again, and its photos are saved there
      ctl.sheet.get(101).cells[3] = '30'; ctl.fail = [];
      await t.ev('syncDay()'); await G.idle(t);
      await L.waitFor(t, 'S.boxes.get("a").photosLinked', 15000).catch(() => {}); await G.idle(t);
      s = await lostOf(t, 'a');
      if (s.row !== 101 || s.lost || s.wrong || !s.linked || !ctl.uploads.slice(up0).every(u => u.row === 101)) fail(`A: a after its row was put back: ${JSON.stringify(s)}, photos to ${JSON.stringify(ctl.uploads.slice(up0).map(u => u.row))}`);
      // and the weight fixed again there is taken over (one field at its own number)
      ctl.sheet.get(101).cells[3] = '32';
      await t.ev('syncDay()'); await G.idle(t);
      s = await lostOf(t, 'a');
      if (s.row !== 101 || s.lost || s.w !== '32') fail(`A: the fix typed again: ${JSON.stringify(s)}`);
      if (G.pageErrors(t).length) fail('A: page errors ' + JSON.stringify(G.pageErrors(t)));
    } catch (e) { fail('A: exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { await t.close(); }
  }

  // B) a numbered box's lost send at the lost box's old number: "mark as sent" takes it
  for (const V of [11, 10]) {
    const ctl = { start: 99, v: V, sendFrom: V >= 11, fail: ['photos'] }, t = await G.begin(ctl);   // (a's photos never saved)
    try {
      const a = weakA({ linkedBv: V }), x = G.readyBox({ id: 'x', seq: 2, row: { customer: 'XAVIER', tracking: 'TBA777777777777', weight: '8', contents: 'BOOK (1 TOTAL)' } });
      ctl.sheet.set(100, G.sheetRow(day, a.sentCells.slice(0, 7)));
      await G.setLs(t, { autoSend: '0', nextRowSeen: '101' });
      await G.seed(t, [a, x]);
      await t.ev('syncDay()'); await G.idle(t);
      G.deleteRow(ctl, 100);                                                       // the office deletes a's row (the last)
      await t.ev('syncDay()'); await G.idle(t);
      const s0 = await lostOf(t, 'a');
      if (!(s0.lost || s0.unseen)) throw new Error(`B v${V}: setup: a didn't lose its row: ${JSON.stringify(s0)}`);
      await holdSync(t, true);
      ctl.lose.append = 1;
      await t.ev('planSend([S.boxes.get("x")])'); await G.idle(t);                   // written at 100, the answer lost
      const xs = () => [...ctl.sheet.entries()].filter(([n, r]) => r.cells[1] === 'TBA777777777777').map(([n]) => n);
      if (JSON.stringify(xs()) !== '[100]' || (await G.box(t, 'x')).sheetRow) throw new Error(`B v${V}: setup: x's first send: rows ${JSON.stringify(xs())}, x at ${(await G.box(t, 'x')).sheetRow}`);
      await t.ev('planSend([S.boxes.get("x")])'); await G.idle(t);
      const bar = await t.page.evaluate(() => { const el = document.querySelector('#plan'); return { shown: !el.hidden, text: el.textContent.replace(/\s+/g, ' '), adopt: el.querySelectorAll('[data-adopt]').length }; });
      if ((await G.box(t, 'x')).sheetRow !== 100) {
        if (!bar.shown || !bar.adopt || !/row 100/.test(bar.text)) fail(`B v${V}: no "mark as sent" for row 100: ${bar.shown ? bar.text : await G.noticeText(t)}`);
        else { await t.page.click('#plan [data-adopt]'); await t.page.waitForTimeout(300); await G.idle(t); }
      }
      const xb = await G.box(t, 'x');
      if (xb.sheetRow !== 100) fail(`B v${V}: x not marked as sent at its own row 100: at ${xb.sheetRow}; notice: ${await G.noticeText(t)}`);
      if (JSON.stringify(xs()) !== '[100]') fail(`B v${V}: x is in the sheet at rows ${JSON.stringify(xs())}`);
      await holdSync(t, false); ctl.fail = [];
      await t.ev('syncDay()'); await G.idle(t);
      await t.ev('retryLinks(true), 1');
      await L.waitFor(t, 'S.boxes.get("x").photosLinked', 15000).catch(() => {}); await G.idle(t);
      const s = await lostOf(t, 'a');
      if (!s.lost || s.w !== '30') fail(`B v${V}: a took x's row: ${JSON.stringify(s)}`);
      if ((await G.boxes(t)).some(b => b.imported)) fail(`B v${V}: new cards ` + JSON.stringify((await G.boxes(t)).filter(b => b.imported)));
      if (!(await G.box(t, 'x')).linked || ctl.uploads.some(u => u.row !== 100) || ctl.uploads.length !== 1) fail(`B v${V}: photo saves ${JSON.stringify(ctl.uploads)}`);
      if (G.pageErrors(t).length) fail(`B v${V}: page errors ` + JSON.stringify(G.pageErrors(t)));
    } catch (e) { fail(`B v${V}: exception ` + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { await t.close(); }
  }

  // C) a vendor-name box's lost send at the lost box's old number: Send again takes it, never a second row
  {
    const ctl = { start: 99, v: 11, sendFrom: true }, t = await G.begin(ctl);
    try {
      const a = weakA(), yb = G.readyBox({ id: 'y', seq: 2, row: { customer: 'YOLANDA', tracking: 'DELIVERED BY UPS FREIGHT', weight: '80', contents: 'PALLET (1 TOTAL)' } });
      ctl.sheet.set(100, G.sheetRow(day, a.sentCells.slice(0, 7)));
      await G.setLs(t, { autoSend: '0', nextRowSeen: '101' });
      await G.seed(t, [a, yb]);
      await t.ev('syncDay()'); await G.idle(t);
      G.deleteRow(ctl, 100);
      await t.ev('syncDay()'); await G.idle(t);
      if (!(await lostOf(t, 'a')).lost) throw new Error('C: setup: a not rowLost');
      await holdSync(t, true);
      await t.ev('S.nextRowSeen = 0, 1');                                          // (where the log ends not known yet)
      ctl.lose.append = 1;
      await t.ev('planSend([S.boxes.get("y")])'); await G.idle(t);
      const ys = () => [...ctl.sheet.entries()].filter(([n, r]) => r.cells[0] === 'YOLANDA').map(([n]) => n);
      if (JSON.stringify(ys()) !== '[100]' || (await G.box(t, 'y')).sheetRow) throw new Error(`C: setup: y's first send: rows ${JSON.stringify(ys())}`);
      await t.ev('planSend([S.boxes.get("y")])'); await G.idle(t);
      if ((await G.box(t, 'y')).sheetRow !== 100 || JSON.stringify(ys()) !== '[100]') fail(`C: y at ${(await G.box(t, 'y')).sheetRow}, in the sheet at rows ${JSON.stringify(ys())}`);
      await holdSync(t, false);
      await t.ev('syncDay()'); await G.idle(t);
      const s = await lostOf(t, 'a');
      if (!s.lost || s.w !== '30') fail(`C: a took y's row: ${JSON.stringify(s)}`);
      if ((await G.boxes(t)).some(b => b.imported)) fail('C: new cards ' + JSON.stringify((await G.boxes(t)).filter(b => b.imported)));
      if (G.pageErrors(t).length) fail('C: page errors ' + JSON.stringify(G.pageErrors(t)));
    } catch (e) { fail('C: exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { await t.close(); }
  }
  L.report(NAME, ok, why);
})();
