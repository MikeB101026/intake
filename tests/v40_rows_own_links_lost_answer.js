// ROWS (recheck 6, item 2): a box whose tracking has no number ("DELIVERED BY ABC SUPPLY") saves its photos; the
// backend writes the links into its row, but the answer never reaches the phone (signal lost, or the app closed). Then
// the office fixes the box's weight in that row by hand. The row's links are this box's own, from a save whose answer
// it never got (their Drive ids unknown here): they must never count as another phone's. So the box keeps its row
// (not rowLost), takes the weight fix, its photos are saved there, and the row never comes back as a second card.
// (v40 round 6: the links counted as another phone's — the box was marked rowLost for good, its photos never saved, and
// the row came in as a second card carrying the box's own links.) Variants: backend/Code.gs itself (v11) and the live
// v10 (git 258f790), each with the phone going on ('on') or the app closed and opened again ('reopen') after the save.
const path = require('path');
const { start } = require('./h.js');
const G = require('./lib_g4.js'), L = G.L, G6 = require('./lib_g6.js'), P = require('./lib_p4.js');
const NAME = 'v40_rows_own_links_lost_answer';
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  for (const [v, how] of [[11, 'on'], [10, 'on'], [11, 'reopen'], [10, 'reopen']]) {
    const tag = `v${v} ${how}`;
    let t;
    try {
      const day = G.today(), REPO = process.env.REPO || path.resolve(__dirname, '..');
      const be = G6.loadBackend(Object.assign(v === 10 ? { src: P.v10src() } : { file: path.resolve(REPO, 'backend', 'Code.gs') }, { props: { NEXT_ROW: '103', LAST_SEP: JSON.stringify({ row: 99, day }) } }));
      if (be.version !== v) throw new Error('backend is v' + be.version);
      // photos: 'block' (no signal: nothing reaches the sheet) → 'lose' (written, the weight fixed by hand, the answer lost) → through
      const ctl = { mode: 'block', lost: 0 }, base = G6.harnessBackend(be, ctl);
      ctl.hook = (op, body) => {
        if (op !== 'photos' || !ctl.mode) return undefined;
        if (ctl.mode === 'lose') { be.call(body); be.sh.set(101, 4, 310); ctl.lost++; ctl.mode = null; }
        return 'ABORT';
      };
      t = await start({ repo: REPO, backend: base });
      await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
      const ABC = 'DELIVERED BY ABC SUPPLY';
      G6.sepRow(be.sh, 99, day);
      const z = G.G2.sentBox({ id: 'z', seq: 11, sheetRow: 100, linkedBv: v, photosLinked: true, row: { customer: 'DORA DIAZ', tracking: 'TBA555555555551', weight: '3', contents: 'LAMP (1 TOTAL)' } });
      const a = G.G2.sentBox({ id: 'a', seq: 12, sheetRow: 101, linkedBv: v, photosLinked: false, row: { customer: 'ACME CO', tracking: ABC, weight: '300', shipper: 'ABC', contents: 'DESKS (1 TOTAL)' },
        linkError: 'No connection to the backend. Check your signal and try again.', linkErrAt: Date.now() });
      const c = G.G2.sentBox({ id: 'c', seq: 13, sheetRow: 102, linkedBv: v, photosLinked: true, row: { customer: 'CARL DOE', tracking: 'TBA444444444444', weight: '5', contents: 'MUG (1 TOTAL)' } });
      for (const b of [z, a, c]) G6.boxRow(be.sh, b.sheetRow, day, b.sentCells.slice(0, 7));
      await G.setLs(t, { autoSend: '0', nextRowSeen: '103' });
      await G.seed(t, [z, a, c]);
      await t.ev('syncDay()'); await G.idle(t);
      const st = () => t.ev('JSON.stringify((b => ({ row: b.sheetRow, lost: !!b.rowLost, w: b.row.weight, linked: !!b.photosLinked, err: b.linkError || "", ids: Object.values(b.driveIds || {}).sort() }))(S.boxes.get("a")))').then(JSON.parse);
      if ((await st()).lost || P.linked(be, 101).length) throw new Error('setup: ' + JSON.stringify(await st()));
      // the save goes: its links land in row 101, the weight is fixed by hand there, and the answer is lost
      ctl.mode = 'lose';
      await t.ev('retryLinks(true), 1'); await G.idle(t);
      if (ctl.lost !== 1 || P.linked(be, 101).length !== 2) throw new Error(`setup: the save didn't land: ${ctl.lost} / ${JSON.stringify(P.linked(be, 101))}`);
      if (how === 'reopen') await G.reload(t);
      await t.ev('syncDay()'); await G.idle(t);
      await t.ev('retryLinks(true), 1'); await G.idle(t);
      await t.ev('syncDay()'); await G.idle(t);
      let s = await st();
      if (s.row !== 101 || s.lost) fail(`${tag}: a lost its row: ${JSON.stringify(s)}`);
      if (s.w !== '310') fail(`${tag}: a didn't take the weight fixed in its row: ${s.w}`);
      // (a save refused at the old cells waits for its next turn: let it go now)
      if (!s.linked) { await t.ev('patchBox("a", x => { linkFresh(x); }).then(() => { retryLinks(); return 1; })'); await L.waitFor(t, 'S.boxes.get("a").photosLinked', 15000).catch(() => {}); await G.idle(t); }
      await t.ev('syncDay()'); await G.idle(t);
      s = await st();
      const links = P.linked(be, 101).sort();
      if (!s.linked || s.err) fail(`${tag}: a's photos not saved: ${JSON.stringify(s)}`);
      if (links.length !== 2 || JSON.stringify(links) !== JSON.stringify(s.ids)) fail(`${tag}: row 101 links ${JSON.stringify(links)}, a's Drive ids ${JSON.stringify(s.ids)}`);
      const at101 = (await G.boxes(t)).filter(x => x.sheetRow === 101);
      if (at101.length !== 1 || at101[0].id !== 'a') fail(`${tag}: cards at row 101: ${JSON.stringify(at101)}`);
      if (ctl.bodies.some(x => x.op === 'photos' && +x.row !== 101) || P.linked(be, 100).length || P.linked(be, 102).length) fail(`${tag}: photos went to another row`);
      if (G.pageErrors(t).length) fail(`${tag}: page errors ` + JSON.stringify(G.pageErrors(t)));
    } catch (e) { fail(`${tag}: exception ` + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (t) await t.close(); }
  }
  L.report(NAME, ok, why);
})();
