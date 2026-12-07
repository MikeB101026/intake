// Settings purge needs the links the coded row holds now. The office can clear one after the phone's last save,
// without changing A–G. Keep that copy on the phone and delete only the photo with a current link.
const I = require('./lib_ids.js');
const NAME = 'v40_loop_purge_stale_links';
(async () => {
  let T;
  try {
    T = await I.open();
    const id = 'stalephoto';
    const row = (await I.sendBoxes(T, [{ id }]))[id];
    const before = await I.st(T.t, id);
    const linked = I.linksAt(T.sh, row);
    if (!before.linked || before.photos !== 2 || linked.length !== 2) throw Error('Setup did not save both photos');
    await T.t.ev(`patchBox("${id}", x => { x.createdAt -= 9 * 86400000; }).then(() => 1)`);
    const removed = linked[0];
    T.sh.set(row, 48, '');
    const sheet = I.snap(T.sh, row);
    if (!(await I.st(T.t, id)).rowLinkIds.includes(removed)) throw Error('Setup did not leave the stale link on the phone');
    await T.t.page.click('#gearBtn');
    await T.t.page.click('#purgeBtn');
    await T.t.page.click('#purgeBtn');
    await T.t.page.waitForFunction(() => /^Deleted /.test(document.querySelector('#storeInfo').textContent));
    const left = await T.t.ev(`allPhotosMeta().then(ps => ps.filter(p => p.box === "${id}").map(p => p.driveId))`);
    const ok = left.length === 1 && left[0] === removed && I.snap(T.sh, row) === sheet;
    I.report(NAME, ok, `Expected only the photo whose link was cleared to remain on the phone, got ${JSON.stringify(left)}`);
  } catch (e) {
    I.report(NAME, false, e.message);
  } finally {
    if (T) await T.t.close();
  }
})();
