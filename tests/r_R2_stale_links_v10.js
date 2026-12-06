// R2 against the LIVE backend v10 (lib_g2's faithful fake: it rewrites AV–BJ with exactly the photos sent). Two phones,
// one sheet: a photo save from phone B must never cost phone A's box its links, whatever B's last sync saw. (r_R2 checks
// the same with backend v11, which adds links.) With v10, B can't save a photo on A's row without sending A's photos
// again as new Drive files and blanking whatever A linked since B's last sync, so B keeps its photo on the phone, says
// it waits for backend v11, and sends nothing.
//  1) A sends box #1; B's sync shows its row with no links yet; A's save lands; B adds a photo (+ Camera, DONE) before
//     its next sync: AV–BJ keeps A's 3 (v40 before: B sent only its own photo and v10 wrote just that one).
//  2) Box #2: B adds a photo while A's save is still under way: A's links land and stay.
//  3) Box #3: B remembers backend v11 from an earlier start (the backend was rolled back to v10 since) and its start-up
//     check didn't answer: before relying on v11 it asks again, so it never sends only its own photo to v10.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'r_R2_stale_links_v10';
(async () => {
  const ctl = {}, base = G.makeBackend2(ctl), gates = {}, offB = new Set();
  const hold = row => { let open; gates[row] = { p: new Promise(r => { open = r; }), open: () => { delete gates[row]; open(); } }; };
  const bPhotos = [];
  const forA = async (op, body, calls) => { if (op === 'photos' && gates[+body.row]) await gates[+body.row].p; return base(op, body, calls); };
  const forB = async (op, body, calls) => { if (op === 'photos') bPhotos.push({ row: +body.row, n: (body.photos || []).length }); return offB.has(op) ? 'ABORT' : base(op, body, calls); };
  const repo = process.env.REPO || require('path').resolve(__dirname, '..');
  const A = await start({ repo, backend: forA });
  const B = await start({ repo, backend: forB });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const linked = row => { const r = ctl.sheet.rows.find(x => x.row === row); return (r && r.pics || []).map(p => { const f = ctl.drive.get(p.id); return f ? L.idOf(f.b64) : '??'; }).sort().join(','); };
  const syncB = () => B.ev('(syncBusy = false, syncDay().then(() => { syncBusy = true; return 1; }))');
  const bCard = row => B.ev(`(allBoxes().find(b => b.sheetRow === ${row}) || {}).id`);
  async function aSends(shapes, row) {
    hold(row);
    for (const s of shapes) await L.phonePhoto(A, s);
    await L.waitFor(A, '!S.sortP.size');
    await A.page.click('#curFinish');
    await L.waitFor(A, `allBoxes().some(b => b.sheetRow === ${row}) && S.linking`, 30000);   // in the sheet, its photo save held
    await syncB();
    await L.waitFor(B, `allBoxes().some(b => b.imported && b.sheetRow === ${row})`, 10000);
    if ((await B.ev(`JSON.stringify(allBoxes().find(b => b.sheetRow === ${row}).pics)`)) !== '[]') throw new Error(`setup: row ${row} had links at B's sync`);
  }
  async function bShoots(row) {
    const id = await bCard(row);
    await G.camOnCard(B, id, 1);
    await B.page.click('#camDone');
    await L.waitFor(B, 'document.querySelector("#cam").hidden', 10000);
    return id;
  }
  const aSaved = row => L.waitFor(A, `allBoxes().some(b => b.sheetRow === ${row} && b.photosLinked)`, 20000).then(() => G.idle(A));
  // B's card keeps its photo on the phone, not saved, and says why
  const bKept = async (id, label) => {
    const b = await G.box(B, id);
    if (b.linked || !/backend v11/.test(b.linkError)) fail(`${label}: B's card ${JSON.stringify({ n: b.n, linked: b.linked, err: b.linkError })}`);
    // (the card may also hold copies of A's photos loaded from Drive)
    const own = JSON.parse(await B.ev(`JSON.stringify(S.boxes.get(${JSON.stringify(id)}).photos.map(p => S.photos.get(p)).filter(p => !p || p.src !== 'drive').map(p => p ? p.driveId || '' : 'gone'))`));
    if (JSON.stringify(own) !== '[""]') fail(`${label}: B's own photo on the phone: ${JSON.stringify(own)}`);
  };
  try {
    await A.page.waitForTimeout(600); await B.page.waitForTimeout(300);
    await B.ev('(syncBusy = true, 1)');
    // 1) B adds its photo right after A's save landed
    await aSends(['L1', 'A', 'B'], 100);
    gates[100].open(); await aSaved(100);
    if (linked(100) !== 'A,B,L1') throw new Error('setup: row 100 after A\'s save: ' + linked(100));
    const c1 = await bShoots(100);
    await B.page.waitForTimeout(800); await G.idle(B, 60000);
    if (linked(100) !== 'A,B,L1') fail(`1) row 100 links ${linked(100)} (expected A's 3)`);
    await bKept(c1, '1)');
    // 2) B adds its photo while A's save is still under way
    await aSends(['L2', 'C', 'D'], 101);
    const c2 = await bShoots(101);
    await B.page.waitForTimeout(1000);
    gates[101].open(); await aSaved(101);
    await B.page.waitForTimeout(500); await G.idle(B, 60000);
    if (linked(101) !== 'C,D,L2') fail(`2) row 101 links ${linked(101)} (expected A's 3)`);
    await bKept(c2, '2)');
    // 3) B restarts remembering v11; its start-up check gets no answer
    await aSends(['L3', 'E', 'F'], 102);
    gates[102].open(); await aSaved(102);
    await B.page.evaluate(() => localStorage.setItem('bv3:https://backend.test/exec', '11'));
    offB.add('ping');
    await G.reload(B);
    await L.waitFor(B, 'S.ready && S.bv === 11', 10000);             // the remembered version
    await B.page.waitForTimeout(1500); offB.clear();
    await B.ev('(syncBusy = true, 1)');
    const c3 = await bCard(102);
    if (!c3) throw new Error('setup: B has no card for row 102');
    await bShoots(102);
    await B.page.waitForTimeout(800); await G.idle(B, 60000);
    if (linked(102) !== 'E,F,L3') fail(`3) row 102 links ${linked(102)} (expected A's 3)`);
    await bKept(c3, '3)');
    if (bPhotos.length) fail('B sent photo saves to backend v10: ' + JSON.stringify(bPhotos));
    const errs = [...A.errs, ...B.errs].filter(e => !/Failed to load resource|ERR_FAILED/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { for (const g of Object.values(gates)) g.open(); await A.close(); await B.close(); }
  L.report(NAME, ok, why);
})();
