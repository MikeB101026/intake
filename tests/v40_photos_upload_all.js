const { start } = require('./h.js');
(async () => {
  const ctl = { uploaded: 0, calls: 0 };
  const t = await start({ backend: async (op, body) => {
    if (op === 'photos') { ctl.calls++; ctl.uploaded = body.photos.length; return { saved: body.photos.map((p, i) => ({ label: p.label, id: 'drive-' + i, url: 'https://drive.test/' + i })), links: body.photos.slice(0, 15) }; }
    if (op === 'ping') return { ok: true, v: 10, nextRow: 10 };
    if (op === 'watch') return { names: [] };
    if (op === 'dayRows') return { rows: [], nextRow: 10 };
    return null;
  } }); let ok = true;
  try {
    await t.page.waitForTimeout(250);
    await t.ev(`(async () => {
      const c = document.createElement('canvas'); c.width = 8; c.height = 8; c.getContext('2d').fillRect(0,0,8,8);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
      const b = { id: 'many-photos', day: TODAY(), seq: 1, createdAt: Date.now(), photos: [], status: 'sent', row: { customer: 'TEST', tracking: 'TBA123456789012', pieces: 1, weight: '', shipper: '', invoice: false, contents: '' }, proof: [], flags: [], badges: [], edited: {}, sheetRow: 9, noTotals: false };
      await saveBox(b);
      // 17 photos added to a sent box at once (e.g. from the gallery): the app's own link queue saves them to Drive.
      // (Calling linkPhotos by hand here would race that queue; the app only ever runs it through runLinks.)
      await attachToBox(b.id, Array.from({ length: 17 }, (_, i) => ({ id: 'p' + i, t: Date.now() + i, blob, box: b.id, kind: i === 0 ? 'label' : 'item', src: 'camera' })));
      const t0 = Date.now();
      while ((!S.boxes.get(b.id).photosLinked || LINK.running || LINK.q.length) && Date.now() - t0 < 10000) await new Promise(r => setTimeout(r, 25));
    })()`);
    const state = JSON.parse(await t.ev("JSON.stringify({linked:S.boxes.get('many-photos').photosLinked, saved:S.boxes.get('many-photos').savedIds.length, mapped:S.boxes.get('many-photos').photos.filter(id=>S.photos.get(id).driveId).length})"));
    ok = ctl.calls === 1 && ctl.uploaded === 17 && state.linked && state.saved === 17 && state.mapped === 17 && !t.errs.length;
  } catch (e) { console.log(e.message); ok = false; } finally { await t.close(); }
  console.log(ok ? 'PASS v40_photos_upload_all' : 'FAIL v40_photos_upload_all'); if (!ok) console.log(JSON.stringify({ calls: ctl.calls, uploaded: ctl.uploaded }));
  process.exit(ok ? 0 : 1);
})();
