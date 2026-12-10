// RED (ui lens, round 8): the repeat bar ("N of these are already in the sheet") on a phone screen.
//   Another phone logged three packages; this phone's operator shot the same three and taps "Send 3 to sheet". The
//   bottom bar opens the repeat panel: one button per box ("#1 is row 100 (NAME — CONTENTS…) — another phone’s box —
//   mark as that box"), Skip and Cancel. On a 360 × 640 phone every one of these buttons must be reachable and readable:
//   on the screen (or scrolled to inside the panel), its words not cut off, and the bar itself not taller than the
//   screen — it is fixed to the bottom, so whatever sticks out above the top edge can never be reached.
//   (review/plan.json LAYOUT-M2: "let the extra panels scroll inside a capped height"; LAYOUT-3 / DECISIONS: bigger
//   buttons; SPEC-8 3.7: the button texts.)
// Today: the panel's buttons are .btn.primary inside .bar, so they take `.bar .btn.primary{flex:1 1 0;min-width:0}`
// (meant for Send): all five share one line, each mark button is a column about 58 px wide and 490 px tall with one
// cut-off word per line, and the bar is 824 px tall on a 640 px screen (its top 184 px are off the screen).
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_repeat_bar_layout';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t, mine = [];
    for (let i = 0; i < 3; i++) {
      const trk = '1Z999AA1012345' + String(6000 + i), row = { customer: 'CUSTOMER NUMBER ' + i + ' LONGNAME', tracking: trk, weight: String(10 + i), shipper: 'UPS', contents: 'KITCHEN MIXER DELUXE ' + i + ' (1 TOTAL)' };
      I.other(T, { id: 'othr' + i + 'abcdef', cells: I.C(row.customer, trk, row.weight, 'KITCHEN MIXER DELUXE ' + i) });   // the other phone's row, with its code and a photo
      mine.push(G.readyBox({ id: 'mine' + i + 'abcd', seq: 50 + i, row }));
    }
    await G.seed(t, mine); await G.idle(t, 60000);
    await t.page.setViewportSize({ width: 360, height: 640 });
    if ((await t.page.textContent('#sendBtn')).trim() !== 'Send 3 to sheet') throw new Error('setup: the bar says ' + (await t.page.textContent('#sendBtn')).trim());
    await t.page.click('#sendBtn');
    await I.L.waitFor(t, '!!S.plan && !S.busy', 20000); await t.page.waitForTimeout(300);
    const labels = await t.page.locator('#plan button').allTextContents();
    if (labels.length !== 5 || labels.filter(x => /another phone’s box — mark as that box$/.test(x)).length !== 3) throw new Error('setup: the repeat panel’s buttons: ' + JSON.stringify(labels));
    const r = await t.page.evaluate(() => {
      const vw = document.documentElement.clientWidth, vh = window.innerHeight, bar = document.querySelector('.bar').getBoundingClientRect(), bad = [];
      for (const b of document.querySelectorAll('#plan button')) {
        b.scrollIntoView({ block: 'nearest' });           // (a panel that scrolls inside the bar is fine)
        const x = b.getBoundingClientRect(), name = JSON.stringify(b.textContent.slice(0, 16) + (b.textContent.length > 16 ? '…' : ''));
        if (x.top < -0.5 || x.bottom > vh + 0.5 || x.left < -0.5 || x.right > vw + 0.5) bad.push(`${name} is off the screen (top ${Math.round(x.top)}, bottom ${Math.round(x.bottom)} of ${vh})`);
        else { const hit = document.elementFromPoint(x.left + x.width / 2, x.top + Math.min(x.height / 2, 20)); if (!hit || !(hit === b || b.contains(hit))) bad.push(`${name} is covered`); }
        if (b.scrollWidth > b.clientWidth + 1) bad.push(`${name} has its words cut off (${Math.round(x.width)} px wide, text needs ${b.scrollWidth})`);
      }
      const send = document.querySelector('#sendBtn').getBoundingClientRect();
      return { bad, barTop: Math.round(bar.top), barH: Math.round(bar.height), vh, sendOn: send.top >= 0 && send.bottom <= vh + 0.5, sw: document.documentElement.scrollWidth, vw };
    });
    if (r.barTop < 0) fail(`the bottom bar is ${r.barH} px tall on a ${r.vh} px screen: its top ${-r.barTop} px are off the screen and can’t be scrolled to`);
    if (r.bad.length) fail(r.bad.slice(0, 4).join(', '));
    if (!r.sendOn) fail('Send is pushed off the screen');
    if (r.sw > r.vw) fail(`the page scrolls sideways (${r.sw} > ${r.vw})`);
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
