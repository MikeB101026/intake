// Review, Dec 8 2026 (the flag keeps red messages): a kept red message whose problem is fixed must leave the flag by
// itself, or the flag fills with stale errors. (1) An automatic send's "No connection to the backend…" goes as soon as the
// backend answers again (the box is still not in the sheet: auto-send sends it again by itself). (1b) Review 3: the same
// message back within a minute (the next sheet check fails again) never unfolds a flag the worker folded — with other
// messages in it, or when it was the only one. (2) A box's send error goes once that box is in the sheet. (3) "Row N is in
// the sheet, but its photos didn't save… tries again by itself" goes once its photos are saved. (4) Review 3: a tapped
// Send's "No connection…" stays after an answer to something else (nothing sends that box by itself) and goes once the
// box is in the sheet. (5) Review 3: an Update's "Couldn't check row N… wasn't changed — try again" goes once that row is
// updated. A message about something else (a photo NOT saved) stays all along.
// Before: each stayed until its ✕, Dismiss or Clear all.
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_ui_flag_clears';
(async () => {
  const ctl = { start: 119, v: 11 }, base = G.makeBackend4(ctl);    // (backend v11 with box codes: Code.gs itself)
  const backend = async (op, body, calls) => {
    if (op === 'append' && ctl.refuse) { ctl.refuse--; await L.sleep(60); return { error: 'The sheet refused this (test). Try again.' }; }   // (not "The backend is busy": that one goes again by itself, no red message — v40_stuck_backend_busy)
    return base(op, body, calls);
  };
  let ok = true, why = '', t;
  const fail = s => { ok = false; why += ' ' + s; };
  const STAY = 'Phone storage is full — a camera photo was NOT saved. Settings → Delete photos of boxes already in the sheet.';
  const kept = () => t.ev('FLAG.errs.map(e => e.msg)');
  const has = async re => (await kept()).some(m => re.test(m));
  const sheetRow = id => t.ev(`S.boxes.get(${JSON.stringify(id)}).sheetRow`);
  const folded = () => t.ev(`document.querySelector('#flagToggle').getAttribute('aria-expanded') === 'false'`);
  try {
    t = await G.start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend });
    await t.page.route('https://script.google.com/**', r => r.abort());    // never the live backend (the app's default address)
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000);
    await G.idle(t);
    await G.setLs(t, { autoSend: '0', nextRowSeen: '120' });                 // nothing goes in by itself: each send is the test's
    await G.seed(t, [G.readyBox({ id: 'flaga', seq: 1, row: { customer: 'ANNA SMITH', tracking: 'TBA222222222201' } }),
      G.readyBox({ id: 'flagb', seq: 2, row: { customer: 'BOB JONES', tracking: 'TBA222222222202' } }),
      G.readyBox({ id: 'flagc', seq: 3, row: { customer: 'CARLA DIAZ', tracking: 'TBA222222222203' } })]);
    await G.idle(t);
    await t.ev(`(notice(${JSON.stringify(STAY)}, true), 1)`);

    // (1) no connection: the automatic send's red message; the backend answers again → it goes (the box is still not in the sheet)
    ctl.fail = ['append'];
    await t.ev('planSend([S.boxes.get("flaga")], true)');
    await G.idle(t);
    if (!(await has(/^No connection to the backend/))) throw new Error('setup: no "No connection" message: ' + JSON.stringify(await kept()));
    ctl.fail = [];
    await t.ev('api("ping").then(() => 1)');
    await t.page.waitForTimeout(200);
    if (await has(/^No connection to the backend/)) fail('(1) the backend answered again and the flag still says "No connection": ' + JSON.stringify(await kept()) + ';');
    if (await sheetRow('flaga')) fail('(1) setup: box #1 went into the sheet meanwhile;');

    // (1b) folded; the backend answers (it goes), the automatic send fails again (it is back): still folded
    for (const alone of [false, true]) {
      ctl.fail = ['append'];
      if (alone) await t.ev(`(FLAG.errs = FLAG.errs.filter(e => e.msg !== ${JSON.stringify(STAY)}), drawFlag(), 1)`);
      await t.ev('planSend([S.boxes.get("flaga")], true)'); await G.idle(t);
      if (!(await has(/^No connection to the backend/))) throw new Error('setup (1b): no "No connection" message: ' + JSON.stringify(await kept()));
      if (await folded()) await t.page.click('#flagToggle');
      await t.page.click('#flagToggle');
      if (!(await folded())) throw new Error('setup (1b): the flag did not fold');
      ctl.fail = []; await t.ev('api("ping").then(() => 1)');
      ctl.fail = ['append']; await t.ev('planSend([S.boxes.get("flaga")], true)'); await G.idle(t);
      if (!(await has(/^No connection to the backend/))) throw new Error('setup (1b): "No connection" did not come back: ' + JSON.stringify(await kept()));
      if (!(await folded())) fail(`(1b) the same "No connection" back a moment later unfolded the folded flag${alone ? ' (it was the only message)' : ''};`);
      ctl.fail = []; await t.ev('api("ping").then(() => 1)');
      if (alone) await t.ev(`(notice(${JSON.stringify(STAY)}, true), 1)`);
    }

    // (2) a send the backend refused: its red message; the same box then goes into the sheet → it goes
    ctl.refuse = 1;
    await t.ev('planSend([S.boxes.get("flagb")])');
    await G.idle(t);
    if (!(await has(/The sheet refused this \(test\)/))) throw new Error('setup: no send error: ' + JSON.stringify(await kept()));
    await t.ev('planSend([S.boxes.get("flagb")])');
    await G.idle(t);
    if (!(await sheetRow('flagb'))) throw new Error('setup: box #2 did not go into the sheet: ' + JSON.stringify(await kept()));
    if (await has(/The sheet refused this \(test\)/)) fail('(2) box #2 is in the sheet and the flag still says its send failed: ' + JSON.stringify(await kept()) + ';');

    // (3) its photos don't save (4 tries): the red message; they save later → it goes
    ctl.fail = ['photosId'];
    await t.ev('planSend([S.boxes.get("flagc")])');
    await L.waitFor(t, '!!S.boxes.get("flagc").linkError', 45000);
    await t.page.waitForTimeout(200);
    if (!(await has(/^Row \d+ is in the sheet, but its photos didn’t save/))) throw new Error('setup: no photos message: ' + JSON.stringify(await kept()));
    ctl.fail = [];
    await t.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await L.waitFor(t, 'S.boxes.get("flagc").photosLinked', 20000);
    await G.idle(t);
    if (await has(/its photos didn’t save/)) fail('(3) the photos are saved and the flag still says they didn\'t: ' + JSON.stringify(await kept()) + ';');

    // (4) a tapped Send with no connection: an answer to something else doesn't take it off; the box in the sheet does
    ctl.fail = ['append'];
    await t.ev('planSend([S.boxes.get("flaga")])'); await G.idle(t);
    if (!(await has(/^No connection to the backend/))) throw new Error('setup (4): no "No connection" message: ' + JSON.stringify(await kept()));
    ctl.fail = []; await t.ev('api("ping").then(() => 1)'); await t.page.waitForTimeout(200);
    if (!(await has(/^No connection to the backend/))) fail('(4) a tapped Send\'s "No connection" went with an answer to something else (box #1 is still not in the sheet);');
    await t.ev('planSend([S.boxes.get("flaga")])'); await G.idle(t);
    if (!(await sheetRow('flaga'))) throw new Error('setup (4): box #1 did not go into the sheet: ' + JSON.stringify(await kept()));
    if (await has(/^No connection to the backend/)) fail('(4) box #1 is in the sheet and the flag still says "No connection": ' + JSON.stringify(await kept()) + ';');

    // (5) Update with no answer: "Couldn't check row N… try again"; the next Update of that row works → it goes
    await t.ev(`patchBox('flagb', x => { x.row.weight = '9'; x.edited.weight = true; }).then(() => (render(), 1))`);
    ctl.fail = ['locate'];
    await t.ev('updateRows("flagb").then(() => 1)');
    if (!(await has(/^Couldn’t check row \d+ in the sheet/))) throw new Error('setup (5): no "Couldn\'t check row" message: ' + JSON.stringify(await kept()));
    ctl.fail = []; await t.ev('api("ping").then(() => 1)'); await t.page.waitForTimeout(200);
    if (!(await has(/^Couldn’t check row \d+ in the sheet/))) fail('(5) the Update\'s message went before the row was updated;');
    await t.ev('updateRows("flagb").then(() => 1)'); await G.idle(t);
    if (await t.ev('isDirty(S.boxes.get("flagb"))')) throw new Error('setup (5): the Update did not go: ' + JSON.stringify(await kept()));
    if (await has(/^Couldn’t check row/)) fail('(5) row updated and the flag still says it wasn\'t changed: ' + JSON.stringify(await kept()) + ';');

    if (!(await kept()).includes(STAY)) fail('the message about something else left the flag: ' + JSON.stringify(await kept()) + ';');
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
