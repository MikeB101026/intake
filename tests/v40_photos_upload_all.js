// Owner decision: a box with more than 15 photos uploads every photo to Drive. 17 photos are added to a sent box at once
// (e.g. from the gallery); the app's own link queue saves them in ONE request. Each phase's fake answers like one real
// backend version (never a mix):
//  v11 (backend/Code.gs): every photo is uploaded, the first 15 linked beside AV–BJ's links, reply {links, saved}:
//      all 17 photos get their exact Drive file and the box is saved.
//  v10 (live, commit 258f790): only the first 15 are uploaded and linked, reply {links}: those 15 get their Drive file
//      from the links, the 2 others none (so nothing may ever treat them as in Drive); then the backend is updated to v11
//      and the app reopened: the 2 still only on the phone go to Drive by themselves, the 15 are not sent again.
const { start } = require('./h.js');
let ok = true; const why = [];
const fail = m => { ok = false; why.push(m); };
function fake(ctl) {
  let n = 0;
  return async (op, body) => {
    if (op === 'ping') return { ok: true, v: ctl.v, nextRow: 10 };
    if (op === 'watch') return { names: [] };
    if (op === 'dayRows') return { rows: [], nextRow: 10 };
    if (op !== 'photos') return null;
    ctl.calls.push((body.photos || []).map(p => p.photoId));
    const file = p => { const id = 'drive' + String(++n).padStart(4, '0') + 'xxxxxxxxxxxxxxxx'; return { label: p.label, id, url: `https://drive.google.com/file/d/${id}/view` }; };
    if (ctl.v < 11) {                        // v10: the first 15 only, AV–BJ rewritten with them, links only
      const links = (body.photos || []).slice(0, 15).map(file);
      ctl.pics = links.map(l => l.id);
      return { links: links.map(l => ({ label: l.label, url: l.url })) };
    }
    const saved = (body.photos || []).map(file), links = saved.slice(0, 15);
    for (const l of links) if (ctl.pics.length < 15) ctl.pics.push(l.id);
    return { links: links.map(l => ({ label: l.label, url: l.url })), saved };
  };
}
const ADD17 = `(async () => {
  const c = document.createElement('canvas'); c.width = 8; c.height = 8; c.getContext('2d').fillRect(0,0,8,8);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
  const b = { id: 'many-photos', day: TODAY(), seq: 1, createdAt: Date.now(), photos: [], status: 'sent', row: { customer: 'TEST', tracking: 'TBA123456789012', pieces: 1, weight: '', shipper: '', invoice: false, contents: '' }, proof: [], flags: [], badges: [], edited: {}, sheetRow: 9, noTotals: false };
  await saveBox(b);
  // (calling linkPhotos by hand here would race the app's own link queue; the app only ever runs it through runLinks)
  await attachToBox(b.id, Array.from({ length: 17 }, (_, i) => ({ id: 'p' + i, t: Date.now() + i, blob, box: b.id, kind: i === 0 ? 'label' : 'item', src: 'camera' })));
})()`;
const settled = t => t.page.waitForFunction(() => window.__ev(`(b => b && b.photosLinked && !LINK.running && !LINK.q.length)(S.boxes.get('many-photos'))`), null, { timeout: 15000, polling: 50 });
const state = t => t.ev(`JSON.stringify((b => ({ linked: !!b.photosLinked, saved: (b.savedIds || []).length, err: b.linkError || '',
  mapped: b.photos.filter(id => (S.photos.get(id) || {}).driveId).length, unmapped: b.photos.filter(id => !(S.photos.get(id) || {}).driveId) }))(S.boxes.get('many-photos')))`).then(JSON.parse);
(async () => {
  // v11
  {
    const ctl = { v: 11, calls: [], pics: [] }, t = await start({ backend: fake(ctl) });
    try {
      await t.page.waitForTimeout(250);
      await t.ev(ADD17); await settled(t);
      const s = await state(t);
      if (ctl.calls.length !== 1 || ctl.calls[0].length !== 17) fail('v11: requests ' + JSON.stringify(ctl.calls.map(c => c.length)));
      if (!s.linked || s.saved !== 17 || s.mapped !== 17) fail('v11: ' + JSON.stringify(s));
      if (ctl.pics.length !== 15) fail('v11: AV–BJ holds ' + ctl.pics.length + ' links');
      if (t.errs.length) fail('v11: page errors ' + JSON.stringify(t.errs));
    } catch (e) { fail('v11: exception ' + String(e.message).split('\n')[0]); } finally { await t.close(); }
  }
  // v10, then the backend goes to v11 and the app is opened again
  {
    const ctl = { v: 10, calls: [], pics: [] }, t = await start({ backend: fake(ctl) });
    try {
      await t.page.waitForTimeout(250);
      await t.ev(ADD17); await settled(t);
      let s = await state(t);
      if (ctl.calls.length !== 1 || ctl.calls[0].length !== 17) fail('v10: requests ' + JSON.stringify(ctl.calls.map(c => c.length)));
      if (s.mapped !== 15 || s.saved !== 0 || JSON.stringify(s.unmapped) !== '["p15","p16"]') fail('v10: photos marked in Drive ' + JSON.stringify(s));
      ctl.v = 11; ctl.calls = [];
      await t.page.reload({ waitUntil: 'load' });
      await t.page.waitForFunction(() => typeof window.__ev === 'function');
      await t.page.waitForFunction(() => window.__ev('S.ready && S.bv === 11'), null, { timeout: 15000, polling: 50 });
      await settled(t); await t.page.waitForTimeout(300); await settled(t);
      s = await state(t);
      const sent = ctl.calls.flat();
      if (JSON.stringify(sent.slice().sort()) !== '["p15","p16"]') fail('after v11: sent again ' + JSON.stringify(ctl.calls));
      if (!s.linked || s.mapped !== 17) fail('after v11: ' + JSON.stringify(s));
      if (t.errs.filter(e => !/Failed to load resource/.test(e)).length) fail('v10: page errors ' + JSON.stringify(t.errs));
    } catch (e) { fail('v10: exception ' + String(e.message).split('\n')[0]); } finally { await t.close(); }
  }
  console.log(ok ? 'PASS v40_photos_upload_all' : 'FAIL v40_photos_upload_all ' + why.join('; '));
  process.exit(ok ? 0 : 1);
})();
