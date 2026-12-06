// ROWS (recheck 4, item 14): another phone's box (an imported card, row 150) whose customer and weight that phone fixed
// by hand (JOHN SMITH, 5 lb — this phone's Claude reads the label as JOHN SMTIH, 4 lb). Removing a stray photo from its
// card, flipping one of its photos, and + Camera DONE on it must not read it again here: no paid read, the card stays
// as its row has it (not "Changed"), and nothing offers an Update that would write this phone's reading over that
// phone's fixes (v40 before: each of these re-read it, the card showed JOHN SMTIH / 4 as "Changed", and one tap on
// Update wrote that into row 150). "Read again" still reads it when asked. Backend v11 (lib_g2 makeBackend11).
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_rows_imported_reread';
(async () => {
  L.LABELS.L1 = { customer: 'JOHN SMTIH', tracking: 'TBA111111111111', weight: '4' };   // what Claude reads off the label here
  const ctl = {};
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: G.makeBackend11(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    const cells = ['JOHN SMITH', 'TBA111111111111', '1', '5', 'AMAZON', 'NO INVOICE', 'ALPHA SHOE (2 TOTAL) ///\nBRAVO SOCK (1 TOTAL)'];
    await G.otherRow(t, ctl, { row: 150, cells: cells.slice(), shapes: ['L1', 'A', 'B', 'C'] });
    await t.ev('syncDay().then(() => 1)');
    await L.waitFor(t, 'allBoxes().some(b => b.imported && b.sheetRow === 150)', 10000);
    const id = await t.ev('allBoxes().find(b => b.imported && b.sheetRow === 150).id'), q = JSON.stringify(id);
    await G.expand(t, id);
    await L.waitFor(t, `S.boxes.get(${q}).photos.length === 4 && !picsLoading.size`, 15000);
    await G.idle(t);
    // (the new shot's label-or-inside sort is kept: its link is named by it)
    const isRead = c => c.op === 'claude' && !/^These \d+ photos are all of ONE package/.test(c.prompt), reads = () => t.calls.filter(isRead).length;
    const row150 = () => JSON.stringify(ctl.sheet.rows.find(r => r.row === 150).cells.slice(0, 7));
    const sheet0 = row150();
    const check = async what => {
      await t.page.waitForTimeout(400); await G.idle(t);
      const b = await G.box(t, id), card = await t.ev(`JSON.stringify((b => ({ customer: b.row.customer, weight: b.row.weight }))(S.boxes.get(${q})))`).then(JSON.parse);
      if (reads() !== r0) fail(`${what}: ${reads() - r0} paid read(s) of another phone's card: ${JSON.stringify(t.calls.filter(isRead).slice(r0).map(c => c.prompt.slice(0, 40)))}`);
      if (b.view !== 'sent' || card.customer !== 'JOHN SMITH' || card.weight !== '5') fail(`${what}: card now ${card.customer} / ${card.weight}, ${b.view}`);
      if ((await t.ev('$("#sendBtn").dataset.mode')) === 'update') fail(`${what}: the bar offers Update`);
    };
    const photoOf = drive => t.ev(`S.boxes.get(${q}).photos.find(p => (S.photos.get(p) || {}).driveId === ${JSON.stringify(drive)}) || S.boxes.get(${q}).photos[${drive.slice(9, 10)}]`);
    let r0 = reads();
    // the stray photo C (4th) removed in the viewer
    const pc = await photoOf('OTHER150x3xxxxxxxxxxxxxxxxxxxxxx');
    await t.page.click(`[data-id="${id}"] [data-photo="${pc}"]`);
    await t.page.click('#lbDel'); await t.page.click('#lbDel');
    await check('Remove photo');
    // photo B (3rd) flipped to a label and back
    r0 = reads();
    const pb = await photoOf('OTHER150x2xxxxxxxxxxxxxxxxxxxxxx');
    await t.page.click(`[data-id="${id}"] [data-photo="${pb}"]`);
    await t.page.click('#lbKind');
    await check('Make it a label');
    // + Camera, one shot, DONE
    r0 = reads();
    await G.camOnCard(t, id, 1);
    await t.page.click('#camDone');
    await L.waitFor(t, 'document.querySelector("#cam").hidden', 10000);
    await check('+ Camera DONE');
    if (!/another phone/.test(await t.ev('document.querySelector("#notice").hidden ? "" : document.querySelector("#notice").textContent'))) fail('+ Camera DONE: no notice that the new photo isn\'t read');
    if (row150() !== sheet0) fail('row 150 changed: ' + row150());
    // an explicit Read again still reads it
    r0 = reads();
    await t.ev(`queueRead(${q}, { effort: 'high', careful: true, waiting: true }), 1`);   // (what Read again does)
    await L.waitFor(t, `!S.active.has(${q}) && !S.readQ.some(j => j.id === ${q})`, 20000).catch(() => {});
    if (reads() === r0) fail('Read again on another phone\'s card no longer reads it');
    if (t.errs.filter(e => !/Failed to load resource/.test(e)).length) fail('page errors ' + JSON.stringify(t.errs));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
