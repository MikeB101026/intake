// SPEC-HOLD 2.8 (fix round 3, 9 Dec 2026): Attach (claim attach; "Mark as sent" on a row with no code is the same claim)
// onto a row that is red with the box's own old HELD note. The office "moved" a held row by copying its cells onto an
// empty row and deleting the held row (A), or cleared the held row as a whole and typed the delivery back into it (B);
// the box is GONE and the operator attaches it to that row. The old hold ends there: the row gets back the colors it had
// before the hold (its red cells), with a RELEASED line, so the phone's new hold saves those colors and its Release puts
// them back — not red for good. (C) The same when the phone was linked again as a device since (its box code changed):
// the hold of its old code ends too, and no HOLD_ property is left behind.
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_attach_red'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${what}: ${JSON.stringify(a).slice(0, 200)} ≠ ${JSON.stringify(b).slice(0, 200)}`); };
function run(variant) {
  const x = H.setup({ office: true }), { be, sh, b, day } = x, k = H.key();
  const h1 = H.holdCall(be, b.stamp, { key: k, expect: b.exp, text: 'crushed corner' });
  if (!h1.ok || !H.allRed(sh, 101)) throw new Error(variant + ' setup: hold ' + JSON.stringify(h1));
  let target;
  if (variant === 'A') {
    sh.copyCells(101, 110, 1, 62);                       // the copy: the delivery, red, the HELD note — no code (BK is hidden)
    sh.deleteRows(101, 1);
    target = 109;
  } else {
    sh.insertRowsBefore(100, 1);                         // a late delivery typed above: the held row is on 102 now
    G.boxRow(sh, 100, day, ['LATE ONE', '1Z0000000000000777', '1', '3', 'UPS', 'NO INVOICE', 'LATE (1 TOTAL)']);
    sh.clearCells(102, 1, 63);                           // cleared as a whole (its code too); red and note stay
    G.boxRow(sh, 102, day, b.exp);                       // typed back by hand
    target = 102;
  }
  const tag = `${variant}: row ${target}`;
  if (!H.allRed(sh, target) || sh.id(target)) throw new Error(tag + ' setup: not red, or has a code');
  const dev = variant === 'C' ? G.device(be, '', 'Dock phone') : null, tok = dev ? { token: dev.token } : {};
  const boxId = b.stamp.split('.')[0];
  const at = be.call(Object.assign({ op: 'claim', mode: 'attach', tab: H.MAIN, boxId, day, expectCells: b.exp }, tok));
  if (at.error || +at.row !== target) { fail(`${tag}: attach ${JSON.stringify(at)}`); return; }
  if (variant === 'C' && at.stamp === b.stamp) fail('C setup: the device attached with the same code');
  eq(H.bgs(sh, target), H.officeBgs(), `${tag}: colors after the attach`);
  if (!/\nRELEASED [^\n]* · /.test(H.noteAt(sh, target) || '')) fail(`${tag}: the old hold's note not ended: ${JSON.stringify(H.noteAt(sh, target))}`);
  if (H.holdRec(be, b.stamp)) fail(`${tag}: the old hold record is left`);
  // the phone holds it again (a new key), then releases it: the colors it had before the first hold
  const k2 = H.key(), h2 = H.holdCall(be, at.stamp, Object.assign({ key: k2, expect: b.exp, text: 'crushed corner' }, tok));
  if (!h2.ok || !H.allRed(sh, target)) { fail(`${tag}: hold again ${JSON.stringify(h2)}`); return; }
  const rl = H.relCall(be, at.stamp, Object.assign({ key: k2, expect: b.exp }, tok));
  if (!rl.ok) fail(`${tag}: release ${JSON.stringify(rl)}`);
  eq(H.bgs(sh, target), H.officeBgs(), `${tag}: colors after the release`);
  if (H.holdProps(be).length) fail(`${tag}: hold records left ${H.holdProps(be).join(', ')}`);
  if (be.violations.length) fail(`${tag}: harness invariant ${be.violations.join(' | ')}`);
}
for (const v of ['A', 'B', 'C']) { try { run(v); } catch (e) { fail(v + ' exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); } }
G.report(NAME, ok, why);
