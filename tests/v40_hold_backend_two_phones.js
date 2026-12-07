// SPEC-HOLD 7.2 B4: several phones and one held box. A second phone's hold only adds an ALSO line to the note (no color
// written); its retry is "again"; it may release the hold (its key is one of the hold's). A phone's lost-answer retry of
// a hold released since is answered "released" and writes nothing, also once another phone holds the box again — and a
// release by that old key is refused (HOLD_CHANGED). If the office took the red off by hand, a new hold paints the row
// again and the note says so. The record keeps the last 10 other phones, the note all of them. Who held is the device's
// own name from its record, never a name the request gives.
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_two_phones'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const x = H.setup(), { be, sh } = x, s = x.b.stamp, exp = x.b.exp;
  const A = G.device(be, '', 'Dock phone'), B = G.device(be, '', 'Phone 2'), C = G.device(be, '', 'Office phone');
  const a = H.key(), b = H.key(), c = H.key(), e = H.key();
  const ha = H.holdCall(be, s, { token: A.token, key: a, expect: exp, why: ['Damaged'], text: 'corner crushed', by: 'Somebody Else' });
  if (!ha.ok || ha.hold.by !== 'Dock phone') fail('A holds: ' + JSON.stringify(ha).slice(0, 200));
  const hb = H.holdCall(be, s, { token: B.token, key: b, expect: exp, why: ['Missing items'], text: '' });
  if (!hb.ok || !hb.added || hb.hold.k !== a) fail('B holds: ' + JSON.stringify(hb).slice(0, 200));
  if ((be.lastAudit.fmtWrites || []).some(f => f.kind === 'bg')) fail('B\'s hold wrote colors');
  const note = H.noteAt(sh, 101);
  if ((note.match(/\n\nHELD /g) || []).length !== 1 || !/\nALSO [^\n]+ · Phone 2: Missing items$/.test(note) || !/· Dock phone · /.test(note)) fail('note after B: ' + JSON.stringify(note));
  const rec = H.holdRec(be, s);
  if (!rec || rec.k !== a || (rec.also || []).length !== 1 || rec.also[0].k !== b || rec.also[0].by !== 'Phone 2') fail('record after B: ' + JSON.stringify(rec).slice(0, 300));
  const hb2 = H.holdCall(be, s, { token: B.token, key: b, expect: exp, why: ['Missing items'] });
  if (!hb2.again || !H.wroteNothing(be)) fail('B\'s retry: ' + JSON.stringify(hb2).slice(0, 160));
  const rb = H.relCall(be, s, { token: B.token, key: b, expect: exp });
  if (!rb.ok || rb.row !== 101 || H.anyRed(sh, 101) || H.holdRec(be, s)) fail('B releases: ' + JSON.stringify(rb));
  const ra = H.holdCall(be, s, { token: A.token, key: a, expect: exp });
  if (!ra.released || ra.hold !== null || !H.wroteNothing(be) || H.anyRed(sh, 101)) fail('A\'s lost-answer retry after release: ' + JSON.stringify(ra));
  const hc = H.holdCall(be, s, { token: C.token, key: c, expect: exp, why: ['Wrong label'] });
  if (!hc.ok || hc.added || !H.allRed(sh, 101)) fail('C holds again: ' + JSON.stringify(hc).slice(0, 160));
  const n0 = H.noteAt(sh, 101), ra2 = H.holdCall(be, s, { token: A.token, key: a, expect: exp });
  if (!ra2.released || !ra2.hold || ra2.hold.k !== c || !H.wroteNothing(be) || H.noteAt(sh, 101) !== n0) fail('A\'s retry while C holds: ' + JSON.stringify(ra2).slice(0, 200));
  const rx = H.relCall(be, s, { token: A.token, key: a, expect: exp });
  if (rx.code !== 'HOLD_CHANGED' || !H.allRed(sh, 101) || !H.holdRec(be, s)) fail('A releases with its old key: ' + JSON.stringify(rx).slice(0, 160));
  // the office takes the red off by hand
  sh.paint(101, 1, 62, '#ffffff'); sh.paint(101, 3, 3, '#fff2cc');
  const he = H.holdCall(be, s, { token: B.token, key: e, expect: exp, why: ['Opened/customs'] });
  if (!he.ok || he.added || he.hold.k !== e || !H.allRed(sh, 101)) fail('B holds after the office took the red off: ' + JSON.stringify(he).slice(0, 200));
  const n2 = H.noteAt(sh, 101);
  if (!/\nRELEASED in the sheet \(red taken off by hand\), seen [^\n]+\n\nHELD [^\n]+ · Phone 2 · /.test(n2)) fail('note after the office\'s recolor: ' + JSON.stringify(n2));
  if (!H.holdCall(be, s, { token: C.token, key: c, expect: exp }).released) fail('C\'s key after the office\'s recolor is not answered released');
  const re = H.relCall(be, s, { token: B.token, key: e, expect: exp });
  if (!re.ok || sh.bg(101, 3) !== '#fff2cc' || H.anyRed(sh, 101)) fail('release after the office\'s recolor: ' + JSON.stringify(re) + ' C ' + sh.bg(101, 3));
  // the same phone holds again in the same minute after the office took the red off: its HELD line is the same as the
  // ended hold's, and the new hold still writes its own block
  {
    const y = H.setup({ office: false }), D = G.device(y.be, '', 'Dock phone'), k1 = H.key(), k2 = H.key();
    y.be.ctx.Utilities.formatDate = () => '7 Dec 2026 14:32';   // (one minute for both holds: the same header)
    if (!H.holdCall(y.be, y.b.stamp, { token: D.token, key: k1, expect: y.b.exp, why: ['Damaged'] }).ok) fail('same minute: first hold');
    y.sh.paint(101, 1, 62, '#ffffff');
    const r = H.holdCall(y.be, y.b.stamp, { token: D.token, key: k2, expect: y.b.exp, why: ['Wrong label'] });
    const nt = H.noteAt(y.sh, 101);
    if (!r.ok || !H.allRed(y.sh, 101) || (nt.match(/(^|\n)HELD 7 DEC 2026 14:32 · Dock phone · /g) || []).length !== 2 || !/\nRELEASED in the sheet \(red taken off by hand\), seen [^\n]+\n\nHELD [^\n]+\nWrong label$/.test(nt)) fail('same minute: ' + JSON.stringify(nt));
  }
  // 12 phones
  {
    const y = H.setup({ office: false }), phones = Array.from({ length: 12 }, (_, i) => G.device(y.be, '', 'Phone ' + (i + 1)));
    phones.forEach((p, i) => { const r = H.holdCall(y.be, y.b.stamp, { token: p.token, expect: y.b.exp, why: ['Damaged'], text: 'x'.repeat(300) }); if (!r.ok) fail('phone ' + (i + 1) + ': ' + JSON.stringify(r).slice(0, 120)); });
    const v = y.be.props.get(H.holdKey(y.b.stamp)) || '', r = JSON.parse(v || '{}');
    if ((r.also || []).length !== 10 || r.also[9].by !== 'Phone 12' || r.also[0].by !== 'Phone 3') fail('also kept: ' + JSON.stringify((r.also || []).map(q => q.by)));
    if (v.length > 9000) fail('record is ' + v.length + ' characters');
    const nt = H.noteAt(y.sh, 101);
    if ((nt.match(/^HELD /gm) || []).length !== 1 || (nt.match(/^ALSO /gm) || []).length !== 11) fail('note lines for 12 phones: ' + nt.split('\n').length);
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
