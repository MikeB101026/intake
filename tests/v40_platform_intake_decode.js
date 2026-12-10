// Recheck-4 #43: every full-size decode of a photo coming in (gallery, PHONE CAMERA) was kept alive for 15 s by the
// decode cache, although nothing decodes that file again. A gallery import of several 12 MP photos held them all at
// once (about 48 MB each), enough for iPhone Safari to reload the page mid-import. Now an incoming photo's full-size
// bitmap is closed as soon as it is scaled, and the stored photos are still saved and usable.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_platform_intake_decode';
(async () => {
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend: L.makeBackend({}) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await L.waitFor(t, 'S.ready', 15000);
    // Count the bitmaps the page decodes and closes; "big" = a full-size intake decode (3000 px wide here).
    await t.page.evaluate(() => {
      const live = window.__live = new Set(), cib = window.createImageBitmap, close = ImageBitmap.prototype.close;
      window.__bigMade = 0;
      window.createImageBitmap = function (...a) { return cib.apply(this, a).then(b => { live.add(b); if (b.width >= 3000) window.__bigMade++; return b; }); };
      ImageBitmap.prototype.close = function () { live.delete(this); return close.call(this); };
    });
    // Five distinct 3000 x 2250 JPEGs, picked from the gallery at once.
    const files = [];
    for (let i = 0; i < 5; i++) {
      const b64 = await t.page.evaluate(async i => {
        const c = document.createElement('canvas'); c.width = 3000; c.height = 2250; const g = c.getContext('2d');
        g.fillStyle = `hsl(${i * 60}, 60%, 55%)`; g.fillRect(0, 0, 3000, 2250); g.fillStyle = '#000'; g.font = '400px sans-serif'; g.fillText('PHOTO ' + i, 200, 1200);
        const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
        const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode.apply(null, u.subarray(k, k + 0x8000));
        return btoa(s);
      }, i);
      files.push({ name: `IMG_${i}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
    }
    const t0 = Date.now();
    await t.page.setInputFiles('#pickAll', files);
    await L.waitFor(t, 'S.photos.size >= 5 && !(S.saving > 0)', 20000);
    const took = Date.now() - t0;
    const st = await t.page.evaluate(() => ({ made: window.__bigMade, liveBig: [...window.__live].filter(b => b.width >= 3000).length }));
    if (st.made < 5) fail('setup: the import did not decode the five photos at full size: ' + JSON.stringify(st));
    if (took > 12000) fail('setup: import took too long to tell (' + took + ' ms)');
    if (st.liveBig !== 0) fail(`${st.liveBig} full-size decodes still held in memory after the import (of ${st.made})`);
    // the photos themselves were stored at 2400 px and can be decoded again
    const saved = await t.ev(`Promise.all([...S.photos.values()].map(p => createImageBitmap(p.blob).then(b => { const w = Math.max(b.width, b.height); b.close(); return w; }))).then(a => a.join(','))`);
    if (saved.split(',').length !== 5 || saved.split(',').some(w => +w !== 2400)) fail('stored photos: ' + saved);
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + (e && e.stack || e)); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
