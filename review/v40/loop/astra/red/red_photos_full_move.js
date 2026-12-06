// PHOTOS (red test, round 8 check; low): the phone's storage is full (box records still fit, a photo's record doesn't — the
// case r_R22_full_storage covers for new shots). The operator opens an inside photo of a box in the sheet and moves it
// to a New box in the viewer. The photo disappears from the screen: it is in no card and not among the photos waiting to
// be sorted, nothing tells the operator, and its link is marked to leave the row. (It comes back as an unsorted photo
// only when the app is closed and opened again.)
// Expected (RULES.md "Nothing may lose a box or photo"; the app's own rule for a full phone: say so, change nothing): the
// photo stays where the operator can see it — in its old card, in the new one, or waiting to be sorted.
// Today: the Move takes the photo out of its box first (saved), then rewrites the photo's record (refused: phone full) and
// stops there — the photo is in memory with a box that doesn't list it.
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'red_photos_full_move';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'fullmovebx', _shapes: ['L1', 'A', 'B'], row: { customer: 'JOHN SMITH', tracking: 'TBA111111111111', weight: '4', shipper: 'AMAZON', contents: 'ALPHA SHOE (1 TOTAL) ///\nBRAVO SOCK (1 TOTAL)' } }]);
    await I.settle(T);
    if (I.linksAt(T.sh, r.fullmovebx).length !== 3) throw new Error('setup: not saved');
    const pid = await T.t.ev('S.boxes.get("fullmovebx").photos[2]');
    await T.t.page.evaluate(() => {                              // the phone is full for photos (as r_R22_full_storage)
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (v, ...a) { if (this.name === 'photos') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return put.call(this, v, ...a); };
    });
    await I.cardText(T.t, 'fullmovebx');
    await T.t.page.click(`[data-id="fullmovebx"] [data-photo="${pid}"]`);
    await T.t.page.selectOption('#lbMove', '__new');
    await T.t.page.click('#lbMoveBtn');
    await T.t.page.waitForTimeout(1200); await G.idle(T.t, 30000);
    const s = await T.t.ev(`JSON.stringify({ has: S.photos.has(${JSON.stringify(pid)}), inCards: allBoxes().filter(b => b.photos.includes(${JSON.stringify(pid)})).length, toSort: pendingPhotos().filter(p => p.id === ${JSON.stringify(pid)}).length, notice: document.querySelector('#notice').hidden ? '' : document.querySelector('#notice').textContent })`).then(JSON.parse);
    if (!s.has || s.inCards + s.toSort < 1) fail(`after Move on a full phone the photo is shown nowhere: in ${s.inCards} cards, ${s.toSort} waiting to be sorted (still stored: ${s.has}); the operator was told “${s.notice.replace(/Dismiss$/, '')}”`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
