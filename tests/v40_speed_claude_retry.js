// Owner, 9 DEC 2026 (speed package, READ). R3: a read the API answers busy or failing (429, 500, 502, 503, 529, an
// "overloaded" error) is asked once more after ~1.5 s, never one it refused (400, 401, 403), and never more than once.
// R4: "warm" fills the prompt cache the way the reads use it: effort medium, in standard AND fast mode (a cache entry is
// used only by requests of the same speed and effort), max_tokens 0; fast only where a read would use fast mode. Models,
// effort levels, images and prompts of the reads are unchanged. Runs the real Code.gs in node with a fake UrlFetchApp.
const G = require('./lib_g6.js');
const NAME = 'v40_speed_claude_retry';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
const OK = { content: [{ type: 'text', text: 'READ OK' }], model: 'claude-opus-5-5', stop_reason: 'end_turn', usage: { input_tokens: 1 } };
function world(answers, props) {
  const be = G.loadBackend({ props: props || {} }), calls = [], slept = [];
  be.ctx.UrlFetchApp = { fetch(url, o) {
    const body = JSON.parse(o.payload), a = answers[Math.min(calls.length, answers.length - 1)];
    calls.push({ body, beta: o.headers['anthropic-beta'] || '' });
    const code = typeof a === 'number' ? a : a.code, json = typeof a === 'number' ? (a === 200 ? OK : { type: 'error', error: { type: a === 529 ? 'overloaded_error' : 'api_error', message: 'busy ' + a } }) : a.json;
    return { getResponseCode: () => code, getContentText: () => JSON.stringify(json) };
  } };
  be.ctx.Utilities.sleep = ms => slept.push(ms);
  return { be, calls, slept };
}
const read = (be, extra) => be.call(Object.assign({ op: 'claude', prompt: 'read the label', images: ['AAAA'], system: 'RULES', effort: 'medium', waiting: false }, extra || {}));
try {
  // R3: one retry on a busy / failing answer
  for (const code of [429, 500, 502, 503, 529]) {
    const w = world([code, 200]), r = read(w.be);
    if (r.error || r.text !== 'READ OK' || w.calls.length !== 2) fail(`${code}: not asked again once (${w.calls.length} calls) ${JSON.stringify(r).slice(0, 120)}`);
    if (w.slept.length !== 1 || w.slept[0] < 1000 || w.slept[0] > 2000) fail(`${code}: waited ${JSON.stringify(w.slept)} ms before asking again (want 1–2 s)`);
    if (JSON.stringify(w.calls[0].body) !== JSON.stringify(w.calls[1].body)) fail(`${code}: the retry asked something else`);
  }
  const over = world([{ code: 520, json: { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } } }, 200]), ro = read(over.be);
  if (ro.error || over.calls.length !== 2) fail('an overloaded error was not asked again: ' + over.calls.length);
  // never more than once
  const twice = world([529, 529, 200]), r2 = read(twice.be);
  if (!r2.error || twice.calls.length !== 2 || !/529/.test(r2.error)) fail(`two busy answers: ${twice.calls.length} calls, ${JSON.stringify(r2).slice(0, 120)}`);
  const rl = world([429, 429]), r3 = read(rl.be);
  if (!r3.error || !/rate limit/.test(r3.error) || rl.calls.length !== 2) fail('429 twice: ' + JSON.stringify(r3) + ' ' + rl.calls.length);
  // never a refused request
  for (const code of [400, 401, 403]) {
    const w = world([{ code, json: { type: 'error', error: { type: 'invalid_request_error', message: 'no (overloaded words in a 4xx do not count)' } } }, 200]), r = read(w.be);
    if (!r.error || w.calls.length !== 1 || w.slept.length) fail(`${code} was asked again (${w.calls.length} calls)`);
  }
  // fast mode: a failed fast read falls back to standard at once (as before); a busy standard answer then gets its one retry
  const fast = world([529, 529, 200]), rf = read(fast.be, { waiting: true });
  if (rf.error || fast.calls.length !== 3 || fast.calls[0].body.speed !== 'fast' || fast.calls[1].body.speed || fast.calls[2].body.speed) fail('fast fallback + retry: ' + JSON.stringify(fast.calls.map(c => c.body.speed || 'std')) + ' ' + JSON.stringify(rf).slice(0, 100));
  // the reads themselves are unchanged
  const plain = world([200]); read(plain.be, { effort: 'high' });
  const b = plain.calls[0].body;
  if (b.model !== 'claude-opus-5-5' || b.max_tokens !== 16000 || b.output_config.effort !== 'high' || b.speed || b.messages[0].content[0].type !== 'image' || b.system[0].text !== 'RULES') fail('a read changed: ' + JSON.stringify(b).slice(0, 300));
  const sort = world([200]); read(sort.be, { fast: true, waiting: true });
  if (sort.calls[0].body.model !== 'claude-haiku-5-5' || sort.calls[0].body.output_config.effort !== 'low' || sort.calls[0].body.speed) fail('a sort changed: ' + JSON.stringify(sort.calls[0].body).slice(0, 200));

  // R4: warm, standard and fast, effort medium, max_tokens 0, the same cached system block as the reads
  const warm = world([200, 200]), wr = warm.be.call({ op: 'warm', system: 'RULES' });
  const speeds = warm.calls.map(c => c.body.speed || 'standard').sort().join();
  if (!wr.ok || warm.calls.length !== 2 || speeds !== 'fast,standard') fail('warm calls: ' + JSON.stringify(warm.calls.map(c => c.body)).slice(0, 300));
  for (const c of warm.calls) {
    if (c.body.max_tokens !== 0 || !c.body.output_config || c.body.output_config.effort !== 'medium' || c.body.model !== 'claude-opus-5-5') fail('warm body: ' + JSON.stringify(c.body).slice(0, 200));
    if (JSON.stringify(c.body.system) !== JSON.stringify([{ type: 'text', text: 'RULES', cache_control: { type: 'ephemeral' } }])) fail('warm system block differs from the reads\'');
    if (c.body.speed === 'fast' && !/fast-mode-2026-02-01/.test(c.beta)) fail('fast warm without the fast-mode beta');
  }
  // the same system block as a read a worker waits on (fast, effort medium) and one nobody waits on (standard)
  const same = world([200, 200]); read(same.be, { waiting: true }); read(same.be, { waiting: false });
  const pick = (arr, f) => arr.find(c => !!c.body.speed === f).body, key = x => JSON.stringify([x.model, x.system, x.output_config.effort, x.speed || '', x.fallbacks]);
  for (const f of [true, false]) if (key(pick(warm.calls, f)) !== key(pick(same.calls, f))) fail(`warm ${f ? 'fast' : 'standard'} differs from the read: ${key(pick(warm.calls, f))} vs ${key(pick(same.calls, f))}`);
  // SPEED normal (fast mode off): standard only; a warm failure is said, never retried (best effort)
  const normal = world([200], { SPEED: 'normal' }), wn = normal.be.call({ op: 'warm', system: 'RULES' });
  if (!wn.ok || normal.calls.length !== 1 || normal.calls[0].body.speed) fail('SPEED normal warm: ' + normal.calls.length);
  const busy = world([529], { SPEED: 'normal' }), wb = busy.be.call({ op: 'warm', system: 'RULES' });
  if (wb.ok !== false || busy.calls.length !== 1) fail('a busy warm was retried or not said: ' + JSON.stringify(wb) + ' ' + busy.calls.length);
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
G.report(NAME, ok, why);
