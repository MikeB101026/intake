// recheck-4 #21: this phone is unlinked from another phone (Linked devices → Unlink) while it works. Every request is
// then refused ("Wrong access code."), but the app kept saying "✓ This device is connected", showed no link bar, and the
// boxes whose reads failed meanwhile stayed in Error after "Link this device" (each needed Read again). Now the link
// bar and Settings say it is no longer linked, and once it is linked again those boxes are read and sent by themselves.
// Backend: this repo's Code.gs (lib_g6), Claude faked (lib_g1) behind the same access-code check.
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G6 = require('./lib_g6.js');
const NAME = 'v40_ui_unlinked';
(async () => {
  let ok = true, why = '', t;
  const fail = s => { ok = false; why += ' ' + s; };
  try {
    const be = G6.loadBackend({ props: { LOGS: 'MARC', NEXT_ROW: '6' } });
    G6.fillLog(be.sh, 2, [G6.daysAgo(1)], 3);                              // yesterday's rows 2-5: the log's end
    const link = (name, tab) => { const s = be.call({ op: 'pairStart', name }); be.call({ op: 'pairApprove', code: s.code, tab }); return be.call({ op: 'pairPoll', pairId: s.pairId }).token; };
    const token = link('Chrome on Windows', 'MAIN LOG (MBS)'), devId = token.split('_')[1];
    // Claude's request goes through the same access-code check as the rest (Code.gs doPost)
    const ctl = { hook: (op, body) => {
      if (op === 'watch') return { names: [] };
      if (op === 'claude' || op === 'warm') { const p = be.call({ op: 'ping', token: body.token }); if (p.error === 'Wrong access code.') return { error: p.error }; }
    } };
    t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: G6.harnessBackend(be, ctl), token });
    await t.page.route('https://script.google.com/**', r => r.abort());    // never the live backend (the app's default address)
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    const shoot = async shapes => { for (const s of shapes) { await L.phonePhoto(t, s); await L.waitFor(t, '!S.sortP.size && !(S.saving > 0)', 15000); } const id = await t.ev('S.current'); await t.page.click('#curFinish'); return id; };
    const sheetHas = trk => { const sh = be.sh; for (let r = 1; r <= 400; r++) if (String(sh.get(r, 2) || '') === trk) return r; return 0; };
    // linked: a box goes in
    const id1 = await shoot(['L1', 'A']);
    await L.waitFor(t, `!!S.boxes.get(${JSON.stringify(id1)}).sheetRow`, 20000);
    await G.idle(t);
    // unlinked from another phone (the main access code)
    if (be.call({ op: 'unlink', id: devId }).error) throw new Error('setup: unlink failed');
    const id2 = await shoot(['L2', 'B']);
    await L.waitFor(t, `S.boxes.get(${JSON.stringify(id2)}).status === 'error'`, 20000);
    await G.idle(t);
    const bar = await t.ev(`document.querySelector('#linkBar').hidden ? '' : document.querySelector('#linkBarMsg').textContent`);
    if (!/no longer linked/.test(bar)) fail('(1) the link bar doesn’t say the device is no longer linked: ' + JSON.stringify(bar) + ';');
    await t.page.click('#gearBtn');
    const set = await t.ev(`JSON.stringify({ ok: !document.querySelector('#linkedOk').hidden, link: !document.querySelector('#linkNew').hidden })`).then(JSON.parse);
    if (set.ok || !set.link) fail('(1) Settings still says connected: ' + JSON.stringify(set) + ';');
    // linked again: the box whose read failed meanwhile is read and goes in by itself
    await t.page.click('#pairStartBtn');
    await L.waitFor(t, `/\\d{3} \\d{3}/.test(document.querySelector('#pairCode').textContent)`, 10000);
    const code = (await t.ev(`document.querySelector('#pairCode').textContent`)).replace(/\D/g, '');
    const ap = be.call({ op: 'pairApprove', code, tab: 'MAIN LOG (MBS)' });
    if (ap.error) throw new Error('setup: approve ' + ap.error);
    await L.waitFor(t, `/connected and saved/.test(document.querySelector('#notice').textContent)`, 20000);
    await L.waitFor(t, `!!S.boxes.get(${JSON.stringify(id2)}).sheetRow`, 30000).catch(() => {});
    await G.idle(t);
    const b2 = await t.ev(`JSON.stringify((b => ({ status: b.status, err: b.readError, row: b.sheetRow }))(S.boxes.get(${JSON.stringify(id2)})))`).then(JSON.parse);
    if (!b2.row || !sheetHas('TBA222222222222')) fail('(2) after Link this device the box that failed meanwhile is still not in: ' + JSON.stringify(b2) + ';');
    if (!(await t.ev(`document.querySelector('#linkBar').hidden`))) fail('(2) the link bar still shows after linking again;');
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
