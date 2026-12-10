// Faster sends (9 DEC 2026), warm both modes (v40's R4): the camera's warm loads the rules for fast mode too (the reads go
// at fast speed and fast mode keeps its own prompt cache), fast first, then standard as before; the answer is as before
// ({ok, usage}: the standard one's). A fast warm that fails never switches fast mode off for the reads (no fastOff) and is
// not tried again at standard (the standard warm follows anyway). SPEED normal, a non-Opus MODEL or fastOff: standard only.
'use strict';
const { G, NEW, mk } = require('./lib_v39fast.js');
const NAME = 'v39_fast_warm';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
function be(props, codeFor) {
  const b = mk(NEW, props), sent = [];
  b.ctx.UrlFetchApp = { fetch: (url, o) => { const body = JSON.parse(o.payload); sent.push(body); const code = codeFor(body);
    return { getResponseCode: () => code, getContentText: () => JSON.stringify(code === 200 ? { usage: { cache_creation_input_tokens: 9 }, content: [] } : { error: { message: 'nope' } }) }; } };
  b.sent = sent;
  return b;
}
try {
  const a = be({}, () => 200);
  const r = a.call({ op: 'warm', system: 'RULES' });
  if (a.sent.length !== 2 || a.sent[0].speed !== 'fast' || a.sent[1].speed !== undefined) fail('warm sent ' + JSON.stringify(a.sent.map(x => x.speed || 'standard')));
  if (a.sent.some(x => x.max_tokens !== 0 || x.system[0].text !== 'RULES' || !x.system[0].cache_control)) fail('a warm is not a cached rules block with max_tokens 0');
  if (JSON.stringify(r) !== JSON.stringify({ ok: true, usage: { cache_creation_input_tokens: 9 } })) fail('the answer changed: ' + JSON.stringify(r));
  const b = be({}, x => x.speed === 'fast' ? 400 : 200);
  const r2 = b.call({ op: 'warm', system: 'RULES' });
  if (b.cache.get('fastOff')) fail('a failing fast warm switched fast mode off for the reads');
  if (b.sent.length !== 2 || !r2.ok) fail('a failing fast warm: ' + JSON.stringify({ sent: b.sent.map(x => x.speed || 'standard'), r2 }));
  for (const [props, pre] of [[{ SPEED: 'normal' }, null], [{ MODEL: 'claude-sonnet-5-5' }, null], [{}, 'fastOff']]) {
    const c = be(props, () => 200);
    if (pre) c.cache.put(pre, '1', 3600);
    c.call({ op: 'warm', system: 'RULES' });
    if (c.sent.length !== 1 || c.sent[0].speed) fail('fast mode off (' + JSON.stringify(props) + (pre || '') + '): sent ' + JSON.stringify(c.sent.map(x => x.speed || 'standard')));
  }
  const d = be({}, () => 200);
  if (JSON.stringify(d.call({ op: 'warm' })) !== JSON.stringify({ ok: true }) || d.sent.length) fail('a warm without rules');
  // a read that fails in fast mode still falls back and switches it off for an hour, as before
  const e = be({}, x => x.speed === 'fast' ? 400 : 200);
  e.call({ op: 'claude', prompt: 'x', images: [] });
  if (!e.cache.get('fastOff') || e.sent.length !== 2) fail('a read\'s fast fallback changed');
} catch (err) { fail('exception: ' + (err && err.stack || err)); }
G.report(NAME, ok, why);
