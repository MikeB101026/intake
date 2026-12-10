// Owner decision: a box with more than 15 photos uploads every photo to Drive. 17 photos are added to a sent box at once
// (e.g. from the gallery); the app's own link queue saves them in ONE request (backend/Code.gs itself, box codes on):
// every photo is uploaded, the first 15 linked in AV–BJ, each photo gets its exact Drive file and the box is saved.
// Box codes (v40 fix 8): against the live v10 (258f790) the app is in WAIT mode — nothing is sent (v10 would upload 15
// and rewrite AV–BJ); once the backend is v11 with codes and the app reopened, all 17 go, in one request.
const { start } = require('./h.js');
const G6 = require('./lib_g6.js');
let ok = true; const why = [];
const fail = m => { ok = false; why.push(m); };
const ID = 'manyphotos', STAMP = G6.stampOf(ID, ''), TRK = 'TBA123456789012';
const ADD17 = `(async () => {
  const c = document.createElement('canvas'); c.width = 8; c.height = 8; c.getContext('2d').fillRect(0,0,8,8);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
  const row = { customer: 'TEST', tracking: '${TRK}', pieces: 1, weight: '', shipper: '', invoice: false, contents: '' };
  const b = { id: '${ID}', day: TODAY(), seq: 1, createdAt: Date.now(), photos: [], status: 'sent', row, proof: [], flags: [], badges: [], edited: {}, sheetRow: 100, noTotals: false,
    rid: '${STAMP}', rowState: 'ok', tab: 'MAIN LOG (MBS)', accepted: cells({ row, day: TODAY() }).slice(0, 7), sentCells: cells({ row, day: TODAY() }) };
  await saveBox(b);
  // (calling linkPhotos by hand here would race the app's own link queue; the app only ever runs it through runLinks)
  await attachToBox(b.id, Array.from({ length: 17 }, (_, i) => ({ id: 'p' + i, t: Date.now() + i, blob, box: b.id, kind: i === 0 ? 'label' : 'item', src: 'camera' })));
})()`;
const sheet = be => { G6.sepRow(be.sh, 99, G6.today()); G6.boxRow(be.sh, 100, G6.today(), ['TEST', TRK, '1', '', '', 'NO INVOICE', '']); be.sh.set(100, 63, STAMP); };
const settled = t => t.page.waitForFunction(() => window.__ev(`(b => b && b.photosLinked && !LINK.running && !LINK.q.length)(S.boxes.get('${'manyphotos'}'))`), null, { timeout: 20000, polling: 50 });
const state = t => t.ev(`JSON.stringify((b => ({ linked: !!b.photosLinked, saved: (b.savedIds || []).length, err: b.linkError || '',
  mapped: b.photos.filter(id => (S.photos.get(id) || {}).driveId).length }))(S.boxes.get('${ID}')))`).then(JSON.parse);
const links = be => { const o = []; for (let c = 48; c <= 62; c++) if (be.sh.get(100, c)) o.push(c); return o.length; };
(async () => {
  // v11 with box codes
  {
    const be = G6.idsBackend({ props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day: G6.today() }) } }), ctl = {}; sheet(be);
    const t = await start({ backend: G6.harnessBackend(be, ctl) });
    try {
      await t.page.waitForFunction(() => window.__ev('S.ready && idMode()'), null, { timeout: 15000, polling: 50 });
      await t.ev(ADD17); await settled(t);
      const s = await state(t), calls = ctl.bodies.filter(b => b.op === 'photosId');
      if (calls.length !== 1 || calls[0].photos.length !== 17 || calls[0].stamp !== STAMP) fail('v11: requests ' + JSON.stringify(calls.map(c => c.photos.length)));
      if (!s.linked || s.saved !== 17 || s.mapped !== 17) fail('v11: ' + JSON.stringify(s));
      if (links(be) !== 15) fail('v11: AV–BJ holds ' + links(be) + ' links');
      if (t.errs.length) fail('v11: page errors ' + JSON.stringify(t.errs));
    } catch (e) { fail('v11: exception ' + String(e.message).split('\n')[0]); } finally { await t.close(); }
  }
  // the live v10 (WAIT: nothing is sent), then v11 with codes and the app opened again
  {
    const be = G6.idsBackend({ props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day: G6.today() }) } }), ctl = {}; sheet(be);
    const be10 = G6.loadBackend({ src: G6.v10src(), props: { NEXT_ROW: '101' } });
    be10.ctx.SpreadsheetApp.openById = () => be.ss; be10.ctx.DriveApp = be.ctx.DriveApp;
    ctl.hook = async (op, body) => op === 'claude' || op === 'warm' ? undefined : be10.call(body);
    const t = await start({ backend: G6.harnessBackend(be, ctl) });
    try {
      await t.page.waitForFunction(() => window.__ev('S.ready && S.bvLive && S.bv === 10'), null, { timeout: 15000, polling: 50 });
      await t.ev(ADD17); await t.page.waitForTimeout(1500);
      await t.page.waitForFunction(() => window.__ev('!LINK.running && !LINK.q.length'), null, { timeout: 15000, polling: 50 });
      const sent10 = ctl.bodies.filter(b => /^photos/.test(b.op));
      if (sent10.length || links(be)) fail('v10: photos sent: ' + JSON.stringify(sent10.map(b => [b.op, (b.photos || []).length])));
      ctl.hook = null;
      await t.page.reload({ waitUntil: 'load' });
      await t.page.waitForFunction(() => typeof window.__ev === 'function');
      await t.page.waitForFunction(() => window.__ev('S.ready && idMode()'), null, { timeout: 15000, polling: 50 });
      await settled(t); await t.page.waitForTimeout(300); await settled(t);
      const s = await state(t), calls = ctl.bodies.filter(b => b.op === 'photosId');
      if (calls.length !== 1 || calls[0].photos.length !== 17) fail('after v11: requests ' + JSON.stringify(calls.map(c => c.photos.length)));
      if (!s.linked || s.mapped !== 17 || links(be) !== 15) fail('after v11: ' + JSON.stringify(s) + ' links ' + links(be));
      if (t.errs.filter(e => !/Failed to load resource/.test(e)).length) fail('v10: page errors ' + JSON.stringify(t.errs));
    } catch (e) { fail('v10: exception ' + String(e.message).split('\n')[0]); } finally { await t.close(); }
  }
  console.log(ok ? 'PASS v40_photos_upload_all' : 'FAIL v40_photos_upload_all ' + why.join('; '));
  process.exit(ok ? 0 : 1);
})();
