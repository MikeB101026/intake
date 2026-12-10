'use strict';
const R = require('./lib_loop_oldphones.js');
const NAME = 'v39_main_android_hook';
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    W = R.world({ v: 10, v10file: 'backend-v39/Code.gs' });
    const P = await R.phone(W, { app: 'v39main', autoSend: false }), t = P.t;
    await R.seed(P, [R.ready({ id: 'androidbox0001', seq: 1 })]);
    await R.idle(P, 60000);
    const initialErrors = R.pageErrors(P);
    if (await t.ev('!!window.Capacitor')) fail('browser unexpectedly has Capacitor');
    if (initialErrors.length) fail('browser errors without Capacitor: ' + JSON.stringify(initialErrors));
    await t.ev(`window.__sendKeeperCalls = []; window.Capacitor = { isNativePlatform: () => true, Plugins: { SendKeeper: { set: async value => { window.__sendKeeperCalls.push(value.pending); return {}; } } } }; render(); 1`);
    await t.page.waitForTimeout(100);
    let calls = await t.ev('JSON.stringify(window.__sendKeeperCalls)');
    if (calls !== '[1]') fail('ready box did not raise pending count: ' + calls);
    await R.tapBar(P);
    await R.idle(P, 60000);
    await t.page.waitForTimeout(100);
    calls = await t.ev('JSON.stringify(window.__sendKeeperCalls)');
    if (calls !== '[1,0]') fail('completed send did not lower pending count to zero: ' + calls);
    if (R.pageErrors(P).length) fail('page errors: ' + JSON.stringify(R.pageErrors(P)));
  } catch (e) { fail('exception ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
  finally { if (W) await W.close(); }
  R.report(NAME, ok, why);
})();
