// recheck-4 #22 and #28, with this repo's Code.gs (lib_g6) and LOGS=MARC:
//  #22 Linked devices: a phone of the main log moves ANOTHER device to another log only with a second tap that names the
//      device and the log (one change of the picker used to move it at once), never itself (moved off the main log it
//      could never move back: the picker is not on its own row, and the backend refuses a self-move). A phone moved from
//      another phone shows its new log in the header at its next sheet check (before: only after a restart).
//  #28 Linking a device: the "Logs into tab" picker starts on no log (it used to start on the approving phone's own, so a
//      phone linked again after a storage wipe landed on MAIN LOG unnoticed), Link asks for one, and the new device is
//      told which log it writes to.
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G6 = require('./lib_g6.js');
const NAME = 'v40_ui_device_tabs';
(async () => {
  let ok = true, why = '', t, t2;
  const fail = s => { ok = false; why += ' ' + s; };
  try {
    const be = G6.loadBackend({ props: { LOGS: 'MARC', NEXT_ROW: '6' } });
    G6.fillLog(be.sh, 2, [G6.daysAgo(1)], 3);
    G6.fillLog(be.ss.getSheetByName('MARC'), 2, [G6.daysAgo(1)], 2);         // Marc's log has rows too
    const link = (name, tab) => { const s = be.call({ op: 'pairStart', name }); be.call({ op: 'pairApprove', code: s.code, tab }); return be.call({ op: 'pairPoll', pairId: s.pairId }).token; };
    const logOf = id => JSON.parse(be.props.get('DEV_' + id) || '{}').log;
    const tokA = link('Chrome on Windows', 'MAIN LOG (MBS)'), idA = tokA.split('_')[1];
    const tokB = link('Safari on iPhone', 'MAIN LOG (MBS)'), idB = tokB.split('_')[1];
    // backend: a device of the main log can't move itself to another log (it couldn't move back)
    const self = be.call({ op: 'setTab', token: tokA, id: idA, tab: 'MARC' });
    if (!self.error || logOf(idA) !== '') fail('(b) the backend let a device move itself off the main log: ' + JSON.stringify(self) + ' log=' + logOf(idA) + ';');
    if (be.call({ op: 'setTab', token: tokA, id: idB, tab: 'MARC' }).error || logOf(idB) !== 'MARC') fail('(b) moving another device was refused;');
    be.call({ op: 'setTab', token: tokA, id: idB, tab: 'MAIN LOG (MBS)' });
    const ctl = { hook: op => (op === 'watch' ? { names: [] } : undefined) };
    t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: G6.harnessBackend(be, ctl), token: tokA });
    await t.page.route('https://script.google.com/**', r => r.abort());    // never the live backend (the app's default address)
    await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
    // #28: the picker starts on no log; Link asks for one
    await t.page.click('#gearBtn');
    await L.waitFor(t, `!document.querySelector('#pairTabRow').hidden`, 10000);
    const pre = await t.ev(`document.querySelector('#pairTab').value`);
    if (pre !== '') fail('(28) the "Logs into tab" picker starts on ' + JSON.stringify(pre) + ';');
    const s = be.call({ op: 'pairStart', name: 'Safari on iPhone' });          // Marc's phone, after a storage wipe
    await t.page.fill('#pairInput', s.code);
    await t.page.click('#pairApproveBtn');
    await t.page.waitForTimeout(300);
    const msg0 = await t.ev(`document.querySelector('#pairApproveMsg').textContent`);
    if (!/Choose the log/.test(msg0) || ctl.ops.includes('pairApprove')) fail('(28) linked without a log chosen: ' + JSON.stringify(msg0) + ';');
    await t.page.selectOption('#pairTab', 'MARC');
    await t.page.click('#pairApproveBtn');
    await L.waitFor(t, `/^Linked: /.test(document.querySelector('#pairApproveMsg').textContent)`, 10000);
    const poll = be.call({ op: 'pairPoll', pairId: s.pairId }), idC = String(poll.token || '').split('_')[1];
    if (logOf(idC) !== 'MARC') fail('(28) the new device writes to ' + JSON.stringify(logOf(idC)) + ', not MARC;');
    // #22: Linked devices
    await t.page.click('#devListBtn');
    await L.waitFor(t, `document.querySelectorAll('#devList .dev-row').length === 3`, 10000);
    const rows = await t.ev(`JSON.stringify([...document.querySelectorAll('#devList .dev-row')].map(r => ({ text: r.textContent, sel: !!r.querySelector('select') })))`).then(JSON.parse);
    const mine = rows.find(r => /THIS DEVICE/.test(r.text));
    if (!mine || mine.sel) fail('(22) this device\'s own row can move it: ' + JSON.stringify(rows) + ';');
    const sel = `#devList .dev-row:has([data-move="${idB}"]) select`;
    await t.page.selectOption(sel, 'MARC');
    await t.page.waitForTimeout(400);
    if (ctl.ops.includes('setTab') || logOf(idB) !== '') fail('(22) one change of the picker moved the device;');
    const go = `[data-move="${idB}"]`, goText = await t.ev(`(b => b && !b.hidden ? b.textContent : '')(document.querySelector('${go}'))`);
    if (!/Safari on iPhone/.test(goText) || !/MARC/.test(goText)) fail('(22) no second tap naming the device and the log: ' + JSON.stringify(goText) + ';');
    else {
      await t.page.click(go);
      await L.waitFor(t, `!document.querySelector('${go}')`, 10000).catch(() => {});
      if (logOf(idB) !== 'MARC') fail('(22) the confirmed move didn\'t happen: ' + JSON.stringify(logOf(idB)) + ';');
    }
    await t.page.click('#setBack');
    // #22: this phone moved from another phone (the main access code): its header follows at the next sheet check
    if (be.call({ op: 'setTab', id: idA, tab: 'MARC' }).error) throw new Error('setup: move this phone');
    await t.ev('syncDay(), 1');
    await L.waitFor(t, `!syncBusy`, 10000); await t.page.waitForTimeout(300);
    const head = await t.ev(`document.querySelector('#brandTab').textContent`);
    if (head !== 'MARC') fail('(22) moved to MARC, the header still says ' + JSON.stringify(head) + ';');
    // #28: a phone linked from scratch is told which log it writes to
    t2 = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: G6.harnessBackend(be, {}), linked: false });
    await t2.page.route('https://script.google.com/**', r => r.abort());   // never the live backend (the app's default address)
    await t2.page.evaluate(() => localStorage.setItem('backendUrl', 'https://backend.test/exec'));   // this backend's address, no access code yet
    await t2.page.reload({ waitUntil: 'load' }); await t2.page.waitForFunction(() => typeof window.__ev === 'function');
    await L.waitFor(t2, 'PACE.ready || PACE.off', 15000);
    await t2.page.click('#linkBarBtn');
    await L.waitFor(t2, `/\\d{3} \\d{3}/.test(document.querySelector('#pairCode').textContent)`, 10000);
    const code = (await t2.ev(`document.querySelector('#pairCode').textContent`)).replace(/\D/g, '');
    const ap = be.call({ op: 'pairApprove', code, tab: 'MARC' });
    if (ap.error) throw new Error('setup: approve ' + ap.error + ' ' + code);
    await L.waitFor(t2, `/connected and saved/.test(document.querySelector('#notice').textContent)`, 20000);
    const n2 = await t2.ev(`document.querySelector('#notice').textContent`);
    if (!/logs into MARC/.test(n2)) fail('(28) the new device isn\'t told its log: ' + JSON.stringify(n2) + ';');
    for (const x of [t, t2]) if (G.pageErrors(x).length) fail('page errors: ' + G.pageErrors(x).join(' | '));
  } catch (e) { fail(String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); if (t2) await t2.close(); }
  L.report(NAME, ok, why);
})();
