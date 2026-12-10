// Faster sends (9 DEC 2026), timing record: each request's step times are kept in the script cache (STEPS, 6 hours, the
// last 150), the print helper's requests left out, and read with listSteps() from the editor. Times, request kinds and
// counts only: never a customer name, tracking number, box id, label id, access code or error text, whatever the request
// carried (an unknown op is kept as "other"). The answers are exactly the live backend's (git 14eb498): no time fields
// added. A send's steps: lock, end, repeat, labels, write …; the repeat check's note says find off / on.
'use strict';
const { G, NEW, OLD, MAIN, mk, device, stripAns } = require('./lib_v39fast.js');
const NAME = 'v39_fast_steps';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
const day = G.today();
function world(src, props = {}) {
  const be = mk(src, Object.assign({ NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) }, props));
  G.sepRow(be.sh, 99, day);
  be.dev = device(be, 'a1b2c3d4e5f6', '');
  return be;
}
const SECRETS = ['ZELDA QUIMBY', '1ZSECRET77665544332', 'boxsecretid42', 'VENDOR SECRETCO', 'MOONCHEESE', 'a1b2c3d4e5f6', 'tok'];
const reqs = be => [
  { op: 'ping' },
  { op: 'append', checkDupes: true, rows: [{ id: 'boxsecretid42', day, cells: ['Zelda Quimby', '1ZSECRET77665544332', '1', '2', 'Vendor Secretco', 'NO INVOICE', 'MOONCHEESE'], print: [{ piece: '1 / 1', copies: 1 }] }] },
  { op: 'append', checkDupes: true, rows: [{ id: 'boxsecretid43', day, cells: ['Zelda Quimby', '1ZSECRET77665544332', '1', '2', 'Vendor Secretco', 'NO INVOICE', 'MOONCHEESE'] }] },   // a repeat
  { op: 'append', rows: [{ id: 'boxsecretid44', day, cells: ['Zelda Quimby', '1ZSECRET77665544332', '1', '2', 'Vendor Secretco', 'NO INVOICE', 'MOONCHEESE'] }] },                    // an error naming it
  { op: 'dupes', trackings: ['1ZSECRET77665544332'] },
  { op: 'update', row: 100, expectTracking: '1ZSECRET77665544332', cells: ['Zelda Quimby', '1ZSECRET77665544332', '2', '2', 'Vendor Secretco', 'NO INVOICE', 'MOONCHEESE'] },
  { op: 'dayRows', day },
  { op: 'dayRows', day, token: be.dev.token },
  { op: 'printAdd', name: 'Zelda Quimby', piece: '1 / 1', copies: 1 },
  { op: 'printPeek' }, { op: 'printTake' }, { op: 'printWait', wait: 1 }, { op: 'printDone', ids: ['x'] },
  { op: 'MOONCHEESE' },
  { op: 'dupes', token: 'wrongtokenMOONCHEESE', trackings: ['1ZSECRET77665544332'] },
];
try {
  const A = world(OLD), B = world(NEW);
  const ra = reqs(A), rb = reqs(B);
  for (let i = 0; i < ra.length; i++) {
    const oa = A.call(ra[i]), ob = B.call(rb[i]);
    const st = o => JSON.stringify(o, (k, v) => (k === 'id' && typeof v === 'string') || (k === 'at' && typeof v === 'number') ? undefined : v);   // (a label job's random id and time)
    if (st(oa) !== st(ob)) fail(`#${i} ${ra[i].op}: the answer differs from the live backend: ${JSON.stringify(oa).slice(0, 200)} | ${JSON.stringify(ob).slice(0, 200)}`);
    if ('ms' in ob || 't' in ob) fail(`#${i}: time fields added to the answer`);
  }
  const raw = B.cache.get('STEPS') || '';
  const steps = JSON.parse(raw || '[]');
  for (const s of SECRETS) if (raw.toUpperCase().includes(s.toUpperCase())) fail('STEPS holds "' + s + '"');
  if (/\d{6}/.test(raw.replace(/"(ms|at|t)":/g, ''))) {
    const nums = raw.match(/\d{6,}/g) || [];
    if (nums.some(n => n.length > 7)) fail('STEPS holds a long number: ' + nums.join(','));
  }
  const ops = steps.map(s => s.op);
  if (ops.some(o => /^print(Peek|Take|Wait|Done)$/.test(o))) fail('the print helper\'s requests were kept: ' + ops.join(','));
  const want = ['ping', 'append', 'append', 'append', 'dupes', 'update', 'dayRows', 'dayRows', 'printAdd', 'other', 'dupes'];
  if (ops.join() !== want.join()) fail('kept ops: ' + ops.join());
  const keys = new Set(); steps.forEach(s => Object.keys(s).forEach(k => keys.add(k)));
  for (const k of keys) if (!['at', 'op', 'n', 'ms', 't', 'x', 'err'].includes(k)) fail('unexpected field ' + k);
  steps.forEach(s => { if (s.err !== undefined && s.err !== 1) fail('err is not just 1'); Object.keys(s.t || {}).forEach(k => { if (!/^[a-z]+$/.test(k) || typeof s.t[k] !== 'number') fail('a step name or time is not fixed: ' + k); }); });
  const send = steps[1];
  if (!send.t || !['lock', 'end', 'repeat', 'labels', 'write'].every(k => typeof send.t[k] === 'number')) fail('a send\'s steps: ' + JSON.stringify(send));
  if (!(send.x && send.x.find === 'off') || send.n !== 1) fail('a send\'s notes: ' + JSON.stringify(send));
  if (!steps[3].err || !steps[10].err || steps[1].err) fail('err marks: ' + steps.map(s => s.err || 0).join());
  if (steps[7].x && steps[7].x.hit !== 1) fail('the kept dayRows answer is not noted');
  // the last 150 only; listSteps() logs them, one line each
  for (let i = 0; i < 160; i++) B.call({ op: 'ping' });
  const kept = JSON.parse(B.cache.get('STEPS'));
  if (kept.length !== 150 || kept.some(s => s.op !== 'ping')) fail('kept ' + kept.length);
  B.logged.length = 0;
  B.ctx.listSteps();
  if (B.logged.length !== 150) fail('listSteps logged ' + B.logged.length);
  // a cache that fails never breaks a request
  B.cache.fail = true;
  const p = B.call({ op: 'dupes', trackings: ['1ZOTHER0000000000001'] });
  B.cache.fail = false;
  if (p.error) fail('a failing cache broke a request: ' + p.error);
  // the editor function is not named after the word that makes Apps Script ask for a UI permission (see pairStart_)
  if (/\bshow[A-Z]\w*\s*\(/.test(NEW)) fail('a function named show…');
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
G.report(NAME, ok, why);
