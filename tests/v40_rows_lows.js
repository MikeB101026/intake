// ROWS lows (recheck 3). (1) Deleting a card hides only its own row: another pallet of the same BOL (another phone's
// row) still comes in as a card, and a card deleted by an older app (noted by row number) stays hidden when rows are
// inserted above it — the row now at that number shows. (2) "Send as a new row" for a box whose tracking has no number
// asks first (the repeat check can't stop a second row; the old row may still be this box); a numbered one doesn't.
// (3) "Mark as sent" in the repeat bar never takes a row another box here already has (another phone's card).
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_lows';
// The v10 backend's repeat answer names the log and day (dupeInfo, tab): "mark as sent" is offered only then.
function backendV10(ctl) {
  const base = G.makeBackend4(ctl);
  return async (op, body, calls) => {
    const r = await base(op, body, calls);
    if (op === 'append' && r && r.dupes) {
      const dupeInfo = {};
      for (const [trk, row] of Object.entries(r.dupes)) { const x = ctl.sheet.get(+row); dupeInfo[trk] = { tab: 'T', row: +row, name: x ? x.cells[0] : '', day: x ? x.day : '' }; }
      return Object.assign({}, r, { dupeInfo, tab: 'T' });
    }
    if (op === 'dayRows' && r && Array.isArray(r.rows)) return Object.assign({}, r, { tab: 'T' });
    return r;
  };
}
(async () => {
  let ok = true, why = '', t;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const ctl = { start: 99 }, day = G.today();
    t = await G.start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: backendV10(ctl) });
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const dialogs = [];
    let answer = false;
    t.page.on('dialog', d => { dialogs.push(d.message()); (answer ? d.accept() : d.dismiss()).catch(() => {}); });
    const XPO = 'DELIVERED BY XPO BOL: 55501';
    // (1) p1 is this phone's pallet (row 100); p2, the other pallet of the same BOL, is another phone's (row 101);
    // Q (102) and R (103); X (104) is a card an older app deleted here (noted as row 104).
    const p1 = G.G2.sentBox({ id: 'p1', seq: 1, sheetRow: 100, linkedBv: 11, photosLinked: true, row: { customer: 'BOB RAY', tracking: XPO, weight: '40', contents: 'TABLE (1 TOTAL)' } });
    const q = G.G2.sentBox({ id: 'q', seq: 2, sheetRow: 102, linkedBv: 11, photosLinked: true, row: { customer: 'QUINN', tracking: 'TBA121212121212', weight: '3' } });
    ctl.sheet.set(100, G.sheetRow(day, p1.sentCells.slice(0, 7), []));
    ctl.sheet.set(102, G.sheetRow(day, q.sentCells.slice(0, 7), []));
    ctl.sheet.set(103, G.sheetRow(day, ['ROSA', 'TBA131313131313', '1', '4', 'AMAZON', 'NO INVOICE', ''], []));
    ctl.sheet.set(104, G.sheetRow(day, ['XAVIER', 'TBA141414141414', '1', '5', 'AMAZON', 'NO INVOICE', ''], []));
    await G.setLs(t, { autoSend: '0', nextRowSeen: '105', goneRows: JSON.stringify(['104']) });
    await G.seed(t, [p1, q]);
    await t.ev('S.expanded.clear(), 1');
    await t.ev('deleteBox("p1")'); await G.idle(t);
    // the other phone's pallet goes in after the card was deleted here
    ctl.sheet.set(101, G.sheetRow(day, ['BOB RAY', XPO, '1', '40', 'AMAZON', 'NO INVOICE', 'TABLE TOP (1 TOTAL)'], [{ id: 'OTHERPHONEPICxxxxxxxxxxxxxx', label: 'LABEL 1' }]));
    await t.ev('syncDay()'); await G.idle(t);
    let all = await G.boxes(t), names = all.map(b => `${b.customer}@${b.sheetRow}`).sort();
    if (JSON.stringify(names) !== JSON.stringify(['BOB RAY@101', 'QUINN@102', 'ROSA@103'])) fail('(1) cards: ' + JSON.stringify(names) + ' (want the other pallet, Q, R; not p1\'s deleted row nor X)');
    G.insertRow(ctl, 100, G.sheetRow(day, ['HAND TYPED', 'TBA151515151515', '1', '1', 'AMAZON', 'NO INVOICE', ''], []));
    await t.ev('syncDay()'); await G.idle(t);
    all = await G.boxes(t); names = all.map(b => `${b.customer}@${b.sheetRow}`).sort();
    if (JSON.stringify(names) !== JSON.stringify(['BOB RAY@102', 'HAND TYPED@100', 'QUINN@103', 'ROSA@104'])) fail('(1) after a row inserted above: ' + JSON.stringify(names));
    // (3) a new box with the other pallet's BOL: the repeat bar names row 102 (another phone's card here): not marked
    await t.ev(`saveBox(Object.assign(structuredClone(S.boxes.get("q")), { id: "n", seq: 9, row: Object.assign({}, S.boxes.get("q").row, { customer: "BOB RAY", tracking: "${XPO}" }),
      status: "read", ok: true, sheetRow: null, sentCells: null, sentAt: null, photosLinked: false, photos: [], edited: {} })).then(() => 1)`);
    await t.ev('planSend([S.boxes.get("n")])'); await G.idle(t);
    const btn = await t.page.$('#plan [data-adopt]');
    if (!btn) fail('(3) setup: no "mark as sent" in the bar: ' + await t.page.textContent('#plan'));
    else {
      const label = await btn.textContent();
      if (!/BOB RAY/.test(label)) fail('(3) the button doesn\'t say whose row it is: ' + label);
      await btn.click(); await G.idle(t);
      if ((await G.box(t, 'n')).sheetRow) fail('(3) n marked as sent on the other phone\'s row ' + (await G.box(t, 'n')).sheetRow);
      if (!/not marked as sent/.test(await G.noticeText(t))) fail('(3) no notice: ' + await G.noticeText(t));
    }
    await t.ev('S.plan = null, renderPlan(), 1');
    // (2) "Send as a new row" on a box flagged "Not in sheet": a vendor's name asks first; Cancel writes nothing
    const w = G.G2.sentBox({ id: 'w', seq: 10, sheetRow: 50, wrongRow: true, linkedBv: 11, photosLinked: true, row: { customer: 'WANDA', tracking: 'DELIVERED BY ACME FURNITURE', weight: '30' } });
    const v = G.G2.sentBox({ id: 'v', seq: 11, sheetRow: 51, wrongRow: true, linkedBv: 11, photosLinked: true, row: { customer: 'VERA', tracking: 'TBA161616161616', weight: '6' } });
    await t.ev(`Promise.all(${JSON.stringify([w, v])}.map(b => saveBox(Object.assign(b, { photos: [] })))).then(() => 1)`);
    await G.G2.expand(t, 'w');
    const writes = () => ctl.writes.filter(x => x.op === 'append').length, w0 = writes();
    await t.page.click('[data-id="w"] [data-act="resend"]'); await G.idle(t);
    if (dialogs.length !== 1 || !/no number/.test(dialogs[0] || '')) fail('(2) no question for a vendor tracking: ' + JSON.stringify(dialogs));
    if (writes() !== w0 || (await G.box(t, 'w')).sheetRow !== 50) fail('(2) cancelled, but written or moved');
    answer = true;
    await t.page.click('[data-id="w"] [data-act="resend"]'); await G.idle(t);
    if (writes() !== w0 + 1) fail('(2) OK did not send it as a new row');
    await G.G2.expand(t, 'v');
    const d0 = dialogs.length;
    await t.page.click('[data-id="v"] [data-act="resend"]'); await G.idle(t);
    if (dialogs.length !== d0) fail('(2) a numbered tracking was asked about: ' + dialogs.slice(d0).join(' | '));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
