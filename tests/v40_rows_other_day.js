// ROWS (recheck 4, item 23): the sheet check only looked at the day on screen. A box of yesterday whose photo save
// failed (no signal at closing) has its row moved by a row inserted by hand overnight; the phone is on today. Its row
// must be followed and its photos saved there without anyone opening yesterday (v40 before: every retry went to the
// old row and was refused — 2, 4 … 60 minutes, all day — and "Save photos" did nothing). A box of today in the same
// state still works as before. Runs on lib_g4's fake backend (v10 by default; BACKEND_V=11 for v11).
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_other_day';
(async () => {
  const ctl = { start: 404, fail: ['photos'] };
  const t = await G.begin(ctl);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const y = G.daysAgo(1), day = G.today();
    const mk = (id, seq, d, row, customer, tracking) => G.G2.sentBox({ id, seq, day: d, sheetRow: row, photosLinked: false, row: { customer, tracking, weight: '7' },
      linkError: 'No connection to the backend. Check your signal and try again.', linkErrAt: Date.now() - 1000 });
    const old = mk('old', 30, y, 412, 'PETER PAN', 'TBA303030303030'), now = mk('now', 2, day, 421, 'KAY MOSS', 'TBA212121212121');
    for (let n = 405; n <= 411; n++) ctl.sheet.set(n, G.sheetRow(y, [`YESTERDAY ${n}`, `TBA4000000000${n}`, '1', '2', 'AMAZON', 'NO INVOICE', ''], []));
    ctl.sheet.set(412, G.sheetRow(y, old.sentCells.slice(0, 7), []));
    ctl.sheet.set(420, G.sheetRow(day, ['TODAY OTHER', 'TBA420420420420', '1', '2', 'AMAZON', 'NO INVOICE', ''], []));
    ctl.sheet.set(421, G.sheetRow(day, now.sentCells.slice(0, 7), []));
    await G.setLs(t, { autoSend: '0', nextRowSeen: '422' });
    await G.seed(t, [old, now]);                     // (photo saves don't arrive: no signal)
    if ((await G.box(t, 'old')).linked) throw new Error('setup: old\'s photos saved already');
    // overnight a forgotten row of yesterday is typed in above it: its row is 413 now (today's move down one too)
    G.insertRow(ctl, 405, G.sheetRow(y, ['HAND TYPED', 'TBA151515151515', '1', '1', 'AMAZON', 'NO INVOICE', ''], []));
    ctl.fail = [];                                   // signal back: the saves go again at once (as the phone's 'online')
    const ups0 = ctl.uploads.length;
    await t.ev('S.day === TODAY() ? 1 : 0').then(v => { if (!v) throw new Error('setup: not on today'); });
    await t.ev('retryLinks(true), 1'); await G.idle(t);                 // (yesterday's at its old row: refused)
    await t.ev('syncDay()'); await G.idle(t);                          // the next sheet check
    await L.waitFor(t, 'S.boxes.get("old").photosLinked && S.boxes.get("now").photosLinked', 20000).catch(() => {}); await G.idle(t);
    const o = await G.box(t, 'old'), n = await G.box(t, 'now');
    if (o.sheetRow !== 413) fail(`yesterday's box still points at row ${o.sheetRow} (its row is 413)`);
    if (!o.linked || !ctl.uploads.slice(ups0).some(u => u.row === 413)) fail('yesterday\'s photos not saved at its row 413: ' + JSON.stringify(ctl.uploads.slice(ups0)));
    if (ctl.uploads.some(u => u.row === 412)) fail('a photo save went to row 412 (now the row above it)');
    if (n.sheetRow !== 422 || !n.linked) fail(`today's box at row ${n.sheetRow}, photos ${n.linked ? 'saved' : 'not saved'}`);
    if (await t.ev('S.day') !== day) fail('the day on screen changed');
    if ((await G.boxes(t)).some(b => b.imported && b.day === y && b.customer === 'PETER PAN')) fail('yesterday\'s row came back as a second card');
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
