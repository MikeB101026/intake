// The owner's 6 Dec report (inside photos loose under one contents line, no warning) on the app's OTHER read: the full
// read that "Read again" does (readOnce: every photo in one request, the answer says which images each line came from).
// Nothing checks that answer either: a box that showed three lines and a count doubt (Check) is read again, the answer
// names one line with one photo and no doubt, and the box turns Ready — auto-send puts it into the sheet with one of
// its three items, the other two photos loose on the card without a word.
// Planner's decision: after a read, every inside photo that is not a slip or invoice is on a contents line or the card
// shows a clear flag for it, and the box needs checking (never sent by itself).
const R = require('./lib_loop_reads.js');
const NAME = 'v40_loop_reread_loose';
(async () => {
  const ai = {
    merge: arr => ({ contents: arr.map(e => ({ item: e.items[0].item, qty: 1, photos: [e.n] })), flags: ['COUNT UNSURE — ECHO FAN: SAME ITEM OR MORE?'] }),
    // the full read (images: 1 = the label, 2–4 = the inside photos): one line, from image 2
    main: () => ({ customer: 'MARY JONES', tracking: 'TBA222222222222', weight_printed: '7', weight_unit: 'lb', shipper: 'AMAZON', invoice: false, label_photo: 1, label_box: null,
      contents: [{ item: 'ECHO FAN', qty: 1, photos: [2] }], flags: [], badges: [] }),
  };
  const { T, t } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await R.autoSendOn(t);
    const id = await R.shootBox(t, ['L2', 'E', 'F', 'G']);
    await R.settle(t, 800);
    const b0 = await R.box(t, id);
    if (b0.view !== 'check' || b0.proof.length !== 3) throw new Error('setup: the first read (three lines, a count doubt): ' + JSON.stringify(b0));
    await R.I.tap(T, id, 'reread');                   // the operator taps Read again on the card
    await R.settle(t);
    const b = await R.box(t, id), d = await R.drawn(t, id), card = await R.cardText(t, id);
    // A clear flag: the "nothing read: retake it" words, or a flag / reason that names each loose photo by its number.
    const names = n => [...b.flags, ...b.reasons].some(x => new RegExp(`\\bPHOTOS?\\b[^.;]*?#?\\b${n}\\b`, 'i').test(x));
    const said = R.NOTHING_READ.test(card) || [...b.flags, ...b.reasons].some(x => R.NOTHING_READ.test(x)) || (!!d && d.loose.every(names));
    if (!d) fail('the box has no card to look at after Read again');
    else if (d.loose.length && !said) fail(`photos ${d.loose.join(' and ')} are on no contents line after Read again and the card says nothing about them (Contents: ${JSON.stringify(b.contents)})`);
    if (b.sheetRow || R.sheetRows(T).some(r => r.cells[1] === 'TBA222222222222')) fail('the box went into the sheet by itself, without a check, as ' + JSON.stringify((R.sheetRows(T).find(r => r.cells[1] === 'TBA222222222222') || { cells: [] }).cells[6]));
    else if (b.view !== 'check') fail('the box does not need checking (it shows ' + b.view + ')');
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
