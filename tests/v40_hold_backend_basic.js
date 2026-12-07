// SPEC-HOLD 7.2 B1: a hold and its release on the real Code.gs. Row 101 carries the box's code and the office's own
// colors (C #fff2cc, AV #d9ead3) and note ("call first"). The backend says it has holds (doGet, ping, dayRows, locate:
// hold 1). A hold makes A..BJ of row 101 solid red (and nothing else: not BK, no value, no other row) and adds a HELD block
// under the office's note; the record keeps the colors it painted over. Every phone's sheet check sees it. The same key
// again writes nothing. Release puts back the office's colors and "no fill" elsewhere, adds a RELEASED line, ends the
// record; a retry of either is answered "released" and writes nothing. A tap made 20 minutes ago (no signal) shows its
// own time in the HELD line. HOLD_COLOR is normalized (or ignored), so a release always finds its red. The list of
// ended holds stays small.
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_basic'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const shown = d => String(d).toUpperCase();          // the fake's Utilities.formatDate is String(date); the backend uppercases it
try {
  const { be, sh, day, boxes, b } = H.setup();
  const s = b.stamp, R = 101;
  if (b.row !== R) throw new Error('setup: box on row ' + b.row);
  // flags
  eq(JSON.parse(be.ctx.__api.doGet().s).hold, 1, 'doGet hold flag');
  eq(be.call({ op: 'ping' }).hold, 1, 'ping hold flag');
  eq(be.call({ op: 'dayRows', day }).hold, 1, 'dayRows hold flag');
  eq(be.call({ op: 'locate', tab: H.MAIN, stamps: [s] }).hold, 1, 'locate hold flag');
  const vals = r => JSON.stringify([...sh.rowCopy(r)].map(([c, v]) => [c, v instanceof Date ? +v : v]));
  const around = [99, 100, 102].map(r => [H.bgs(sh, r), H.noteAt(sh, r)]), v101 = vals(R), bk = sh.id(R);
  // hold
  const k1 = H.key();
  const h = H.holdCall(be, s, { key: k1, expect: b.exp, why: ['Damaged', 'Wrong count', 'Bogus'], text: ' corner\n crushed ' });
  if (!h.ok) fail('hold: ' + JSON.stringify(h));
  else {
    eq([h.row, h.hold.why, h.hold.txt, h.hold.by, h.hold.painted, h.hold.k], [R, ['Damaged', 'Wrong count'], 'corner crushed', 'main code', 1, k1], 'hold answer');
    if ('bg' in h.hold || 'c' in h.hold || 'hdr' in h.hold) fail('the answer carries the record\'s colors or header: ' + Object.keys(h.hold).join(','));
  }
  if (!H.allRed(sh, R)) fail('row 101 not all red: ' + JSON.stringify(H.bgs(sh, R)));
  eq(sh.bg(R, 63), '#ffffff', 'BK background'); eq(sh.id(R), bk, 'BK value'); eq(vals(R), v101, 'A–BK values');
  eq([99, 100, 102].map(r => [H.bgs(sh, r), H.noteAt(sh, r)]), around, 'rows 99, 100, 102');
  const when = h.hold && h.hold.when;
  eq(H.noteAt(sh, R), `call first\n\nHELD ${when} · main code · ${b.exp[1]}\nDamaged, Wrong count: corner crushed`, 'the note');
  const rec = H.holdRec(be, s);
  eq(rec && [rec.painted, rec.row, rec.c, rec.k], [1, R, H.RED, k1], 'the record');
  eq(rec && rec.bg, [['#ffffff', 2], ['#fff2cc', 1], ['#ffffff', 44], ['#d9ead3', 1], ['#ffffff', 14]], 'the record\'s run-length originals');
  // reads
  const dr = be.call({ op: 'dayRows', day }).rows || [];
  eq(dr.map(r => [r.row, r.hold ? r.hold.k : null]), [[100, null], [101, k1], [102, null]], 'dayRows rows with hold');
  const loc = (be.call({ op: 'locate', tab: H.MAIN, stamps: [s, boxes[0].stamp] }).at || {});
  eq([((loc[s] || [])[0] || {}).hold ? loc[s][0].hold.k : null, ((loc[boxes[0].stamp] || [])[0] || {}).hold || null], [k1, null], 'locate entries with hold');
  // again
  const again = H.holdCall(be, s, { key: k1, expect: b.exp });
  if (!again.ok || !again.again || again.row !== R) fail('same key again: ' + JSON.stringify(again));
  if (!H.wroteNothing(be)) fail('same key again wrote something');
  // release
  const rel = H.relCall(be, s, { key: k1, expect: b.exp });
  eq([rel.ok, rel.row, rel.hold, rel.restored, rel.kept], [true, R, null, 62, 0], 'release answer');
  eq(H.bgs(sh, R), H.officeBgs(), 'colors after release');
  if (!/\nRELEASED [^\n]+ · main code$/.test(H.noteAt(sh, R)) || !H.noteAt(sh, R).startsWith('call first\n\nHELD ')) fail('note after release: ' + JSON.stringify(H.noteAt(sh, R)));
  if (H.holdRec(be, s)) fail('the record is still there after release');
  if (!H.doneKeys(be).includes(k1)) fail('HOLDS_DONE lacks the released key');
  // again, after release
  const rel2 = H.relCall(be, s, { key: k1, expect: b.exp });
  if (!rel2.ok || !rel2.released || !rel2.released.when || rel2.released.by !== 'main code' || rel2.hold !== null) fail('release again: ' + JSON.stringify(rel2));
  if (!H.wroteNothing(be)) fail('release again wrote something');
  const back = H.holdCall(be, s, { key: k1, expect: b.exp });
  if (!back.ok || !back.released || back.hold) fail('hold with the released key: ' + JSON.stringify(back));
  if (!H.wroteNothing(be) || H.anyRed(sh, R) || H.holdRec(be, s)) fail('hold with the released key wrote something');
  // a new hold
  const k2 = H.key(), h2 = H.holdCall(be, s, { key: k2, expect: b.exp, why: ['Wrong label'] });
  if (!h2.ok || !H.allRed(sh, R)) fail('a new hold: ' + JSON.stringify(h2));
  const blocks = H.noteAt(sh, R).split('\n\nHELD ');
  if (blocks.length !== 3 || !/^.+ · main code · 1Z\d+\nWrong label$/.test(blocks[2]) || !/\nRELEASED /.test(blocks[1])) fail('second HELD block: ' + JSON.stringify(H.noteAt(sh, R)));
  // late tap (no signal at the tap): its own time, then when it reached the sheet
  {
    const x = H.setup({ office: false }), s2 = x.b.stamp, tap = Date.now() - 20 * 60000;
    const r = H.holdCall(x.be, s2, { expect: x.b.exp, tap });
    const line = H.noteAt(x.sh, 101).split('\n')[0], m = line.match(/^HELD (.+) \(in the sheet (.+)\) · main code · /);
    if (!r.ok || !m || m[1] !== shown(new Date(tap))) fail('late tap HELD line: ' + JSON.stringify(line) + ' tap ' + shown(new Date(tap)));
    if (r.hold && r.hold.when !== shown(new Date(tap))) fail('late tap when: ' + r.hold.when);
    for (const [what, t2] of [['future', Date.now() + 10 * 60000], ['40 days ago', Date.now() - 40 * 86400000]]) {
      const y = H.setup({ office: false }), r2 = H.holdCall(y.be, y.b.stamp, { expect: y.b.exp, tap: t2 }), l2 = H.noteAt(y.sh, 101).split('\n')[0];
      if (!r2.ok || /in the sheet/.test(l2) || l2.includes(shown(new Date(t2)))) fail(`a tap ${what}: ${JSON.stringify(l2)}`);
    }
  }
  // HOLD_COLOR
  for (const [prop, want] of [['red', '#ff0000'], ['xyz', '#ff0000'], [' #FF6666 ', '#ff6666'], ['#f66', '#ff6666']]) {
    const x = H.setup({ props: { HOLD_COLOR: prop } }), k = H.key();
    const r = H.holdCall(x.be, x.b.stamp, { key: k, expect: x.b.exp });
    if (!r.ok || !H.allRed(x.sh, 101, want)) { fail(`HOLD_COLOR ${JSON.stringify(prop)}: painted ${x.sh.bg(101, 1)} (${r.error || 'ok'})`); continue; }
    const q = H.relCall(x.be, x.b.stamp, { key: k, expect: x.b.exp });
    if (!q.ok || q.restored !== 62 || JSON.stringify(H.bgs(x.sh, 101)) !== JSON.stringify(H.officeBgs())) fail(`HOLD_COLOR ${JSON.stringify(prop)}: release left ${JSON.stringify([...new Set(H.bgs(x.sh, 101))])}`);
  }
  // the list of ended holds stays small
  {
    const x = H.setup({ office: false });
    let last = '';
    for (let i = 0; i < 100; i++) {
      const bx = x.boxes[i % 3], k = H.key();
      const a = H.holdCall(x.be, bx.stamp, { key: k, expect: bx.exp }), c = H.relCall(x.be, bx.stamp, { key: k, expect: bx.exp });
      if (!a.ok || !c.ok) { fail(`cycle ${i}: ${JSON.stringify(a.error || c.error)}`); break; }
      last = k;
    }
    const done = String(x.be.props.get('HOLDS_DONE') || '');
    if (done.length > 8000) fail('HOLDS_DONE is ' + done.length + ' characters');
    const lastBox = x.boxes[99 % 3], r = H.holdCall(x.be, lastBox.stamp, { key: last, expect: lastBox.exp });
    if (!r.released) fail('the newest released key no longer answers released: ' + JSON.stringify(r));
    if (H.holdProps(x.be).length) fail('HOLD_ properties left: ' + H.holdProps(x.be).join(','));
  }
  if (be.violations.length) fail('harness invariant: ' + be.violations.join(' | '));
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
