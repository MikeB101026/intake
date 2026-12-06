// RED (backend protocol, lost answers — photos): a photo save whose answer is lost, then the operator removes one of those
// photos. App v40 on backend v11 with box codes (Code.gs itself).
// A box with a label photo and two inside photos is sent. Its photo save reaches the backend — the three files are in
// Drive and their links are in the row — but the answer is lost and the phone stays without signal. The operator sees
// that the last inside photo is of another package, opens it and taps Remove photo, Tap again to remove. The signal
// comes back and the save goes again.
// Today: the phone never learned that photo's Drive file (a link is dropped by its Drive id, which only the lost answer
// carried), so nothing asks for its link to leave: the row keeps linking the removed photo, while the card holds 2
// photos and says "photos linked in AV–BJ". Nothing ever takes that link off.
// Correct (the viewer's rule since v37 F2, g2_lightbox / v40_photos_edit_links: "a removed photo must leave AV–BJ";
// index.html dropLink: "v11 is asked to drop the link of the one that left"; SPEC-8 criterion 3: lost answers are
// recovered): after the save has gone again, the row links exactly the photos the box still holds.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'red_backend_photo_lost_removed';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    let offline = false, lost = 0;
    // the first photo save is done by the backend, its answer is lost; from then on the phone has no signal
    T.ctl.hook = async (op, body) => {
      if (op === 'claude' || op === 'warm') return undefined;
      if (offline) return 'ABORT';
      if (op === 'photosId' && !lost) { lost = 1; const out = T.be.call(body); if (out.error) throw new Error('setup: the save was refused: ' + JSON.stringify(out)); offline = true; return 'ABORT'; }
      return undefined;
    };
    const box = G.readyBox({ id: 'photobox1', row: { customer: 'ALMA', tracking: '1Z0000000000000A01', weight: '4', shipper: 'UPS', contents: 'A (1 TOTAL)' } });
    await G.seed(T.t, [box], ['L1', 'A', 'B']);
    await I.L.waitFor(T.t, '!document.querySelector("#sendBtn").disabled && document.querySelector("#sendBtn").dataset.mode === "send"', 8000);
    await T.t.page.click('#sendBtn');
    await I.L.waitFor(T.t, '!!S.boxes.get("photobox1").sheetRow', 10000);
    for (let i = 0; i < 100 && !offline; i++) await T.t.page.waitForTimeout(100);
    const row = T.sh.findRows(x => x[0] === 'ALMA')[0];
    const fileOf = pid => ([...T.be.drive.files.entries()].find(([, f]) => f.name === `intake photobox1 ${pid}.jpg`) || [])[0];
    const pids = JSON.parse(await T.t.ev('JSON.stringify(S.boxes.get("photobox1").photos)'));
    if (!offline || !row || I.linksAt(T.sh, row).length !== 3 || pids.length !== 3 || pids.some(p => !fileOf(p))) throw new Error('setup: the save did not reach the sheet with its answer lost: ' + JSON.stringify([offline, row, I.linksAt(T.sh, row || 1), pids]));
    if ((await I.st(T.t, 'photobox1')).savedIds.length) throw new Error('setup: the phone got the save\'s answer');
    // no signal: the operator removes the last inside photo in the viewer
    const gonePid = pids[2], goneFile = fileOf(gonePid);
    await T.t.ev(`(openLb(${JSON.stringify(gonePid)}), 1)`);
    await T.t.page.click('#lbDel'); await T.t.page.click('#lbDel');
    await I.L.waitFor(T.t, 'S.boxes.get("photobox1").photos.length === 2', 8000);
    await T.t.page.waitForTimeout(400);
    // the signal is back: the save goes again (and once more, for whatever the first answer asks for)
    offline = false;
    await I.save(T); await I.sync(T); await I.save(T); await G.idle(T.t, 60000);
    const s = await I.st(T.t, 'photobox1'), links = I.linksAt(T.sh, row), keep = pids.slice(0, 2).map(fileOf);
    if (!s.linked || s.photos !== 2) throw new Error('setup: the box did not save again: ' + JSON.stringify({ linked: s.linked, photos: s.photos }));
    if (links.includes(goneFile)) fail(`the box holds 2 photos and its card says they are linked, but row ${row} links ${links.length}: the removed photo's file is still there`);
    if (keep.some(id => !links.includes(id))) fail('a photo the box still holds lost its link: ' + JSON.stringify(links));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
