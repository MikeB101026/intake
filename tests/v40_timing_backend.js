// Step times (owner, Dec 9 2026: "measure on real phones"), backend side, additive: every answer carries ms (the request's
// time in the backend); a send, a photo save, a claim and a sheet check carry t (ms per step: lock wait, sheet reads and
// writes, repeat check, free rows, read-back, cache…); a Claude call carries t.api (the API's own time), fast ('used',
// 'fell' when the fast try failed and the read went again at standard speed, 'no' when not asked) and calls (each try,
// with why it failed). Nothing else in the answers changes. Runs the real Code.gs in node (lib_g6).
const G = require('./lib_g6.js');
const NAME = 'v40_timing_backend';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
const num = v => typeof v === 'number' && isFinite(v) && v >= 0;
const OK = { content: [{ type: 'text', text: 'READ OK' }], model: 'claude-opus-5-5', stop_reason: 'end_turn', usage: { input_tokens: 1, speed: 'fast' } };
function claudeWorld(answers) {
  const be = G.loadBackend({}), calls = [];
  be.ctx.UrlFetchApp = { fetch(url, o) {
    const body = JSON.parse(o.payload), a = answers[Math.min(calls.length, answers.length - 1)];
    calls.push(body);
    const code = typeof a === 'number' ? a : a.code, json = typeof a === 'number' ? (a === 200 ? OK : { type: 'error', error: { type: 'rate_limit_error', message: 'fast mode rate limit ' + a } }) : a.json;
    return { getResponseCode: () => code, getContentText: () => JSON.stringify(json) };
  } };
  be.ctx.Utilities.sleep = () => {};
  return { be, calls };
}
try {
  const day = G.today();
  const be = G.idsBackend({ props: { NEXT_ROW: '101' } }), sh = be.sh, TAB = 'MAIN LOG (MBS)';
  G.fillLog(sh, 99, [day], 2);
  const C = (name, trk) => [name, trk, '1', '4', 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  // append: ms and its steps
  const ap = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'boxtime01', day, cells: C('TIMER', '1Z0000000000000T01') }] });
  if (!ap.placed || ap.placed.length !== 1) fail('setup: append ' + JSON.stringify(ap).slice(0, 200));
  if (!num(ap.ms)) fail('append: no ms ' + JSON.stringify(ap).slice(0, 200));
  const want = ['lock', 'end', 'repeat', 'free', 'write', 'back', 'cache'];
  if (!ap.t || want.some(k => !num(ap.t[k]))) fail('append: steps missing ' + JSON.stringify(ap.t));
  const P = ap.placed[0];
  // a repeat: still timed, still the same answer shape
  const rep = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'boxtime02', day, cells: C('AGAIN', '1Z0000000000000T01') }] });
  if (!rep.dupes || !num(rep.ms) || !rep.t || !num(rep.t.repeat)) fail('repeat answer: ' + JSON.stringify(rep).slice(0, 200));
  // photosId
  const ph = be.call({ op: 'photosId', stamp: P.stamp, tab: TAB, row: P.row, expect: C('TIMER', '1Z0000000000000T01'), photos: [{ label: 'LABEL 1', photoId: 'pt1', name: 'intake boxtime01 pt1.jpg', b64: Buffer.from('jpeg').toString('base64') }] });
  if (!ph.ok || !num(ph.ms) || !ph.t || ['row', 'drive', 'lock', 'write', 'back'].some(k => !num(ph.t[k]))) fail('photosId: ' + JSON.stringify(ph).slice(0, 300));
  // dayRows
  const dr = be.call({ op: 'dayRows', day });
  if (!Array.isArray(dr.rows) || !num(dr.ms) || !dr.t || !num(dr.t.read)) fail('dayRows: ' + JSON.stringify({ ms: dr.ms, t: dr.t }));
  // claim (keep: the one row carrying the code)
  const cl = be.call({ op: 'claim', mode: 'keep', tab: TAB, stamp: P.stamp, expectCells: C('TIMER', '1Z0000000000000T01') });
  if (!cl.ok || !num(cl.ms) || !cl.t || !num(cl.t.lock) || !num(cl.t.rest)) fail('claim: ' + JSON.stringify(cl).slice(0, 200));
  // a refusal is timed too, and keeps its code
  const no = be.call({ op: 'photosId', stamp: 'nobox00001.abcd', tab: TAB, row: 5, expect: C('X', 'Y'), photos: [] });
  if (no.code !== 'NO_ROW' || !num(no.ms)) fail('a refusal: ' + JSON.stringify(no));
  // ping and doGet carry ms only
  const pg = be.call({ op: 'ping' });
  if (pg.v !== 11 || !num(pg.ms)) fail('ping: ' + JSON.stringify(pg).slice(0, 200));

  // Claude: fast used
  const f1 = claudeWorld([200]), r1 = f1.be.call({ op: 'claude', prompt: 'p', images: ['AAAA'], system: 'RULES', effort: 'medium', waiting: true });
  if (r1.text !== 'READ OK' || r1.fast !== 'used' || !num(r1.ms) || !r1.t || !num(r1.t.api) || r1.t.tries !== 1 || !Array.isArray(r1.calls) || r1.calls[0].speed !== 'fast') fail('fast used: ' + JSON.stringify(r1).slice(0, 300));
  // the fast try failed (429): standard at once, and that is said (the hidden extra round trip)
  const f2 = claudeWorld([429, 200]), r2 = f2.be.call({ op: 'claude', prompt: 'p', images: ['AAAA'], system: 'RULES', effort: 'medium', waiting: true });
  if (r2.text !== 'READ OK' || r2.fast !== 'fell' || r2.t.tries !== 2 || r2.calls.length !== 2 || r2.calls[0].speed !== 'fast' || r2.calls[0].code !== 429 || !/rate limit/.test(r2.calls[0].why || '') || r2.calls[1].speed !== 'standard') fail('fast fell back: ' + JSON.stringify(r2).slice(0, 400));
  if (f2.calls.length !== 2 || f2.calls[0].speed !== 'fast' || f2.calls[1].speed) fail('the fallback itself changed: ' + JSON.stringify(f2.calls.map(c => c.speed || 'std')));
  // nobody waits: standard, not asked
  const f3 = claudeWorld([200]), r3 = f3.be.call({ op: 'claude', prompt: 'p', images: ['AAAA'], system: 'RULES', effort: 'medium', waiting: false });
  if (r3.fast !== 'no' || f3.calls[0].speed) fail('standard read: ' + JSON.stringify(r3).slice(0, 200));
  // the quick model (a sort): no fast mode, timed
  const f4 = claudeWorld([200]), r4 = f4.be.call({ op: 'claude', prompt: 'p', images: ['AAAA'], effort: 'low', fast: true, waiting: true });
  if (r4.fast !== 'no' || !num(r4.t.api) || f4.calls[0].model !== 'claude-haiku-5-5') fail('sort: ' + JSON.stringify(r4).slice(0, 200));
  // a failed call: still an error answer, timed
  const f5 = claudeWorld([{ code: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'bad key' } } }]), r5 = f5.be.call({ op: 'claude', prompt: 'p', images: [], effort: 'medium', waiting: false });
  if (!r5.error || !num(r5.ms)) fail('failed call: ' + JSON.stringify(r5));
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
G.report(NAME, ok, why);
