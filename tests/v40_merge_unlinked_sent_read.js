// Fix round 5 merge (#21 ui, #30 reads, #9 photos): "+ Camera" on a box already in the sheet while this phone is
// unlinked (Linked devices → Unlink on another phone). The shot's read and its photo save are both refused ("Wrong
// access code."). ui (#21) asks again what failed meanwhile once the phone is linked again (relinked); reads (#30) keeps
// the read a box in the sheet is owed (readPending) while the device isn't linked. Merged, ui's "not linked" keeps the
// access code, so the owed read was dropped as if it had ended and relinked asked again only for boxes not in the sheet;
// and photos (#9) asks the backend version right before a v11 save, whose refusal came back as "Couldn't check the
// backend version", so relinked didn't know the save was refused for the link and it waited minutes. Now, once linked
// again, the shot is read and its photo saved right away.
// Backend: this repo's Code.gs (lib_g6, v11), Claude faked (lib_g1) behind the same access-code check.
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G2 = require('./lib_g2.js'), G6 = require('./lib_g6.js');
const NAME = 'v40_merge_unlinked_sent_read';
(async () => {
  let ok = true, why = '', t;
  const fail = s => { ok = false; why += ' ' + s; };
  try {
    const be = G6.loadBackend({ props: { LOGS: 'MARC', NEXT_ROW: '6', ID_READY: '1' } });   // (box codes on)
    G6.fillLog(be.sh, 2, [G6.daysAgo(1)], 3);                              // yesterday's rows 2-5: the log's end
    const link = (name, tab) => { const s = be.call({ op: 'pairStart', name }); be.call({ op: 'pairApprove', code: s.code, tab }); return be.call({ op: 'pairPoll', pairId: s.pairId }).token; };
    const token = link('Chrome on Windows', 'MAIN LOG (MBS)'), devId = token.split('_')[1];
    const ctl = { hook: (op, body) => {
      if (op === 'watch') return { names: [] };
      if (op === 'claude' || op === 'warm') { const p = be.call({ op: 'ping', token: body.token }); if (p.error === 'Wrong access code.') return { error: p.error }; }
    } };
    t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: G6.harnessBackend(be, ctl), token });
    await t.page.route('https://script.google.com/**', r => r.abort());    // never the live backend (the app's default address)
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    // a box goes in while linked, its photos saved
    for (const s of ['L1', 'A']) { await L.phonePhoto(t, s); await L.waitFor(t, '!S.sortP.size && !(S.saving > 0)', 15000); }
    const id = await t.ev('S.current'), q = JSON.stringify(id); await t.page.click('#curFinish');
    await L.waitFor(t, `!!S.boxes.get(${q}).sheetRow && S.boxes.get(${q}).photosLinked`, 30000);
    await G.idle(t);
    const read0 = await t.ev(`(S.boxes.get(${q}).read || {}).at || 0`);
    // unlinked from another phone, then + Camera on its card: the shot's read and its photo save are refused
    if (be.call({ op: 'unlink', id: devId }).error) throw new Error('setup: unlink failed');
    await G2.camOnCard(t, id, 1);
    await t.page.click('#camDone');
    await L.waitFor(t, `/Wrong access code/.test(S.boxes.get(${q}).readError || '') && !S.active.size && !!S.boxes.get(${q}).linkError && !LINK.q.length && !S.linking`, 45000);
    const owed = await t.ev(`JSON.stringify(S.boxes.get(${q}).readPending || null)`);
    if (owed === 'null') fail('(1) the refused read of a box in the sheet is no longer owed while the phone is unlinked;');
    // linked again: the shot is read and its photo saved, without waiting for the photo retry's minutes
    await t.page.click('#gearBtn');
    await t.page.click('#pairStartBtn');
    await L.waitFor(t, `/\\d{3} \\d{3}/.test(document.querySelector('#pairCode').textContent)`, 10000);
    const code = (await t.ev(`document.querySelector('#pairCode').textContent`)).replace(/\D/g, '');
    const ap = be.call({ op: 'pairApprove', code, tab: 'MAIN LOG (MBS)' });
    if (ap.error) throw new Error('setup: approve ' + ap.error);
    await L.waitFor(t, `/connected and saved/.test(document.querySelector('#notice').textContent)`, 20000);
    await L.waitFor(t, `(b => !b.readPending && !b.readError && (b.read || {}).at > ${read0} && b.photosLinked)(S.boxes.get(${q}))`, 20000).catch(() => {});
    const b = await t.ev(`JSON.stringify((b => ({ readAt: (b.read || {}).at || 0, err: b.readError, pending: b.readPending || null, linked: !!b.photosLinked, linkError: b.linkError || '' }))(S.boxes.get(${q})))`).then(JSON.parse);
    if (!(b.readAt > read0) || b.err || b.pending) fail('(2) after Link this device the shot’s read of the box in the sheet never ran: ' + JSON.stringify(b) + ';');
    if (!b.linked) fail('(2) after Link this device the shot’s photo was not saved: ' + JSON.stringify(b) + ';');
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
