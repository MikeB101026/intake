// Review, Dec 8 2026 (the flag keeps red messages): a kept red message whose problem is fixed must leave the flag by
// itself, or the flag fills with stale errors. (1) "No connection to the backend…" goes as soon as the backend answers
// again (the box is still not in the sheet: the answer ended it). (2) A box's send error goes once that box is in the
// sheet. (3) "Row N is in the sheet, but its photos didn't save… tries again by itself" goes once its photos are saved.
// A message about something else (a photo NOT saved) stays all along.
// Before: each stayed until its ✕, Dismiss or Clear all.
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_ui_flag_clears';
(async () => {
  const ctl = { start: 119, v: 11 }, base = G.makeBackend4(ctl);    // (backend v11 with box codes: Code.gs itself)
  const backend = async (op, body, calls) => {
    if (op === 'append' && ctl.refuse) { ctl.refuse--; await L.sleep(60); return { error: 'The backend is busy. Try again in a moment.' }; }
    return base(op, body, calls);
  };
  let ok = true, why = '', t;
  const fail = s => { ok = false; why += ' ' + s; };
  const STAY = 'Phone storage is full — a camera photo was NOT saved. Settings → Delete photos of boxes already in the sheet.';
  const kept = () => t.ev('FLAG.errs.map(e => e.msg)');
  const has = async re => (await kept()).some(m => re.test(m));
  const sheetRow = id => t.ev(`S.boxes.get(${JSON.stringify(id)}).sheetRow`);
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

    // (1) no connection: the send's red message; the backend answers again → it goes (the box is still not in the sheet)
    ctl.fail = ['append'];
    await t.ev('planSend([S.boxes.get("flaga")])');
    await G.idle(t);
    if (!(await has(/^No connection to the backend/))) throw new Error('setup: no "No connection" message: ' + JSON.stringify(await kept()));
    ctl.fail = [];
    await t.ev('api("ping").then(() => 1)');
    await t.page.waitForTimeout(200);
    if (await has(/^No connection to the backend/)) fail('(1) the backend answered again and the flag still says "No connection": ' + JSON.stringify(await kept()) + ';');
    if (await sheetRow('flaga')) fail('(1) setup: box #1 went into the sheet meanwhile;');

    // (2) a send the backend refused: its red message; the same box then goes into the sheet → it goes
    ctl.refuse = 1;
    await t.ev('planSend([S.boxes.get("flagb")])');
    await G.idle(t);
    if (!(await has(/The backend is busy/))) throw new Error('setup: no send error: ' + JSON.stringify(await kept()));
    await t.ev('planSend([S.boxes.get("flagb")])');
    await G.idle(t);
    if (!(await sheetRow('flagb'))) throw new Error('setup: box #2 did not go into the sheet: ' + JSON.stringify(await kept()));
    if (await has(/The backend is busy/)) fail('(2) box #2 is in the sheet and the flag still says its send failed: ' + JSON.stringify(await kept()) + ';');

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

    if (!(await kept()).includes(STAY)) fail('the message about something else left the flag: ' + JSON.stringify(await kept()) + ';');
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
