// ROWS (recheck 6, item 0): a box whose tracking has no number ("DELIVERED BY XPO") is the log's last row (100). The
// office deletes that row, so the box has no row now (rowLost; the live v10 can't say so: its day has no rows left).
// Then another phone sends a pallet of the same customer and carrier with two fields different (weight, contents): the
// backend puts it at the box's OLD number, 100. That row is new to this phone: it was never the box's. Once a box has
// lost its row it takes one back only by its exact last-synced cells or its own Drive photo ids — never by likeness,
// not even at its own old number. So: the card keeps its own fields, stays "can't be found" and says what to do; no
// photo save and no Update goes to row 100; the other phone's link stays; once that phone's photo is on its row, the
// row comes in as its own card here. (v40 round 6: the box took row 100 over by likeness, its card turned into the
// other pallet, its photos went into that row — on v10 the other phone's save then erased them — and its Update wrote
// its weight into that row.) Then the way out: the office types the box's row back in exactly (row 101): the box
// takes that row and its photos are saved there. Runs against backend/Code.gs itself (v11) and the live v10 (git 258f790).
const path = require('path');
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G6 = require('./lib_g6.js'), P = require('./lib_p4.js');
const NAME = 'v40_rows_lost_own_number';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  for (const v of [11, 10]) {
    let t;
    try {
      const day = G.today(), REPO = process.env.REPO || path.resolve(__dirname, '..');
      const be = G6.loadBackend(Object.assign(v === 10 ? { src: P.v10src() } : { file: path.resolve(REPO, 'backend', 'Code.gs') }, { props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day }) } }));
      if (be.version !== v) throw new Error('backend is v' + be.version);
      const ctl = { blockPhotos: true }, base = G6.harnessBackend(be, ctl);
      ctl.hook = op => (op === 'photos' && ctl.blockPhotos ? 'ABORT' : undefined);
      t = await start({ repo: REPO, backend: base });
      await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
      const XPO = 'DELIVERED BY XPO';
      G6.sepRow(be.sh, 99, day);
      const a = G.G2.sentBox({ id: 'a', seq: 1, sheetRow: 100, linkedBv: v, row: { customer: 'ACME CO', tracking: XPO, weight: '300', shipper: 'XPO', contents: 'DESKS (1 TOTAL)' }, photosLinked: false,
        linkError: 'No connection to the backend. Check your signal and try again.', linkErrAt: Date.now() });
      const mine = a.sentCells.slice(0, 7);
      G6.boxRow(be.sh, 100, day, mine);
      await G.setLs(t, { autoSend: '0', nextRowSeen: '101' });
      await G.seed(t, [a]);
      await t.ev('syncDay()'); await G.idle(t);
      const st = () => t.ev('JSON.stringify((b => ({ row: b.sheetRow, lost: !!b.rowLost, w: b.row.weight, contents: b.row.contents, linked: !!b.photosLinked }))(S.boxes.get("a")))').then(JSON.parse);
      const s0 = await st();
      if (s0.row !== 100 || s0.lost) fail(`v${v}: setup: a is ${JSON.stringify(s0)}`);
      // the office deletes a's row (the last one of the log)
      be.sh.deleteRows(100, 1);
      await t.ev('syncDay()'); await G.idle(t);
      if (v === 11 && !(await st()).lost) fail(`v${v}: setup: a not rowLost after its row was deleted`);
      // another phone sends a pallet of the same customer and carrier (weight and contents differ): it lands at 100
      const theirCells = ['ACME CO', XPO, '1', '280', 'XPO', 'NO INVOICE', 'CHAIRS (1 TOTAL)'];
      const sent = be.call({ op: 'append', rows: [{ id: 'phone2-box', day, cells: theirCells }], checkDupes: true, cv: 39 });
      const at = ((sent.placed || [])[0] || {}).row;
      if (+at !== 100) throw new Error('setup: the other phone\'s row went to ' + JSON.stringify(sent));
      ctl.blockPhotos = false;
      const n0 = ctl.bodies.length, row100 = be.sh.row(100).join('|');
      await t.ev('syncDay()'); await G.idle(t);
      await t.ev('retryLinks(true)'); await G.idle(t);
      await t.ev('syncDay()'); await G.idle(t);
      await t.ev('retryLinks(true)'); await G.idle(t);
      let s = await st();
      if (s.row !== 100 || !s.lost) fail(`v${v}: a took the other phone's row over (or isn't marked lost): ${JSON.stringify(s)}`);
      if (s.w !== '300' || !/DESKS/.test(s.contents)) fail(`v${v}: a's card took the other row's fields: ${s.w} / ${s.contents}`);
      const sends = ctl.bodies.slice(n0).filter(x => x.op === 'photos').map(x => +x.row);
      if (sends.length) fail(`v${v}: photo saves sent to rows ${JSON.stringify(sends)}`);
      if (P.linked(be, 100).length || be.sh.row(100).join('|') !== row100) fail(`v${v}: row 100 written: links ${JSON.stringify(P.linked(be, 100))}`);
      // the card says what to do: fix the row in the sheet, or delete the card — and that nothing goes to row 100
      await t.ev('S.expanded.add("a"), render(), 1');
      const text = await G.G2.cardText(t, 'a');
      if (!/can’t be found/.test(text) || !/in the sheet/.test(text) || !/[Dd]elete/.test(text) || !/no photo and no Update/.test(text)) fail(`v${v}: the card doesn't say what to do: ${text.slice(0, 400)}`);
      if (/data-act="upd"/.test(await t.page.evaluate(() => (document.querySelector('[data-id="a"]') || {}).innerHTML || ''))) fail(`v${v}: the lost card offers Update`);
      // an Update from a's card never writes row 100
      await t.ev('patchBox("a", x => { x.row.weight = "305"; x.edited.weight = true; })'); await G.idle(t);
      const n1 = ctl.bodies.length;
      await t.ev('updateRows("a")'); await G.idle(t);
      if (ctl.bodies.slice(n1).some(x => x.op === 'update' || x.op === 'photos')) fail(`v${v}: Update wrote: ` + JSON.stringify(ctl.bodies.slice(n1).filter(x => x.op === 'update' || x.op === 'photos').map(x => [x.op, x.row])));
      if (be.sh.row(100).join('|') !== row100) fail(`v${v}: row 100 changed: ${be.sh.row(100).join('|')}`);
      await t.ev('patchBox("a", x => { x.row.weight = "300"; delete x.edited.weight; })'); await G.idle(t);
      // the other phone saves its photo on its row: the row comes in as that phone's card here, and keeps its link
      const theirs = { label: 'LABEL 1', name: 'intake phone2-box p1.jpg', b64: Buffer.from('phone2photo').toString('base64') };
      const saved = be.call(Object.assign({ op: 'photos', row: 100, expectTracking: XPO, photos: [v === 11 ? Object.assign({ photoId: 'p1' }, theirs) : theirs] }, v === 11 ? { expectCells: theirCells } : {}));
      if (saved.error) throw new Error('setup: the other phone\'s photo save failed: ' + saved.error);
      const theirLinks = P.linked(be, 100);
      await t.ev('syncDay()'); await G.idle(t);
      await t.ev('retryLinks(true)'); await G.idle(t);
      s = await st();
      if (s.row !== 100 || !s.lost || s.w !== '300') fail(`v${v}: after the other phone's photo save a is ${JSON.stringify(s)}`);
      if (JSON.stringify(P.linked(be, 100)) !== JSON.stringify(theirLinks) || theirLinks.length !== 1) fail(`v${v}: row 100's links now ${JSON.stringify(P.linked(be, 100))} (were ${JSON.stringify(theirLinks)})`);
      const cards = (await G.boxes(t)).filter(x => x.imported);
      if (cards.length !== 1 || cards[0].sheetRow !== 100 || cards[0].weight !== '280') fail(`v${v}: other phone's row as cards: ${JSON.stringify(cards)}`);
      // the way out: the office types a's row back in exactly (row 101): a takes it, and its photos are saved there
      G6.boxRow(be.sh, 101, day, mine);
      await t.ev('syncDay()'); await G.idle(t);
      await L.waitFor(t, 'S.boxes.get("a").photosLinked', 15000).catch(() => {}); await G.idle(t);
      s = await st();
      if (s.row !== 101 || s.lost || !s.linked || P.linked(be, 101).length !== 2) fail(`v${v}: a's row typed back in at 101: a is ${JSON.stringify(s)}, row 101 links ${JSON.stringify(P.linked(be, 101))}`);
      if (JSON.stringify(P.linked(be, 100)) !== JSON.stringify(theirLinks)) fail(`v${v}: row 100's links now ${JSON.stringify(P.linked(be, 100))}`);
      if (G.pageErrors(t).length) fail(`v${v}: page errors ` + JSON.stringify(G.pageErrors(t)));
    } catch (e) { fail(`v${v}: exception ` + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (t) await t.close(); }
  }
  L.report(NAME, ok, why);
})();
