// Hand-edit matrix (box codes, v40 fix 8; spec section E): six kinds of box × hand edits. Each round: one box of each kind
// on rows of its own (all rows of one day), one hand edit applied to each kind's row, a sheet check and a photo save
// round, then the expected state. Every box has a photo waiting, so any write the app would make is sent — and the
// harness invariant (lib_g6) checks on EVERY request that nothing but the answered row (carrying the request's code) is
// written. Kinds: strong (a real tracking), weak (a vendor's name), pallet (a BOL; its twin pallet typed by hand below),
// imported (another phone's box: its code), typed (a row typed by hand: no code), legacy (this phone's, sent before codes).
const KINDS = ['strong', 'weak', 'pallet', 'imported', 'typed', 'legacy'];
const FOLLOW = { strong: 'ok', weak: 'ok', pallet: 'ok', imported: 'ok', typed: 'ok', legacy: 'legacy' };
const OPS = {
  'insert above': { exp: FOLLOW, run: (sh, n) => sh.insertRowsBefore(n, 1) },
  'delete above': { exp: FOLLOW, prep: (sh, n, day, G6) => { sh.insertRowsBefore(n, 1); G6.boxRow(sh, n, day, ['FILLER ROW', 'TBA6' + String(n).padStart(11, '0'), '1', '1', 'UPS', 'NO INVOICE', 'F (1 TOTAL)']); }, run: (sh, n) => sh.deleteRows(n - 1, 1) },   // (a filler row of its own above it, seen by a check first)
  'delete its row': { exp: { strong: 'gone', weak: 'gone', pallet: 'gone', imported: 'gone', typed: 'typed-changed', legacy: 'legacy' }, run: (sh, n) => sh.deleteRows(n, 1) },
  'clear A:G': { exp: { strong: 'gone', weak: 'gone', pallet: 'gone', imported: 'gone', typed: 'typed-changed', legacy: 'legacy' }, run: (sh, n) => sh.clearCells(n) },
  'edit C-G': { exp: { strong: 'ok', weak: 'check', pallet: 'check', imported: 'ok', typed: 'typed-changed', legacy: 'legacy' }, run: (sh, n) => sh.set(n, 4, 99) },
  'edit A': { exp: { strong: 'ok', weak: 'check', pallet: 'check', imported: 'ok', typed: 'typed-changed', legacy: 'legacy' }, run: (sh, n) => sh.set(n, 1, sh.disp(n, 1) + ' JR') },
  'edit B': { exp: { strong: 'check', weak: 'check', pallet: 'check', imported: 'check', typed: 'typed-changed', legacy: 'legacy' }, run: (sh, n) => sh.set(n, 2, sh.disp(n, 2) + '9') },
  'moveRow': { exp: FOLLOW, run: (sh, n, far) => sh.moveRow(n, far) },
  'cutRow': { exp: FOLLOW, run: (sh, n, far) => sh.cutRow(n, far + 1) },
  'cutCells A:G': { exp: { strong: 'gone', weak: 'gone', pallet: 'gone', imported: 'gone', typed: 'typed-changed', legacy: 'legacy' }, run: (sh, n, far) => sh.cutCells(n, far + 1) },
  'copyRow': { exp: { strong: 'dup', weak: 'dup', pallet: 'dup', imported: 'dup', typed: 'ok', legacy: 'legacy' }, run: (sh, n) => { sh.copyRow(n, n + 1); sh.set(n, 4, 98); } },
  'sortRange A:H': { exp: { strong: 'check', weak: 'check', pallet: 'check', imported: 'check', typed: 'ok', legacy: 'legacy' }, run: (sh, n) => sh.sortRows(n, n + 1, r => r[0] === 'ZZ SWAP' ? 0 : 1, 8), swap: true },
  'undo a delete': { exp: FOLLOW, run: (sh, n) => { const keep = sh.rowCopy(n); sh.deleteRows(n, 1); sh.insertRowsBefore(n, 1); sh.rows.set(n, keep); } },
};
// Runs the given ops (one round each) in one app session → { ok, why }.
async function runMatrix(I, ops) {
  const { G } = I;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const T = await I.open();
  try {
    const rounds = ops.map((op, i) => ({ op, i, tag: 'm' + i }));
    // typed and legacy rows first (no code), then this phone's sends, then pallet twins and the other phone's rows
    let n = 100;
    const C = (name, trk, w) => [name, trk, '1', String(w), 'UPS', 'NO INVOICE', name + ' (1 TOTAL)'];
    for (const r of rounds) {
      r.typedName = `R${r.i}TYPED`; I.G6.boxRow(T.sh, n++, T.day, C(r.typedName, 'TBA9' + String(r.i).padStart(11, '0'), 1));
      r.legacyName = `R${r.i}LEGACY`; r.legacyRow = n; I.G6.boxRow(T.sh, n++, T.day, C(r.legacyName, 'DELIVERED BY OLD CO ' + r.i, 2));
    }
    T.be.props.set('NEXT_ROW', String(n));
    const legacy = rounds.map(r => G.G2.sentBox({ id: r.tag + 'legacy', coded: false, seq: 900 + r.i, sheetRow: r.legacyRow, photosLinked: false, row: { customer: r.legacyName, tracking: 'DELIVERED BY OLD CO ' + r.i, weight: '2', shipper: 'UPS', contents: r.legacyName + ' (1 TOTAL)' } }));
    await G.seed(T.t, legacy);
    const specs = [];
    for (const r of rounds) specs.push(
      { id: r.tag + 'strong', row: { customer: `R${r.i}STRONG`, tracking: '1Z9' + String(r.i).padStart(15, '0'), weight: '3', contents: `R${r.i}STRONG (1 TOTAL)` } },
      { id: r.tag + 'weak', row: { customer: `R${r.i}WEAK`, tracking: 'DELIVERED BY ACME ' + r.i, weight: '4', contents: `R${r.i}WEAK (1 TOTAL)` } },
      { id: r.tag + 'pallet', row: { customer: `R${r.i}PALLET`, tracking: `DELIVERED BY XPO BOL 7${String(r.i).padStart(5, '0')}`, weight: '5', contents: `R${r.i}PALLET (1 TOTAL)` } });
    await I.sendBoxes(T, specs, { holdPhotos: true });
    for (const r of rounds) {                                 // the pallet's twin, typed right below it
      const p = I.rowOf(T.sh, I.G6.stampOf(r.tag + 'pallet', ''))[0];
      T.sh.insertRowsBefore(p + 1, 1); I.G6.boxRow(T.sh, p + 1, T.day, C(`R${r.i}PALLET`, `DELIVERED BY XPO BOL 7${String(r.i).padStart(5, '0')}`, 6));
    }
    for (const r of rounds) { const o = I.other(T, { id: r.tag + 'imported', cells: C(`R${r.i}IMPORTED`, 'TBA8' + String(r.i).padStart(11, '0'), 7), photo: false }); r.impStamp = o.stamp; }
    // Each round releases only its own shots. All other rounds remain queued on the phone while the office edits.
    await T.t.ev(`(() => {
      const enqueue = queueLinks;
      window.matrixSaves = new Set();
      queueLinks = id => { if (window.matrixSaves.has(id)) enqueue(id); };
      return 1;
    })()`);
    await I.sync(T);
    const shot = (await I.L.jpeg(T.t.page, 'A', 640)).toString('base64');
    for (const r of rounds) {
      const cs = await I.cards(T.t, T.day);
      r.importedId = (cs.find(x => x.rid === r.impStamp) || {}).id;
      r.typedId = (cs.find(x => x.c === r.typedName) || {}).id;
      if (!r.importedId || !r.typedId) throw new Error(`setup ${r.op}: cards ` + JSON.stringify([r.importedId, r.typedId]));
      // The legacy card already has local shots from G.seed. Give the two display cards a phone shot too.
      await T.t.ev(`(async () => {
        const bytes = Uint8Array.from(atob(${JSON.stringify(shot)}), c => c.charCodeAt(0));
        for (const kind of ['imported', 'typed']) {
          const id = kind === 'imported' ? ${JSON.stringify(r.importedId)} : ${JSON.stringify(r.typedId)};
          await attachToBox(id, [{ id: ${JSON.stringify(r.tag)} + kind + 'shot', src: 'camera', kind: 'item',
            blob: new Blob([bytes], { type: 'image/jpeg' }), w: 640, h: 640, t: Date.now() }]);
        }
        return 1;
      })()`);
    }
    for (const r of rounds) {
      const O = OPS[r.op], far = T.sh.getLastRow() + 3;
      const rowOfKind = k => k === 'typed' ? T.sh.findRows(x => x[0] === r.typedName)[0] : k === 'legacy' ? T.sh.findRows(x => x[0] === r.legacyName)[0]
        : k === 'imported' ? I.rowOf(T.sh, r.impStamp)[0] : I.rowOf(T.sh, I.G6.stampOf(r.tag + k, ''))[0];
      if (O.prep) {                                           // (bottom-most first, as below)
        for (const [, at] of KINDS.map(k => [k, rowOfKind(k)]).sort((a, b) => b[1] - a[1])) O.prep(T.sh, at, T.day, I.G6);
        await I.sync(T);
      }
      // bottom-most first, so a row's own edit doesn't move the next kind's row before it is found
      const rows = KINDS.map(k => [k, rowOfKind(k)]).sort((a, b) => b[1] - a[1]);
      for (const [idx, [, at]] of rows.entries()) {
        const farK = far + 3 * idx;                           // (each kind its own paste target)
        if (O.swap) { T.sh.insertRowsBefore(at + 1, 1); I.G6.boxRow(T.sh, at + 1, T.day, ['ZZ SWAP', 'TBA700000000' + r.i + '00', '1', '1', 'UPS', 'NO INVOICE', 'SWAP (1 TOTAL)']); }
        O.run(T.sh, at, farK);
      }
      const idOf = k => k === 'imported' ? r.importedId : k === 'typed' ? r.typedId : r.tag + k;
      const from = I.mark(T);
      await T.t.ev(`(window.matrixSaves = new Set(${JSON.stringify(KINDS.map(idOf))}), 1)`);
      await I.settle(T);
      await T.t.ev('(window.matrixSaves.clear(), 1)');
      const requests = I.writes(T, from);
      for (const k of KINDS) {
        const id = idOf(k), want = O.exp[k], b = await I.st(T.t, id);
        const got = b ? (b.why === 'typed-changed' ? b.why : b.state) : 'removed';
        if (got !== want) fail(`${r.op} / ${k}: ${got} (expected ${want})`);
        const save = requests.some(x => x.op === 'photosId' && x.stamp === (b || {}).rid);
        const claim = requests.some(x => x.op === 'claim' && x.boxId === id);
        if (want === 'ok') {
          if (!save || !b.linked || !I.linksAt(T.sh, b.row).length) fail(`${r.op} / ${k}: waiting photo did not reach its row`);
          if (k === 'typed' && !claim) fail(`${r.op} / typed: the photo was saved without claiming the row`);
        } else if (save || claim || !b || !b.photos) {
          fail(`${r.op} / ${k}: the waiting photo must stay on the phone until its row can be used`);
        }
      }
    }
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { await T.t.close(); }
  return { ok, why };
}
module.exports = { KINDS, OPS, runMatrix };
