// recheck-4 #34: a read done ahead while shooting that failed (here: Claude busy once on contents photo C) is not kept:
// Finish reads that one photo again and combines the results — not a full read of every photo, throwing away the label,
// its tracking check and the other photos' reads already paid for. The same for a label read that failed: a later read
// of the box starts the label again (before: every later read of the box fell back to a full read, for the whole session).
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_reads_ahead_failed';
(async () => {
  const ctl = {}, failOnce = new Set(['item:C', 'label:L2']);
  ctl.hook = async (kind, ids) => { const k = kind + ':' + ids[0]; if (failOnce.has(k)) { failOnce.delete(k); return { error: 'Claude is busy (rate limit). Try again in a minute. (test)' }; } };
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`S.autoSend = false, 1`);
    const finish = async (shapes, failed) => {
      for (const s of shapes) await L.phonePhoto(t, s);
      const id = await t.ev('S.current');
      for (let i = 0; i < 100 && failOnce.has(failed); i++) await L.sleep(100);   // the read ahead failed while shooting
      if (failOnce.has(failed)) throw new Error('setup: ' + failed + ' was not read ahead');
      await t.page.waitForTimeout(400);
      const n0 = ctl.log.length;
      await t.page.click('#curFinish');
      await L.waitIdle(t);
      const after = ctl.log.slice(n0).map(x => x.kind + ':' + x.ids.join('+'));
      const b = await t.ev(`JSON.stringify((b => ({ ahead: !!(b.read || {}).ahead, status: b.status, customer: b.row.customer, contents: b.row.contents }))(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
      return { after, b };
    };
    // 1) contents photo C's read failed while shooting
    const r1 = await finish(['L1', 'A', 'B', 'C'], 'item:C');
    if (r1.after.some(k => /^(main|label|verify):/.test(k)) || !r1.after.includes('item:C') || r1.after.filter(k => /^item:/.test(k)).length !== 1) fail('(1) after Finish: ' + JSON.stringify(r1.after) + ' (expected item:C and the merge only)');
    if (!r1.b.ahead || !/CHARLIE LAMP/.test(r1.b.contents) || r1.b.customer !== 'JOHN SMITH') fail('(1) box: ' + JSON.stringify(r1.b));
    // 2) the label read failed while shooting
    const r2 = await finish(['L2', 'D', 'E'], 'label:L2');
    if (r2.after.some(k => /^(main|item|verify):/.test(k)) || r2.after.filter(k => /^label:/.test(k)).length !== 1) fail('(2) after Finish: ' + JSON.stringify(r2.after) + ' (expected the label and the merge only)');
    if (!r2.b.ahead || r2.b.customer !== 'MARY JONES') fail('(2) box: ' + JSON.stringify(r2.b));
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
