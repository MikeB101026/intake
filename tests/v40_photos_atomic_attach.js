const { start } = require('./h.js');
(async () => {
  const t = await start({ linked: false }); let ok = true;
  try {
    await t.page.waitForTimeout(200);
    const state = await t.ev(`(async () => {
      const b = { id:'attach-box', day:TODAY(), seq:1, createdAt:Date.now(), photos:[], status:'new', row:{ customer:'', tracking:'', pieces:1, weight:'', shipper:'', invoice:false, contents:'' }, proof:[], flags:[], badges:[], edited:{}, sheetRow:null };
      await saveBox(b);
      const calls = [], original = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function(stores, mode, options) { calls.push({ stores:Array.from(typeof stores === 'string' ? [stores] : stores), mode }); return original.call(this, stores, mode, options); };
      const blob = new Blob([new Uint8Array([1,2,3])], { type:'image/jpeg' });
      await Promise.all([
        attachToBox(b.id, [{ id:'first', t:1, blob, box:b.id, kind:'item' }]),
        attachToBox(b.id, [{ id:'second', t:2, blob, box:b.id, kind:'item' }])
      ]);
      IDBDatabase.prototype.transaction = original;
      return { photos:S.boxes.get(b.id).photos.sort(), calls };
    })()`);
    const parsed = typeof state === 'string' ? JSON.parse(state) : state;
    const writes = parsed.calls.filter(c => c.mode === 'readwrite');
    ok = JSON.stringify(parsed.photos) === JSON.stringify(['first','second']) && writes.length === 2 && writes.every(c => JSON.stringify(c.stores.sort()) === JSON.stringify(['boxes','photos']));
    if (t.errs.length) ok = false;
  } catch (e) { console.log(e.message); ok = false; } finally { await t.close(); }
  console.log(ok ? 'PASS v40_photos_atomic_attach' : 'FAIL v40_photos_atomic_attach'); process.exit(ok ? 0 : 1);
})();
