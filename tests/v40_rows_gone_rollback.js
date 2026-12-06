// ROWS (recheck 4, item 40): deleted cards after the app is put back to v39 on a phone that ran v40. v40 notes a deleted
// card by its fingerprint (day, tracking, cells) and, for v39, by its row number in 'goneRows' too; a row number v39
// noted stays there (v40 notes that row's fingerprint beside it). Put back to v39 (main's index.html, same phone
// storage), neither card comes back (v40 before: 'goneRows' held only fingerprints, which v39 can't read, and v39's own
// row number was dropped — both rows came back as cards, and a held box with the same tracking took the deleted row).
const fs = require('fs'), path = require('path'), cp = require('child_process');
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_rows_gone_rollback';
(async () => {
  const ctl = { start: 56, v: 11 };                     // (backend v11 with box codes: deleted cards by their code too)
  const t = await G.begin(ctl);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const day = G.today();
    const a4 = G.G2.sentBox({ id: 'a4', seq: 4, sheetRow: 60, photosLinked: true, linkedBv: 10, row: { customer: 'ANNA LEE', tracking: 'TBA606060606060', weight: '3' } });
    const q = G.G2.sentBox({ id: 'q', seq: 2, sheetRow: 58, photosLinked: true, linkedBv: 10, row: { customer: 'QUINN', tracking: 'TBA585858585858', weight: '2' } });
    ctl.sheet.set(57, G.sheetRow(day, ['OLD DELETED', 'TBA575757575757', '1', '1', 'AMAZON', 'NO INVOICE', ''], []));   // deleted on v39 (noted '57')
    ctl.sheet.set(58, G.sheetRow(day, q.sentCells.slice(0, 7), [], q.rid));
    ctl.sheet.set(60, G.sheetRow(day, a4.sentCells.slice(0, 7), [], a4.rid));
    await G.setLs(t, { autoSend: '0', nextRowSeen: '61', goneRows: JSON.stringify(['57']) });
    await G.seed(t, [Object.assign(a4, { photos: [] }), Object.assign(q, { photos: [] })]);
    await t.ev('deleteBox("a4")'); await G.idle(t);
    await t.ev('syncDay()'); await G.idle(t);
    const cards = async () => t.ev('JSON.stringify([...S.boxes.values()].map(b => b.sheetRow).sort())').then(JSON.parse);
    if (JSON.stringify(await cards()) !== '[58]') fail('v40: cards ' + JSON.stringify(await cards()));
    const gone = JSON.parse(await t.ev('localStorage.getItem("goneRows")') || '[]'), bids = JSON.parse(await t.ev('localStorage.getItem("goneBids")') || '[]');
    if (!gone.includes('57') || !gone.includes('60')) fail('v40: goneRows (read by v39) is ' + JSON.stringify(gone));
    if (!bids.includes(a4.rid)) fail('v40: goneBids is ' + JSON.stringify(bids));
    // its row moved (a row inserted above): by its code it still stays away
    ctl.sheet = new Map([...ctl.sheet].map(([n, r]) => [n >= 59 ? n + 1 : n, r]));
    await t.ev('syncDay()'); await G.idle(t);
    if (JSON.stringify(await cards()) !== '[58]') fail('v40 after a row inserted: cards ' + JSON.stringify(await cards()));
    // the owner puts v39 back: same phone storage, v39's page
    const site = path.join(__dirname, 'site-' + new URL(t.page.url()).port);
    let html = cp.execFileSync('git', ['-C', path.resolve(__dirname, '..'), 'show', 'main:index.html'], { encoding: 'utf8' }).split(String.fromCharCode(13)).join('');
    const end = html.lastIndexOf('})();\n</script>');
    if (end < 0) throw new Error('v39 page: no script end');
    html = html.slice(0, end) + 'window.__ev = s => eval(s);\n' + html.slice(end);
    html = html.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject('no sw in tests')");
    fs.writeFileSync(path.join(site, 'index.html'), html);
    await t.page.reload({ waitUntil: 'load' });
    await t.page.waitForFunction(() => typeof window.__ev === 'function');
    await t.page.waitForTimeout(1500);
    await t.ev('typeof syncDay === "function" ? syncDay() : 0'); await t.page.waitForTimeout(1500);
    const v39 = await cards();
    if (v39.includes(57) || v39.includes(60)) fail('v39 after the rollback shows deleted rows again: cards ' + JSON.stringify(v39));
    if (!v39.includes(58)) fail('v39: QUINN\'s card missing: ' + JSON.stringify(v39));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
