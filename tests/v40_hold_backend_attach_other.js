// SPEC-HOLD 2.8 (owner, Dec 9 2026): Attach (claim attach; "Mark as sent" on a row with no code is the same claim) onto a
// row that still carries ANOTHER box's hold — the held row cleared as a whole (its code gone, red and HELD note left)
// and another delivery typed into it. The claim is refused (HELD_OTHER) and writes nothing: no hold is ended silently.
// Released (that box's own release: the row gets its colors back), the same Attach works and the row is not red.
// A row whose other hold's red the office took off by hand, and this box's own old hold (round 3), still attach.
'use strict';
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_backend_attach_other'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const NEW = ['NEW ONE', '1Z0000000000000888', '1', '6', 'UPS', 'NO INVOICE', 'NEW THING (1 TOTAL)'];
const attach = (be, day, boxId, cells) => be.call({ op: 'claim', mode: 'attach', tab: H.MAIN, boxId, day, expectCells: cells });
try {
  // #1 the other box's hold still on the row: refused, nothing written; released: the same Attach works
  {
    const x = H.setup({ office: true }), { be, sh, b, day } = x, k = H.key();
    const h = H.holdCall(be, b.stamp, { key: k, expect: b.exp, text: 'crushed corner' });
    if (!h.ok) throw new Error('setup: hold ' + JSON.stringify(h));
    sh.clearCells(101, 1, 63); G.boxRow(sh, 101, day, NEW);     // cleared as a whole, another delivery typed in
    const d0 = H.dump(be), p0 = JSON.stringify([...be.props]);
    const r1 = attach(be, day, 'newone1a', sh.row(101).slice(0, 7));
    if (r1.code !== 'HELD_OTHER' || !/This row is still held for another box — release that hold first\./.test(r1.error || '')) fail('#1 attach: ' + JSON.stringify(r1));
    if (H.dump(be) !== d0 || JSON.stringify([...be.props]) !== p0) fail('#1 the refused attach wrote something');
    if (!H.holdRec(be, b.stamp) || !H.allRed(sh, 101)) fail('#1 the other hold was ended');
    const rl = H.relCall(be, b.stamp, { key: k, expect: b.exp });
    if (!rl.ok || H.holdRec(be, b.stamp)) fail('#1 release ' + JSON.stringify(rl));
    const r2 = attach(be, day, 'newone1a', sh.row(101).slice(0, 7));
    if (r2.error || +r2.row !== 101 || !sh.id(101)) fail('#1 attach after the release: ' + JSON.stringify(r2));
    if (H.anyRed(sh, 101)) fail('#1 row 101 still red');
    if (be.violations.length) fail('#1 harness invariant ' + be.violations.join(' | '));
  }
  // #2 the office took that hold's red off by hand: not held any more in the sheet, Attach works
  {
    const x = H.setup({ office: false }), { be, sh, b, day } = x;
    if (!H.holdCall(be, b.stamp, { expect: b.exp }).ok) throw new Error('setup: hold #2');
    sh.clearCells(101, 1, 63); G.boxRow(sh, 101, day, NEW); sh.paint(101, 1, 62, null);
    const r = attach(be, day, 'newone2a', sh.row(101).slice(0, 7));
    if (r.error || +r.row !== 101) fail('#2 attach (red taken off by hand): ' + JSON.stringify(r));
    if (be.violations.length) fail('#2 harness invariant ' + be.violations.join(' | '));
  }
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
