// RED (bind): a row typed by hand in the office shows on the phone as a card ("typed in sheet"). The operator opens that
// card and taps + Camera to photograph the box. While the camera is open the office types on in the same row (here: fills
// in the weight), and the 30-second sheet check runs. Then the operator takes two shots and taps DONE.
// Expected (RULES.md: nothing may lose a box or photo; spec 3.4 step 5: a typed card goes only when it holds nothing of
// its own; spec 3.8 / owner question 3: a refused attach leaves "its photos … on the phone", on its card): the two shots
// are on a card of that row.
// Today: the sheet check deletes the card under the open camera (its row "is no longer there as it was") and makes a
// new one; the camera still says BOX #1; the shots belong to no box — "2 photos waiting to be sorted", sorted by a paid
// call, with no word to the operator.
const I = require('./lib_ids.js'), { G, L, G2 } = I;
const NAME = 'v40_loop_bind_typed_cam';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    I.G6.boxRow(T.sh, 100, T.day, ['OFFICE ROW', 'DELIVERED BY ACME', '1', '', 'ACME', 'NO INVOICE', 'CHAIRS (1 TOTAL)']); T.be.props.set('NEXT_ROW', '101');
    await I.sync(T);
    const cs = await I.cards(T.t, T.day);
    if (cs.length !== 1 || cs[0].state !== 'typed' || cs[0].row !== 100) throw new Error('setup: the typed card ' + JSON.stringify(cs));
    const id = cs[0].id;
    await G2.expand(T.t, id);
    await T.t.page.click(`[data-id="${id}"] [data-act="cam"]`);                      // + Camera on the card
    await L.waitFor(T.t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 15000);
    T.sh.set(100, 4, 55);                                                           // the office fills in the weight
    await T.t.ev('syncDay().then(() => 1)'); await L.waitFor(T.t, '!syncBusy', 15000);   // the 30-second sheet check
    await T.t.page.click('#shutter'); await T.t.page.waitForTimeout(300); await T.t.page.click('#shutter');
    await L.waitFor(T.t, '[...S.photos.values()].filter(p => p.src === "camera").length === 2', 15000);
    await T.t.page.click('#camDone');
    await L.waitFor(T.t, 'document.querySelector("#cam").hidden', 10000);
    await T.t.page.waitForTimeout(1500); await G.idle(T.t, 60000);
    const shots = JSON.parse(await T.t.ev('JSON.stringify([...S.photos.values()].filter(p => p.src === "camera").map(p => ({ id: p.id, box: p.box || null })))'));
    const boxes = JSON.parse(await T.t.ev('JSON.stringify(allBoxes().map(b => ({ id: b.id, row: b.sheetRow, c: b.row.customer, photos: b.photos })))'));
    const onRow = boxes.filter(b => b.row === 100 && shots.every(s => b.photos.includes(s.id)));
    if (shots.length !== 2) fail('shots kept: ' + shots.length);
    const loose = shots.filter(s => !s.box || !boxes.some(b => b.id === s.box)).length;
    if (loose) fail(`${loose} of the 2 shots taken with + Camera on the row's card belong to no box ("waiting to be sorted")`);
    if (!onRow.length) fail('no card of row 100 holds the two shots: ' + JSON.stringify(boxes.map(b => ({ row: b.row, c: b.c, photos: b.photos.length }))));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
