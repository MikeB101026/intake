// RED (ui lens, round 8): [Delete card] on the red "row not in the sheet" panel (new in round 8, SPEC-8 3.9: gone →
// [Send as a new row] [Attach to a row…] [Delete card]).
//   A box's row was deleted in the sheet by hand; its photos had not been saved. Its open card shows the red panel at
//   its top. The operator taps [Delete card]. Deleting asks first ("Delete box #1 and its 2 photos? … 2 of them aren’t
//   confirmed in Drive and will be lost." [Delete] [Keep]) — that question must come up where the operator can see and
//   answer it: on the screen, between the header and the bottom bar.
// Today: the question is drawn at the very end of the open card, about a thousand pixels below the tapped button (under
// the fields, the photos, the action buttons and "Delete box"), far off the screen. At the tapped spot nothing changes:
// the button looks dead. (The older "Delete box" button sits right above the question, so there it shows.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_delete_card_confirm';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const t = T.t;
    const r = await I.sendBoxes(T, [{ id: 'gonebox1', row: { customer: 'GONE CUSTOMER', tracking: 'TBA616161616161', weight: '7', contents: 'CHARLIE LAMP (1 TOTAL)' } }], { holdPhotos: true });
    await I.hold(T, true);
    T.sh.deleteRows(r.gonebox1, 1);                   // the office deletes its row
    await I.sync(T); await I.sync(T);
    const s = await I.st(t, 'gonebox1');
    if (s.state !== 'gone') throw new Error('setup: the box is ' + s.state);
    for (const [w, h] of [[412, 915], [360, 640]]) {
      await t.page.setViewportSize({ width: w, height: h });
      await t.ev(`(S.confirmDel = null, S.expanded.clear(), S.expanded.add('gonebox1'), render(), 1)`);
      const sel = '[data-id="gonebox1"] .err [data-act="del"]';
      if ((await t.page.textContent(sel)).trim() !== 'Delete card') throw new Error('setup: no [Delete card] on the panel');
      await t.page.click(sel);                         // (the tap scrolls the button into view first, as a finger needs it)
      await t.page.waitForTimeout(600);
      const v = await t.page.evaluate(() => {
        const yes = document.querySelector('[data-id="gonebox1"] [data-act="del-yes"]'), no = document.querySelector('[data-id="gonebox1"] [data-act="del-no"]');
        if (!yes || !no) return { none: true };
        const top = document.querySelector('.top').getBoundingClientRect().bottom, bottom = document.querySelector('.bar').getBoundingClientRect().top;
        const a = yes.getBoundingClientRect(), b = no.getBoundingClientRect(), btn = document.querySelector('[data-id="gonebox1"] .err [data-act="del"]').getBoundingClientRect();
        const on = x => x.top >= top - 0.5 && x.bottom <= bottom + 0.5;
        return { on: on(a) && on(b), y: Math.round(a.top), from: Math.round(btn.top), top: Math.round(top), bottom: Math.round(bottom), text: (yes.closest('.confirm') || yes.parentElement).textContent.replace(/\s+/g, ' ').slice(0, 60) };
      });
      if (v.none) fail(`${w}×${h}: [Delete card] asked nothing`);
      else if (!v.on) fail(`${w}×${h}: after [Delete card] (tapped at y ${v.from}) its question "${v.text}…" [Delete] [Keep] is at y ${v.y}, off the screen (the list shows ${v.top}–${v.bottom})`);
    }
    if (!(await t.ev(`S.boxes.has('gonebox1')`))) fail('the card was deleted without the second tap');
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
