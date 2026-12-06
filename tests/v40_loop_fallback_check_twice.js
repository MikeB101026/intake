// Paid twice with identical inputs, no tap: when the read done ahead can't be finished (here the combining call is
// refused once: "Claude is busy (rate limit)"), the box falls back to the full read (readOnce) — which sends the
// independent tracking check again: the same label crop, the same prompt, the same effort as the check already
// answered and paid for while shooting (pre.check). Its answer can only be the same.
// Expected (paid-call rule of the reads: no two paid requests with identical inputs for one box unless the operator
// tapped Read again; v40_reads_high_reuse / v40_reads_ahead_failed keep what was paid for): the full read reuses the
// check that was answered — one tracking-check request for this box, and the box is read all the same.
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_fallback_check_twice';
(async () => {
  let busy = 1;
  const ai = { hook: kind => (kind === 'merge' && busy-- > 0 ? { error: 'Claude is busy (rate limit). Try again in a minute.' } : undefined) };
  const { t, calls } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    const id = await R.shootBox(t, ['L1', 'A', 'B']);
    await R.settle(t, 500);
    const b = await R.box(t, id);
    if (b.customer !== 'JOHN SMITH' || !/ALPHA SHOE/.test(b.contents) || !/BRAVO SOCK/.test(b.contents)) fail('the box was not read after the fallback: ' + JSON.stringify({ v: b.view, c: b.contents, e: b.readError }));
    if (!calls.some(c => c.kind === 'main')) throw new Error('setup: no full read followed the refused merge: ' + calls.map(c => c.kind).join(' '));
    const checks = calls.filter(c => c.kind === 'verify'), same = checks.filter(c => c.key === checks[0].key);
    if (same.length > 1) fail(`the tracking check went out ${same.length} times with identical inputs (same crop, prompt and effort ${same[0].effort}); requests: ${calls.map(c => c.kind + ':' + c.effort).join(' ')}`);
    if (R.pageErrors(t).filter(e => !/busy/.test(e)).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
