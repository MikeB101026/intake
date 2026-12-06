// PHOTOS (red test, round 8 check): a shot taken with + Camera on the card of a row typed by hand is ERASED from the phone
// by the sheet check, with no message, when the check finds that row changed — Drive never had the photo.
// The day's log holds 150 rows typed in the office (no box codes: every one is a "typed in sheet" card here — as on the
// day box codes are turned on, on any earlier day, or in a log that is typed by hand). The operator opens + Camera on
// the card of one of them. Meanwhile the office types a forgotten package in at the top of the day (every row below
// moves down one) and fixes that row's weight. The 30-second sheet check comes; while it renumbers the cards (seconds
// with this many rows) the operator presses the shutter — the photo is stored in the card.
// Expected (RULES.md: "Nothing may lose a box or photo"; SPEC-8 3.4 step 5: "A typed card not seen again is deleted if
// it holds nothing of its own (no photos shot here, no edits). Otherwise it stays, with stateInfo.why 'typed-changed'"):
// the photo is still on the phone afterwards — in its card, or waiting to be sorted.
// Today: syncIds lists the typed cards BEFORE its loop and judges "nothing of its own" on those box objects AFTER it; a
// photo stored meanwhile is in a new box object (attachToBox), so the old one still looks empty, and removeQuiet()
// then drops every photo of the card as it is NOW — the new shot included.
const I = require('./lib_ids.js'), { G, L, G6 } = I;
const NAME = 'red_photos_typed_sync_shot';
const N = 150;
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    for (let i = 0; i < N; i++) G6.boxRow(T.sh, 100 + i, T.day, I.C('CUSTOMER ' + (i + 1), '1Z999AA1' + String(1000000000 + i), String(5 + (i % 40)), 'THING ' + (i + 1)));
    T.be.props.set('NEXT_ROW', String(100 + N));
    await I.sync(T);
    const cards = await I.cards(T.t, T.day);
    if (cards.length !== N || cards.some(c => c.state !== 'typed')) throw new Error('setup: ' + cards.length + ' cards');
    const X = cards[N - 1], first = cards[0];               // X: the card of the day's last typed row
    // + Camera on X's card (open, nothing shot yet)
    await T.t.ev('(S.expanded.clear(), render(), 1)');
    await G.G2.expand(T.t, X.id);
    await T.t.page.click(`[data-id="${X.id}"] [data-act="cam"]`);
    await L.waitFor(T.t, 'CAM.stream && document.querySelector("#video").videoWidth > 0', 15000);
    // the office: a forgotten package typed in at the top of the day; X's weight fixed
    T.sh.insertRowsBefore(100, 1); G6.boxRow(T.sh, 100, T.day, I.C('FORGOTTEN ONE', '1Z999AA19999999999', '2', 'KETTLE'));
    T.sh.set(X.row + 1, 4, 77);
    // the sheet check; the shutter is pressed while it renumbers the cards
    const sync = T.t.ev('syncDay().then(() => 1)'); sync.catch(() => {});
    await L.waitFor(T.t, `S.boxes.get(${JSON.stringify(first.id)}).sheetRow === 101`, 20000);
    await T.t.page.click('#shutter');
    await L.waitFor(T.t, 'S.photos.size > 0', 20000);      // stored in the card (the check is still running: see `during`)
    const during = await T.t.ev(`JSON.stringify({ card: (S.boxes.get(${JSON.stringify(X.id)}) || { photos: [] }).photos.length, checking: syncBusy })`).then(JSON.parse);
    await sync; await G.idle(T.t, 30000); await T.t.page.waitForTimeout(300);
    // the photo the operator took is still on the phone
    const after = await T.t.ev(`Promise.all([allPhotosMeta(), 0]).then(([a]) => JSON.stringify({ stored: a.length, shown: S.photos.size, inCard: allBoxes().filter(b => b.photos.length).length, toSort: pendingPhotos().length, card: S.boxes.has(${JSON.stringify(X.id)}), notice: document.querySelector('#notice').hidden ? '' : document.querySelector('#notice').textContent }))`).then(JSON.parse);
    if (after.stored < 1 || after.shown < 1 || after.inCard + after.toSort < 1) fail(`the shot taken on the typed card during the sheet check is gone from the phone: ${after.stored} photo(s) stored, ${after.inCard} in a card, ${after.toSort} waiting to be sorted, its card ${after.card ? 'kept' : 'removed'}, notice “${after.notice}” (stored in its card while the check ran: ${during.card === 1 && during.checking})`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
