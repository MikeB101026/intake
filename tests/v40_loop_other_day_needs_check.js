// RED (ui lens, round 8): a box of an earlier day that needs the operator's tap must not be hidden behind a quiet bar.
//   Yesterday evening the operator sent two boxes; their photos had not been saved yet. Overnight the office fixed the
//   weight in one row (a vendor delivery, no tracking number: any change pauses it — CHECK) and deleted the other row
//   (GONE). In the morning the operator opens the app. Today's screen is the one on show. Both boxes now wait for a tap
//   ("Still this box", "Send as a new row" …) and until then their photos never reach Drive or the sheet.
//   Expected: today's screen says so — the bottom button (or a notice) tells that boxes need checking, and a tap leads
//   to them (SPEC-8 3.9: the bar's "need checking" mode; the R28 owner rule: never "nothing to do" while boxes of
//   another day wait — "… of <day>" (a grey note since Dec 8 2026); severity rubric: the operator must be told).
// Today: needsCheck boxes are counted for the day on screen only, and unlinked() / leftElsewhere() count only boxes that
// may write, so the bar says "Nothing ready to send" (disabled), no notice, no chip. Before round 8 (and on v39) the
// bar said "Save photos for 2 rows" and a red notice named the row.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_other_day_needs_check';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const YD = G.daysAgo(1), TD = G.today();
    T = await I.open({ day: YD });
    const t = T.t;
    const r = await I.sendBoxes(T, [
      { id: 'ydchk001', day: YD, row: { customer: 'YESTERDAY CHECK', tracking: 'DELIVERED BY ACME FURNITURE', weight: '30', contents: 'SOFA (1 TOTAL)' } },
      { id: 'ydgone01', day: YD, row: { customer: 'YESTERDAY GONE', tracking: 'TBA515151515151', weight: '7', contents: 'LAMP (1 TOTAL)' } },
    ], { holdPhotos: true });                         // (sent; their photos not saved yet when the app was closed)
    if (!r.ydchk001 || !r.ydgone01) throw new Error('setup: the rows ' + JSON.stringify(r));
    T.sh.set(r.ydchk001, 4, 32);                      // the office fixes a weight …
    T.sh.deleteRows(r.ydgone01, 1);                   // … and deletes a row
    await G.reload(t);                                // the next morning: the app is opened (its start saves waiting photos)
    await I.L.waitFor(t, `S.boxes.get('ydchk001').rowState === 'check' && S.boxes.get('ydgone01').rowState === 'gone'`, 30000);
    await G.idle(t, 60000);
    const need = JSON.parse(await t.ev(`JSON.stringify(allBoxes().filter(b => needsCheck(b)).map(b => b.id).sort())`));
    if (need.join() !== 'ydchk001,ydgone01' || await t.ev('S.day') !== TD) throw new Error('setup: need checking ' + need.join() + ', day on screen ' + await t.ev('S.day'));
    if (I.linksAt(T.sh, r.ydchk001).length) throw new Error('setup: the changed row got photo links');
    const bar = async () => ({ text: (await t.page.textContent('#sendBtn')).trim(), off: await t.ev('document.querySelector("#sendBtn").disabled') });
    const b0 = await bar(), note = await G.noticeText(t);
    const shown = () => t.page.locator('#boxes > .card').evaluateAll(els => els.map(x => x.dataset.id));
    // (Dec 8 2026, owner: the bar's note names the day but can't be tapped — the day list opens it, then the bar's tap.)
    const told = /check/i.test(b0.text) || /check/i.test(note);
    if (!told) fail(`2 boxes of yesterday need a tap and their photos wait, but today's screen only says "${b0.text}"${b0.off ? ' (nothing to tap)' : ''}${note ? ' and "' + note.slice(0, 80) + '"' : ', no notice'}`);
    else {
      await t.page.selectOption('#daySel', YD); await t.page.waitForTimeout(500); await G.idle(t, 60000);
      if (!(await shown()).includes('ydchk001')) { await t.page.click('#sendBtn'); await t.page.waitForTimeout(500); await G.idle(t, 60000); }
      const s = await shown();
      if (!s.includes('ydchk001') || !s.includes('ydgone01')) fail('on their day the boxes to check are not in the list: ' + JSON.stringify(s));
    }
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
