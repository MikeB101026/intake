// Recheck-4 #31: a numbered set of 28 labels goes 4 requests at a time. When one request failed, the phone said
// "Label didn't go" and turned Print back on while the other 3 senders kept queuing the rest; tapping Print again
// queued all 28 a second time (the laptop printed up to 27 labels twice). Now the first failure stops the senders,
// the print ends only when every request on its way has answered, the notice says which labels did not go, and the
// same Print tapped again sends only those.
// Recheck-4 #33 (phone side): the live v10 backend keeps 100 jobs and cuts the oldest waiting ones past that, answering
// waiting > 100; the phone now says so instead of "they print as soon as it starts".
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_platform_print_stop';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ctl = { jobs: [], failOnce: new Set(['6 / 28']), waiting: 0 };
  const backend = async (op, body) => {
    if (op !== 'printAdd') return null;
    await sleep(120);
    if (ctl.failOnce.has(body.piece)) { ctl.failOnce.delete(body.piece); return { error: 'The backend is busy. Try again in a moment.' }; }
    ctl.jobs.push(body.piece);
    return { ok: true, id: 'j' + ctl.jobs.length, waiting: ctl.waiting || ctl.jobs.length, printerOnline: !ctl.waiting };
  };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const noticeText = () => t.ev('document.querySelector("#notice").hidden ? "" : document.querySelector("#notice").textContent');
  try {
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev(`window.__pb = { id: 'print-box', row: { customer: 'ACME' } }; 1`);
    // 1) the set fails at 6 / 28
    await t.ev('printLabel(window.__pb, false, 28, true).then(() => 1)');
    const afterFirst = ctl.jobs.length, msg1 = await noticeText();
    const printingAfter = await t.ev('S.printing.has("print-box")');
    await sleep(1500);
    if (ctl.jobs.length !== afterFirst) fail(`labels kept going after the print reported its failure (${afterFirst} → ${ctl.jobs.length})`);
    if (printingAfter) fail('Print still marked busy after the print ended');
    if (!/6/.test(msg1) || !/busy/i.test(msg1) || /Sending labels/.test(msg1)) fail('notice after the failure does not say what did not go: "' + msg1 + '"');
    if (ctl.jobs.includes('6 / 28')) fail('setup: 6 / 28 should have failed');
    // 2) the same Print again: only what did not go is sent, so every label is queued exactly once
    await t.ev('printLabel(window.__pb, false, 28, true).then(() => 1)');
    const count = {}; for (const p of ctl.jobs) count[p] = (count[p] || 0) + 1;
    const twice = Object.keys(count).filter(p => count[p] > 1), missing = [];
    for (let i = 1; i <= 28; i++) if (!count[`${i} / 28`]) missing.push(i);
    if (twice.length) fail('labels queued twice: ' + twice.join(', '));
    if (missing.length) fail('labels never queued: ' + missing.join(', '));
    // 3) a third tap is a new print of the whole set (nothing was left over)
    ctl.jobs.length = 0;
    await t.ev('printLabel(window.__pb, false, 28, true).then(() => 1)');
    if (ctl.jobs.length !== 28) fail('a new print after a complete one did not send the whole set: ' + ctl.jobs.length);
    // 4) a plain 10-copy print (2 jobs of 5) whose second job fails: one job sent; the same print sends the other 5 only
    ctl.jobs.length = 0; ctl.failOnce.add('1 / 1');
    const plain = async () => { await t.ev('printLabel(window.__pb, false, 10, false).then(() => 1)'); };
    await plain();                                                       // (both jobs are '1 / 1': the first to arrive fails)
    const msg4 = await noticeText();
    if (ctl.jobs.length !== 1 || !/5 of 10/.test(msg4)) fail('10 copies, one job failing: ' + JSON.stringify({ jobs: ctl.jobs.length, msg4 }));
    await plain();
    if (ctl.jobs.length !== 2) fail('10 copies: the retry did not send just the missing job: ' + ctl.jobs.length);
    // 5) backend v10 queue past 100: the phone says the oldest waiting labels were dropped
    ctl.jobs.length = 0; ctl.waiting = 101;
    await t.ev('printLabel(window.__pb, false, 1, false).then(() => 1)');
    const msg5 = await noticeText();
    if (!/dropped/i.test(msg5)) fail('queue over 100 not reported: "' + msg5 + '"');
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + (e && e.stack || e)); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
