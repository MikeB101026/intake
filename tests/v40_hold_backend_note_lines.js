// SPEC-HOLD 7.2 B9 (2.6 ownNote_): the hold's own note block is told by its HELD header line, and only the lines the
// backend writes after the reason line end it. A reason typed in capitals that starts like an end line ("HELD AT DOCK…",
// "RELEASED seal broken", "NOT HELD by customs yet?", no quick reason picked), or a line the office adds under it ("HELD
// UNTIL FRIDAY", "RELEASED TO DRIVER?"), never makes the block look ended: a second phone's hold adds one ALSO line (the
// HELD block is never written twice), release adds its RELEASED line, "Not this box" its NOT HELD line, and a held row
// cleared as a whole is still recognised as its own (cleaned, not "may still be red").
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_note_lines'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const count = (s, sub) => s.split(sub).length - 1;
const TEXTS = ['HELD AT DOCK, box wet', 'RELEASED seal broken', 'NOT HELD by customs yet?'];
try {
  // a typed reason only: ALSO, then release
  for (const text of TEXTS) {
    const x = H.setup({ office: false }), b = x.b, k = H.key();
    const h = H.holdCall(x.be, b.stamp, { key: k, expect: b.exp, why: [], text });
    if (!h.ok || h.hold.txt !== text) { fail(`${text}: hold ${JSON.stringify(h).slice(0, 160)}`); continue; }
    const hdr = (H.holdRec(x.be, b.stamp) || {}).hdr || '?';
    const dev = G.device(x.be, '', 'Phone 2');
    const h2 = H.holdCall(x.be, b.stamp, { token: dev.token, expect: b.exp, why: ['Damaged'] });
    const n1 = H.noteAt(x.sh, 101);
    if (!h2.ok || !h2.added) fail(`${text}: second phone ${JSON.stringify(h2).slice(0, 160)}`);
    if (count(n1, hdr) !== 1 || count(n1, '\n' + text) !== 1) fail(`${text}: the HELD block after the second phone: ${JSON.stringify(n1)}`);
    if (!/\nALSO [^\n]+ · Phone 2: Damaged$/.test(n1)) fail(`${text}: no ALSO line: ${JSON.stringify(n1)}`);
    const r = H.relCall(x.be, b.stamp, { key: k, expect: b.exp }), n2 = H.noteAt(x.sh, 101);
    if (!r.ok || r.row !== 101 || H.anyRed(x.sh, 101)) fail(`${text}: release ${JSON.stringify(r)}`);
    if (!/\nRELEASED [^\n]+ · main code$/.test(n2) || (n2.match(/\nRELEASED [^\n]* · main code(?=\n|$)/g) || []).length !== 1 ||count(n2, hdr) !== 1) fail(`${text}: note after release: ${JSON.stringify(n2)}`);
  }
  // a typed reason only: "Not this box" takes the code off (NOT HELD line)
  for (const text of TEXTS) {
    const x = H.setup({ office: false }), b = x.b, k = H.key();
    H.holdCall(x.be, b.stamp, { key: k, expect: b.exp, why: [], text });
    x.sh.set(101, 4, 55);
    const r = x.be.call({ op: 'claim', mode: 'release', tab: H.MAIN, stamp: b.stamp, expectCells: x.sh.row(101).slice(0, 7) });
    if (!r.ok || x.sh.id(101) || H.anyRed(x.sh, 101)) fail(`${text}: Not this box ${JSON.stringify(r)}`);
    if (!/\nNOT HELD [^\n]+ · main code — box code taken off this row \(not this box\)$/.test(H.noteAt(x.sh, 101))) fail(`${text}: Not this box note ${JSON.stringify(H.noteAt(x.sh, 101))}`);
  }
  // a typed reason only: the held row cleared as a whole (its code too), then released
  for (const text of TEXTS) {
    const x = H.setup({ office: false }), b = x.boxes.find(q => q.row === 102), k = H.key();
    H.holdCall(x.be, b.stamp, { key: k, expect: b.exp, why: [], text });
    x.sh.clearCells(102, 1, 63);
    const r = H.relCall(x.be, b.stamp, { key: k, expect: b.exp });
    if (!r.ok || !r.noRow || r.cleaned !== 102 || 'redLeft' in r) fail(`${text}: release of the cleared row ${JSON.stringify(r)}`);
    if (H.anyRed(x.sh, 102) || !/\nRELEASED [^\n]+ · main code$/.test(H.noteAt(x.sh, 102))) fail(`${text}: the cleared row after release: ${JSON.stringify(H.noteAt(x.sh, 102))}`);
  }
  // the office adds a line under the hold's note
  for (const line of ['HELD UNTIL FRIDAY', 'RELEASED TO DRIVER?', 'NOT HELD — ASK MARIA']) {
    const x = H.setup({ office: false }), b = x.b, k = H.key();
    H.holdCall(x.be, b.stamp, { key: k, expect: b.exp, why: ['Damaged'] });
    const hdr = H.holdRec(x.be, b.stamp).hdr;
    x.sh.handNote(101, 1, H.noteAt(x.sh, 101) + '\n' + line);
    const dev = G.device(x.be, '', 'Phone 2');
    const h2 = H.holdCall(x.be, b.stamp, { token: dev.token, expect: b.exp, why: ['Wrong label'] });
    if (!h2.ok || !h2.added || count(H.noteAt(x.sh, 101), hdr) !== 1) fail(`office line ${line}: the second phone ${JSON.stringify(H.noteAt(x.sh, 101))}`);
    const r = H.relCall(x.be, b.stamp, { key: k, expect: b.exp }), n = H.noteAt(x.sh, 101);
    if (!r.ok || H.anyRed(x.sh, 101) || !n.includes('\n' + line + '\n') || !/\nRELEASED [^\n]+ · main code$/.test(n)) fail(`office line ${line}: after release ${JSON.stringify(n)}`);
  }
  // the end lines still end the block: a new hold after a release writes its own HELD block, and its release its own line
  {
    const x = H.setup({ office: false }), b = x.b, k1 = H.key(), k2 = H.key();
    H.holdCall(x.be, b.stamp, { key: k1, expect: b.exp, why: [], text: 'HELD AT DOCK, box wet' });
    H.relCall(x.be, b.stamp, { key: k1, expect: b.exp });
    H.holdCall(x.be, b.stamp, { key: k2, expect: b.exp, why: ['Wrong label'] });
    const again = H.holdCall(x.be, b.stamp, { key: k2, expect: b.exp, why: ['Wrong label'] });
    H.relCall(x.be, b.stamp, { key: k2, expect: b.exp });
    const n = H.noteAt(x.sh, 101);
    if (!again.again || count(n, '\n\nHELD ') !== 1 || !n.startsWith('HELD ') || count(n, '\nRELEASED ') !== 2 || !/\nWrong label\nRELEASED [^\n]+$/.test(n)) fail('two holds in a row: ' + JSON.stringify(n));
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
