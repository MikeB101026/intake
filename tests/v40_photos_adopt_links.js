// "Mark as sent" in the repeat bar never takes a row that has photo links (some phone's box owns it: its photos would be
// replaced on the live v10, or mixed in on v11). What the row holds is read at the tap (v40 before: only a RETRY's
// repeat check read the row, and only when the bar opened — a box's first Send, the usual way the bar opens, was never
// checked, and links that landed after the bar opened were never seen). Backend v10 (lib_g4), no sync in between.
//  1) first Send; the row already has another phone's photo links: refused, nothing written;
//  2) first Send; the row's links land after the bar opened: refused;
//  3) a retry (an earlier Send failed); the row's links land after the bar opened: refused;
//  4) first Send; a row typed by hand (no links): marked as sent, its photos go to that row.
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_photos_adopt_links';
const holdSync = (t, on) => t.ev(on ? 'Object.defineProperty(document, "hidden", { configurable: true, get: () => true }), 1' : 'delete document.hidden, 1');
(async () => {
  const ctl = { start: 119 };
  const t = await G.begin(ctl);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const B = n => `DELIVERED BY ESTES BOL: 5551234${n}`;
    const who = { p1: 'NINA COLE', p2: 'OTTO PIKE', p3: 'PIA LUND', p4: 'RAY TODD' };
    await G.setLs(t, { autoSend: '0', nextRowSeen: '120' });
    await G.seed(t, Object.keys(who).map((id, i) => G.readyBox({ id, seq: i + 1, row: { customer: who[id], tracking: B(i + 1), weight: String(20 + i), shipper: 'ESTES', contents: 'TABLE (1 TOTAL)' } })));
    await G.idle(t);
    await holdSync(t, true);
    const theirs = n => [{ id: `OTHERPHONE${n}PHOTOxxxxxxxxxx`, label: 'LABEL 1' }, { id: `OTHERPHONE${n}INSIDExxxxxxxxx`, label: 'INSIDE 1' }];
    const other = (row, n, pics) => ctl.sheet.set(row, G.sheetRow(G.today(), [who['p' + n], B(n), '1', '75', 'ESTES', 'NO INVOICE', 'CHAIR (4 TOTAL)'], pics));
    const bar = () => t.page.evaluate(() => { const el = document.querySelector('#plan'); return { shown: !el.hidden, text: el.textContent.replace(/\s+/g, ' '), adopt: el.querySelectorAll('[data-adopt]').length }; });
    const tap = async (tag, id, row) => {
      const p = await bar();
      if (!p.shown || !p.adopt) { fail(`${tag}) setup: no "mark as sent" for row ${row}: ` + (p.shown ? p.text : await G.noticeText(t))); return false; }
      await t.page.click('#plan [data-adopt]'); await t.page.waitForTimeout(300); await G.idle(t);
      return true;
    };
    const refused = async (tag, id, row, pics) => {
      const b = await G.box(t, id);
      if (b.sheetRow) fail(`${tag}) ${id} marked as sent at row ${b.sheetRow}`);
      if (JSON.stringify(ctl.sheet.get(row).pics) !== JSON.stringify(pics)) fail(`${tag}) row ${row}'s photo links replaced: ` + JSON.stringify(ctl.sheet.get(row).pics));
      if (ctl.uploads.some(u => u.row === row)) fail(`${tag}) photos saved to row ${row}`);
      if (!/photo links/.test(await G.noticeText(t))) fail(`${tag}) notice: ` + await G.noticeText(t));
      if ((await bar()).shown) { await t.page.click('#planCancel'); await G.idle(t); }
    };
    // 1)
    other(120, 1, theirs(1));
    await t.ev('planSend([S.boxes.get("p1")])'); await G.idle(t);
    if (await tap('1', 'p1', 120)) await refused('1', 'p1', 120, theirs(1));
    // 2)
    other(121, 2, []);
    await t.ev('planSend([S.boxes.get("p2")])'); await G.idle(t);
    ctl.sheet.get(121).pics = theirs(2);                                    // the other phone's photos land now
    if (await tap('2', 'p2', 121)) await refused('2', 'p2', 121, theirs(2));
    // 3) an earlier Send of p3 never reached the backend; the other phone's pallet goes in; Send again
    ctl.fail = ['append'];
    await t.ev('planSend([S.boxes.get("p3")])'); await G.idle(t);
    ctl.fail = [];
    if (!(await G.box(t, 'p3')).sendTry) fail('3) setup: no earlier try noted');
    other(122, 3, []);
    await t.ev('planSend([S.boxes.get("p3")])'); await G.idle(t);
    ctl.sheet.get(122).pics = theirs(3);
    if (await tap('3', 'p3', 122)) await refused('3', 'p3', 122, theirs(3));
    // 4) a row typed by hand, no links: marked as sent, its photos saved there
    other(123, 4, []);
    await t.ev('planSend([S.boxes.get("p4")])'); await G.idle(t);
    if (await tap('4', 'p4', 123)) {
      const b = await G.box(t, 'p4');
      if (b.sheetRow !== 123 || !b.linked) fail('4) not marked as sent at the hand-typed row 123: ' + JSON.stringify({ row: b.sheetRow, linked: b.linked, notice: await G.noticeText(t) }));
      if (!ctl.uploads.some(u => u.row === 123 && u.n === 2)) fail('4) its photos not saved to row 123: ' + JSON.stringify(ctl.uploads));
    }
    await holdSync(t, false);
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
