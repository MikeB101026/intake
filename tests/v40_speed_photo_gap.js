// SPEED A2 (owner, Dec 9 2026): a photo save (photosId: it takes the backend's lock, like a send) waits while a send is
// on its way, then goes by itself — the rows go into the sheet first. No photo is lost: every photo of both boxes ends up
// in Drive and linked on its row. Runs on the real backend/Code.gs (v11, box codes on).
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_speed_photo_gap';
const spec = (id, n) => G.readyBox({ id, seq: n, row: { customer: 'BOX ' + n, tracking: 'TBA' + String(800000000000 + n), shipper: 'UPS', contents: 'ITEM ' + n + ' (1 TOTAL)' } });
(async () => {
  const T = await I.open();
  const t = T.t;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const seen = [];
  let release = null;
  try {
    await G.seed(t, [spec('gapa', 1), spec('gapb', 2)]);
    T.ctl.hook = async (op, body) => {
      seen.push({ op, at: Date.now(), ids: (body.rows || []).map(r => r.id), stamp: body.stamp || '' });
      if (op === 'append' && (body.rows || []).some(r => r.id === 'gapb')) await new Promise(r => { release = r; });
    };
    // box A is sent; its photos wait in the queue (the photo saver is held for a moment by the test)
    await t.ev('LINK.running = true, 1');
    await t.ev(`planSend([S.boxes.get('gapa')]).then(() => 1)`);
    if (!(await t.ev(`LINK.q.includes('gapa')`))) throw new Error('setup: box A’s photos are not queued');
    // box B's send is on its way (its answer held); now the photo saver runs
    await t.ev(`planSend([S.boxes.get('gapb')]), 1`);
    for (let i = 0; i < 100 && !release; i++) await L.sleep(50);
    if (!release) throw new Error('setup: box B’s send never went');
    await t.ev('(LINK.running = false, runLinks(), 1)');
    await L.sleep(2000);
    const during = seen.filter(x => x.op === 'photosId');
    if (during.length) fail('a photo save went while a send was on its way: ' + JSON.stringify(during));
    const tRel = Date.now(); release();
    await G.idle(t, 60000);
    await I.save(T);
    const saves = seen.filter(x => x.op === 'photosId');
    if (!saves.length) fail('box A’s photos never went after the send');
    if (saves.some(x => x.at < tRel)) fail('a photo save went before the send answered');
    for (const id of ['gapa', 'gapb']) {
      const s = await I.st(t, id);
      if (!s.row || !s.linked || s.savedIds.length !== s.photos || I.linksAt(T.sh, s.row).length !== s.photos) fail(`box ${id}: photos not all saved and linked: ` + JSON.stringify({ row: s.row, linked: s.linked, saved: s.savedIds.length, photos: s.photos, links: s.row && I.linksAt(T.sh, s.row).length }));
    }
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (release) release(); await t.close(); }
  I.report(NAME, ok, why);
})();
