// ROWS (recheck 5, item 1): the sheet check asks for the day's rows; while that answer is on its way a box is sent
// (Send does not wait for the check) and its send finishes. The answer was read before the box's row went in, so it
// lacks that row: it must never be applied over that send (v40 round 5: the just-sent box, whose tracking has no number,
// was moved onto another phone's similar row and took its cells — its photos then replaced that row's links on the live
// v10, and its own row came back as a second card; with no similar row it was marked rowLost and its photos waited).
// Variants: live v10 and v11 with another phone's similar row in the sheet; v10 with an unrelated row only.
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_stale_dayrows';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  for (const [V, OTHER] of [[10, true], [11, true], [10, false]]) {
    const tag = `v${V}${OTHER ? '' : ' alone'}`;
    const ctl = { start: 199, v: V, sendFrom: V >= 11 };
    const inner = G.makeBackend4(ctl);
    let hold = null, release = null, held = false;
    const backend = async (op, body, calls) => {
      if (op === 'dayRows' && hold) {
        const h = hold; hold = null;
        const out = await inner(op, body, calls);        // read now, before the box's row goes in
        held = true; await h;                             // answered after its send finished
        return out;
      }
      return inner(op, body, calls);
    };
    const t = await G.begin(ctl, { backend });
    try {
      const day = G.today();
      const a = G.readyBox({ id: 'a', seq: 5, row: { customer: 'ACME CO', tracking: 'DELIVERED BY XPO', weight: '300', shipper: 'XPO', contents: 'DESKS (1 TOTAL)' } });
      await G.setLs(t, { autoSend: '0', nextRowSeen: '200' });
      await G.seed(t, [a]);
      const bPics = [{ id: 'BBBBDRIVEFILE1xxxxxxxxxxxxxxxx', label: 'LABEL 1' }, { id: 'BBBBDRIVEFILE2xxxxxxxxxxxxxxxx', label: 'INSIDE 1' }];
      // another phone's pallet of the same customer and carrier — or (alone) an unrelated box of the day
      ctl.sheet.set(200, G.sheetRow(day, G.cellsOf(OTHER ? { customer: 'ACME CO', tracking: 'DELIVERED BY XPO', weight: '280', shipper: 'XPO', contents: 'CHAIRS (1 TOTAL)' }
        : { customer: 'DORA DIAZ', tracking: 'TBA555555555551', weight: '3', contents: 'LAMP (1 TOTAL)' }), bPics.slice()));
      hold = new Promise(r => { release = r; });
      await t.ev('syncDay(); 1');
      for (let i = 0; i < 100 && !held; i++) await L.sleep(50);
      if (!held) throw new Error('setup: the sheet check never asked for the rows');
      await t.ev('planSend([S.boxes.get("a")]).then(() => 1)');
      const sent = await G.box(t, 'a');
      if (!sent.sheetRow) throw new Error('setup: a was not sent: ' + await G.noticeText(t));
      release();
      await L.sleep(300); await G.idle(t);
      await L.waitFor(t, '!LINK.q.length && !S.linking', 15000).catch(() => {}); await G.idle(t);
      const s = await t.ev('JSON.stringify((b => ({ row: b.sheetRow, w: b.row.weight, lost: !!b.rowLost, linked: !!b.photosLinked, err: b.linkError || "" }))(S.boxes.get("a")))').then(JSON.parse);
      if (s.row !== sent.sheetRow) fail(`${tag}: a moved from its row ${sent.sheetRow} to ${s.row} (card ${s.w})`);
      if (s.lost) fail(`${tag}: a marked rowLost by the stale answer`);
      if (s.w !== '300') fail(`${tag}: a's card took another row's weight ${s.w}`);
      if (JSON.stringify((ctl.sheet.get(200) || {}).pics) !== JSON.stringify(bPics)) fail(`${tag}: the other phone's row 200 links now ${JSON.stringify((ctl.sheet.get(200) || {}).pics)}`);
      if (ctl.uploads.some(u => u.row !== sent.sheetRow)) fail(`${tag}: photos saved to rows ${JSON.stringify(ctl.uploads.map(u => u.row))}`);
      // the next (fresh) round: a stays on its row, no second card for it
      await t.ev('syncDay(); 1'); await G.idle(t);
      const cards = await G.boxes(t);
      if (cards.filter(x => x.sheetRow === sent.sheetRow).length !== 1) fail(`${tag}: cards at a's row ${sent.sheetRow}: ${JSON.stringify(cards)}`);
      if (!(await G.box(t, 'a')).linked) fail(`${tag}: a's photos not saved: ${s.err}`);
      if (G.pageErrors(t).length) fail(`${tag}: page errors ` + JSON.stringify(G.pageErrors(t)));
    } catch (e) { fail(`${tag}: exception ` + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (release) release(); await t.close(); }
  }
  L.report(NAME, ok, why);
})();
