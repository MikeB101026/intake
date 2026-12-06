// ROWS (recheck 4 item 11; recheck 5 item 3; box codes, v40 fix 8): a box whose tracking can't tell its row (a vendor's
// name; or one pallet of a BOL whose other pallet is typed by hand next to it) still has photos to save when a row
// above it is deleted by hand: its old number now holds a neighbour with the same tracking text, with that neighbour's
// links. On backend v11 with codes the save goes by its code — to its own row — and the neighbour's AV–BJ is unchanged.
// On the live v10 (258f790) nothing is saved at all (WAIT): v10 would rewrite AV–BJ of whatever row its number holds.
// For a box of today and one of yesterday (its day not on screen: the start-up retry runs before that day's check).
// (v40 before: v10's start-up retry replaced the neighbour's links with this box's photos.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_v10_weak_photos';
(async () => {
  let ok = true, why = '';
  for (const v of [11, 10]) for (const kind of ['vendor', 'pallet']) for (const when of ['today', 'yesterday']) {
    const fail = m => { ok = false; why += `v${v} ${kind} ${when}: ${m}; `; };
    let T;
    try {
      const day = when === 'today' ? G.today() : G.daysAgo(1);
      T = await I.open({ v, day });
      if (when === 'yesterday') await T.t.ev(`(S.day = ${JSON.stringify(day)}, render(), 1)`);
      const trk = kind === 'vendor' ? 'DELIVERED BY ACME FURNITURE' : 'DELIVERED BY XPO BOL 55443322';
      I.G6.boxRow(T.sh, 100, day, ['GONE ROW', 'TBA666666666666', '1', '1', 'AMAZON', 'NO INVOICE', 'X (1 TOTAL)']);
      T.be.props.set('NEXT_ROW', '101');
      const r = await I.sendBoxes(T, [{ id: 'boxb', day, row: { customer: 'ACME', tracking: trk, weight: '300', contents: 'DESKS (1 TOTAL)' } }], { holdPhotos: true });
      if (r.boxb !== 101) throw new Error('setup: the box is at ' + r.boxb);
      // the neighbour (another phone's / its other pallet, typed by hand: a repeat is never appended) above it, 5 links
      const nb = ['ACME', trk, '1', '20', 'UPS', 'NO INVOICE', 'CHAIRS (1 TOTAL)'];
      T.sh.insertRowsBefore(101, 1);
      I.G6.boxRow(T.sh, 101, day, nb, Array.from({ length: 5 }, (_, i) => ({ id: `NEIGHBOUR${i}xxxxxxxxxxxxxx`, label: i ? `INSIDE ${i}` : 'LABEL 1' })));
      if (kind === 'vendor' && v === 11) T.sh.set(101, 63, 'neighbourbox1.beef');
      if (when === 'yesterday') await T.t.ev(`(S.day = ${JSON.stringify(G.today())}, render(), 1)`);
      T.sh.deleteRows(100, 1);                                // the neighbour is at 100 now, the box at 101
      const nbSnap = I.snap(T.sh, 100), m0 = I.mark(T);
      await G.reload(T.t);                                    // the next start: its start-up retry
      await I.settle(T); await I.settle(T);
      const b = await I.st(T.t, 'boxb');
      if (I.snap(T.sh, 100) !== nbSnap) fail('the neighbour\'s row changed: ' + JSON.stringify(I.linksAt(T.sh, 100)));
      if (I.writes(T, m0).some(x => x.op === 'photos')) fail('a row-number save went');
      if (v === 11 && (!b.linked || I.linksAt(T.sh, 101).length !== 2)) fail('its photos are not at its row 101: ' + JSON.stringify({ linked: b.linked, links: I.linksAt(T.sh, 101) }));
      if (v === 10 && (b.linked || I.writes(T, m0).length)) fail('a save on v10: ' + JSON.stringify(I.writes(T, m0).map(x => x.op)));
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
