// SPEED print fix 2, phone side (owner, Dec 9 2026): on a backend with printAddMany (many: 1 in its ping and its sheet
// check, as hold), a print sends
// ALL of a box's labels in ONE request {name, jobs: [{piece, copies}…]}, answered {ok, ids, waiting, max, printerOnline};
// all or none: an error reply queued none. The "only the labels that didn't go" retry (PRINT_LEFT) stays right in both
// ways of sending; a backend that doesn't know printAddMany ("Unknown request.": rolled back) gets them one by one, as
// does one whose ping has no many (the live v11) — exactly as before.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_speed_print_many';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ctl = { many: 1, reqs: [], jobs: [], failMany: 0, unknown: 0, failOnce: new Set(), waiting: 0 };
  const backend = async (op, body) => {
    if (op === 'dayRows') return { rows: [], tab: 'MAIN LOG (MBS)', from: 10, v: 11, ids: 0, ...(ctl.many ? { many: 1 } : {}) };   // (no rows here)
    if (op === 'ping') return { ok: true, v: 11, ids: 0, nextRow: 10, tab: 'MAIN LOG (MBS)', mainTab: 'MAIN LOG (MBS)', tabs: true, logs: ['MAIN LOG (MBS)', 'MARC'], ...(ctl.many ? { many: 1 } : {}) };
    if (op === 'printAddMany') {
      ctl.reqs.push({ op, jobs: (body.jobs || []).map(j => j.piece + 'x' + j.copies) });
      await sleep(120);
      if (ctl.unknown) return { error: 'Unknown request.' };
      if (ctl.failMany) { ctl.failMany--; return { error: 'The backend is busy. Try again in a moment.' }; }
      const ids = (body.jobs || []).map(j => { ctl.jobs.push(j.piece); return 'j' + ctl.jobs.length; });
      return { ok: true, ids, waiting: ctl.waiting || ctl.jobs.length, max: 200, printerOnline: true };
    }
    if (op === 'printAdd') {
      ctl.reqs.push({ op, jobs: [body.piece + 'x' + body.copies] });
      await sleep(80);
      if (ctl.failOnce.has(body.piece)) { ctl.failOnce.delete(body.piece); return { error: 'The backend is busy. Try again in a moment.' }; }
      ctl.jobs.push(body.piece);
      return { ok: true, id: 'j' + ctl.jobs.length, waiting: ctl.jobs.length, max: 200, printerOnline: true };
    }
    return null;
  };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const noticeText = () => t.ev('document.querySelector("#notice").hidden ? "" : document.querySelector("#notice").textContent');
  const print = (n, numbered) => t.ev(`printLabel(window.__pb, false, ${n}, ${numbered}).then(() => 1)`);
  const all28 = Array.from({ length: 28 }, (_, i) => `${i + 1} / 28`);
  const once = (want, label) => {
    const count = {}; for (const p of ctl.jobs) count[p] = (count[p] || 0) + 1;
    const twice = Object.keys(count).filter(p => count[p] > 1), missing = want.filter(p => !count[p]);
    if (twice.length || missing.length || ctl.jobs.length !== want.length) fail(`${label}: twice ${twice.join(',')} missing ${missing.join(',')} (${ctl.jobs.length})`);
  };
  const reset = () => { ctl.reqs.length = 0; ctl.jobs.length = 0; };
  try {
    await L.waitFor(t, 'S.ready', 15000);
    await L.waitFor(t, 'S.many === 1', 10000).catch(() => fail('the ping’s many: 1 was not seen'));
    await t.ev(`window.__pb = { id: 'print-box', row: { customer: 'ACME' } }; 1`);
    // 1) 28 numbered labels: one request with all of them, in order
    await print(28, true);
    if (ctl.reqs.length !== 1 || ctl.reqs[0].op !== 'printAddMany' || ctl.reqs[0].jobs.join(',') !== all28.map(p => p + 'x1').join(',')) fail('28 labels: ' + JSON.stringify(ctl.reqs.map(r => r.op + ':' + r.jobs.length)));
    once(all28, '28 labels');
    if (!/28 labels for ACME sent/.test(await noticeText())) fail('28 labels: notice "' + await noticeText() + '"');
    // 2) 10 copies of one label: one request with 2 jobs of 5
    reset();
    await print(10, false);
    if (ctl.reqs.length !== 1 || ctl.reqs[0].jobs.join(',') !== '1 / 1x5,1 / 1x5') fail('10 copies: ' + JSON.stringify(ctl.reqs));
    // 3) the request fails: none went, it says so, and the same Print again sends the whole set once
    reset(); ctl.failMany = 1;
    await print(28, true);
    const msg3 = await noticeText();
    if (ctl.jobs.length || !/didn’t go/.test(msg3) || !/busy/i.test(msg3)) fail('failed request: ' + JSON.stringify({ jobs: ctl.jobs.length, msg3 }));
    if (await t.ev('S.printing.has("print-box")')) fail('Print still busy after the failure');
    await print(28, true);
    if (ctl.reqs.length !== 2) fail('retry after a failed request: ' + ctl.reqs.length + ' requests');
    once(all28, 'retry after a failed request');
    // 4) one by one, 6 / 28 fails (some went); then printAddMany: the same Print sends ONLY the missing one(s)
    reset(); await t.ev('S.many = 0, 1'); ctl.failOnce.add('6 / 28');
    await print(28, true);
    if (ctl.reqs.some(r => r.op === 'printAddMany')) fail('many off: printAddMany used');
    if (!/6/.test(await noticeText())) fail('one by one, partial: notice "' + await noticeText() + '"');
    const sentBefore = ctl.jobs.length;
    await t.ev('S.many = 1, 1');
    const r0 = ctl.reqs.length;
    await print(28, true);
    const left = ctl.reqs.slice(r0);
    if (left.length !== 1 || left[0].op !== 'printAddMany' || left[0].jobs.length !== 28 - sentBefore) fail('the rest in one request: ' + JSON.stringify(left));
    once(all28, 'the rest of the labels');
    if (!/rest of the labels/i.test(await noticeText())) fail('the rest: notice "' + await noticeText() + '"');
    // 5) a backend that doesn't know printAddMany: the same print goes one by one, and from then on
    reset(); ctl.unknown = 1;
    await print(28, true);
    once(all28, 'unknown printAddMany');
    if (ctl.reqs.filter(r => r.op === 'printAddMany').length !== 1 || ctl.reqs.filter(r => r.op === 'printAdd').length !== 28) fail('unknown printAddMany: ' + JSON.stringify(ctl.reqs.map(r => r.op)));
    if (await t.ev('S.many') !== 0) fail('printAddMany is still used after "Unknown request."');
    reset();
    await print(3, true);
    if (ctl.reqs.some(r => r.op === 'printAddMany')) fail('printAddMany asked again after "Unknown request."');
    // 6) a ping or a sheet check without many (the live v11, or rolled back): off — one by one
    ctl.unknown = 0; ctl.many = 0;
    await t.ev('S.many = 1, api("ping").then(j => { idsSeen(j); return 1; })');
    if (await t.ev('S.many') !== 0) fail('a ping without many did not turn printAddMany off');
    await t.ev('S.many = 1, api("dayRows", { day: TODAY() }).then(j => { idsSeen(j, true); return 1; })');
    if (await t.ev('S.many') !== 0) fail('a sheet check without many did not turn printAddMany off');
    ctl.many = 1;
    await t.ev('api("dayRows", { day: TODAY() }).then(j => { idsSeen(j, true); return 1; })');
    if (await t.ev('S.many') !== 1) fail('a sheet check with many: 1 did not turn printAddMany on');
    // 7) a full queue answer (past max) is said, as with one by one
    await t.ev('S.many = 1, 1'); reset(); ctl.waiting = 201;
    await print(4, true);
    if (!/dropped/i.test(await noticeText())) fail('queue past its limit not said: "' + await noticeText() + '"');
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + (e && e.stack || e)); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
