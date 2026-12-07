// RED (ui lens, round 8): the bottom button's "1 box needs checking — tap to see them" (SPEC-8 3.9: "its tap filters the
// list") must not leave the list filtered for good.
//   The office fixed the weight of a vendor delivery whose photos still wait, so the bar says "1 box needs checking —
//   tap to see them". The operator taps it, opens the box, taps [Still this box]; its photos are saved. Nothing needs
//   checking any more. The operator goes on working: the next box is shot with the phone's camera (one inside photo;
//   the label was forgotten) and Finish is tapped. It is read and waits for the operator: "Check before sending — No
//   label photo …" (it needs + Camera or "Looks good" before it can go).
//   Expected: that box's card is in the list. The operator never chose a filter (the bar did), and nothing is left to
//   check (review/plan.json FEATURES-8: the day header's counts exist so that "a day can look finished when it isn't"
//   never happens; the brief: a filter must not hide a box that needs a tap).
// Today: the bar's tap sets the 'need checking' filter (index.html, #sendBtn click: statusFilter = 'needs') and nothing
// ever ends it but a tap on its chip: the list stays "No boxes match these filters." for every box that comes after,
// and the bar says "✓ All sent" while box #2 waits, unsent, for its tap. (Before round 8 only the operator's own chip
// tap could filter the list; v39 had no filters.)
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_loop_check_filter_stays';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t;
    await t.page.setViewportSize({ width: 390, height: 844 });
    const r = await I.sendBoxes(T, [{ id: 'vendaaaa', row: { customer: 'ACME CO', tracking: 'DELIVERED BY ACME', weight: '12', contents: 'BOLTS (1 TOTAL)' } }], { holdPhotos: true });
    await I.hold(T, true);                            // (its photos still wait)
    T.sh.set(r.vendaaaa, 4, 13);                      // the office fixes the weight: CHECK
    await I.sync(T);
    const barText = async () => (await t.page.textContent('#sendBtn')).trim();
    if ((await barText()) !== '1 box needs checking — tap to see them') throw new Error('setup: the bar says ' + await barText());
    await t.page.click('#sendBtn'); await t.page.waitForTimeout(400);
    await t.page.click('[data-id="vendaaaa"] [data-act="toggle"]'); await t.page.waitForTimeout(300);
    await t.page.click('[data-id="vendaaaa"] [data-act="still"]'); await t.page.waitForTimeout(300);
    await I.hold(T, false); await I.save(T);
    const v = await I.st(t, 'vendaaaa');
    if (v.state !== 'ok' || !v.linked) throw new Error('setup: after [Still this box] the box is ' + v.state + (v.linked ? '' : ', photos not saved'));
    // the next box: one inside photo (no label), Finish
    await L.phonePhoto(t, 'A');
    await t.page.waitForTimeout(400);
    await t.page.click('#curFinish');
    await G.idle(t, 60000);
    const nb = JSON.parse(await t.ev(`JSON.stringify(allBoxes().filter(b => b.id !== 'vendaaaa').map(b => ({ id: b.id, seq: b.seq, view: viewStatus(b), why: reasons(b)[0] || '', shown: !!document.querySelector('#boxes [data-id="' + b.id + '"]') })))`));
    if (nb.length !== 1 || nb[0].view !== 'check') throw new Error('setup: the new box is ' + JSON.stringify(nb));
    if (!nb[0].shown) {
      const empty = await t.page.evaluate(() => { const e = document.querySelector('#emptyList'); return e.hidden ? '' : e.textContent.trim(); });
      fail(`after the box that needed checking was checked (0 left), the list is still filtered to “need checking”: box #${nb[0].seq}, read and waiting for the operator (“${nb[0].why}”), is not in the list (it says “${empty}”), and the bar says “${await barText()}”`);
    }
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
