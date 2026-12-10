// Read while shooting (owner, 9 DEC 2026; tools/make_v39_main.py READ): app v39 already sorts each photo the moment it is
// saved and reads the label and each contents photo ahead. Added (v40's R1): a label whose medium read comes back unsure
// is read again at high effort AT ONCE, while the box is still shot. Backend: backend-v39/Code.gs (the world's live v10).
//  1) The first photo (a label) is sorted and read the moment it is taken (before Finish); its unsure medium read starts
//     the high re-read before Finish, once; Finish takes it (never asked twice, no full read). The box comes out exactly
//     as app v39 itself (git 258f790's page, the same fake Claude) reads it: customer, tracking, weight, shipper, contents,
//     flags, effort, escalated.
//  2) A discarded early read never reaches the card: the early high re-read of label photo L2 alone (slow, and answering
//     another name) is under way when a second label photo L3 arrives; Finish reads L2+L3 again at high and the card shows
//     that read, never the discarded one, at any moment.
//  3) The same when the note changes after the early re-read started (the note is part of the read): the card shows the
//     read made with the note.
//  4) "Always read at high": no early re-read. 5) A clear label: no high re-read at all. No page errors.
'use strict';
const R = require('./lib_loop_oldphones.js');
const NAME = 'v39_main_read_ahead';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LABEL = (customer, trk) => ({ text: JSON.stringify({ customer, tracking: trk, weight_printed: '4', weight_unit: 'lb', shipper: 'AMAZON', invoice: false, label_photo: 1, label_box: null, paperwork_items: [], carton_items: [], note_items: [], flags: [], badges: [] }) });
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    W = R.world({ v: 10, v10file: 'backend-v39/Code.gs' });
    const unsure = new Set(['L1']), slowHigh = {}, wrongHigh = {};
    const mkHook = log => async (kind, ids, body) => {
      log.push({ kind, ids: ids.join('+'), effort: body.effort, note: /ZEBRA42/.test(body.prompt || ''), at: Date.now() });
      if (kind === 'label' && body.effort === 'medium' && ids.some(i => unsure.has(i))) { await sleep(150); return LABEL('JOHN SMITH', 'TBA1111111?1111'); }
      if (kind === 'label' && body.effort === 'high') {
        const k = ids.join('+') + (/ZEBRA42/.test(body.prompt || '') ? '#note' : '');
        if (slowHigh[k]) await sleep(slowHigh[k]);
        if (wrongHigh[k]) return LABEL(wrongHigh[k], 'TBA999999999999');
      }
      return undefined;
    };
    const P = await R.phone(W, { app: 'v39main' }), t = P.t, log = [];
    P.ai.hook = mkHook(log);
    const Q = await R.phone(W, { app: 'v39' }), log2 = [];         // app v39 itself, for the same box
    Q.ai.hook = mkHook(log2);
    for (const X of [P, Q]) await X.t.page.route('https://script.google.com/**', r => r.abort());
    if (!await t.ev("typeof byNoteOf === 'function' && typeof keepWarm === 'function'")) throw new Error('setup: not the read-ahead build');
    const highs = (lg, from = 0) => lg.slice(from).filter(c => c.kind === 'label' && c.effort === 'high');
    const card = (X, id) => X.t.ev(`JSON.stringify((b => b && { c: b.row.customer, trk: b.row.tracking, w: b.row.weight, sh: b.row.shipper, contents: b.row.contents, flags: b.flags, effort: b.read && b.read.effort, esc: b.read && b.read.escalated, status: b.status })(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
    const shoot = async (X, shapes) => { for (const s of shapes) { await R.L.phonePhoto(X.t, s); await sleep(250); } };
    const finish = async X => { const id = await X.t.ev('S.current'); await X.t.page.click('#curFinish'); await sleep(300); await R.idle(X, 60000); return id; };

    // 1) early start, once, and the same box as app v39 reads it
    const t0 = Date.now();
    await shoot(P, ['L1']);
    for (let i = 0; i < 60 && !log.some(c => c.kind === 'label'); i++) await sleep(100);
    const firstRead = log.find(c => c.kind === 'label');
    if (!firstRead || firstRead.at - t0 > 5000) fail('1) the first photo was not read as soon as it was taken');
    await shoot(P, ['A', 'B']);
    for (let i = 0; i < 80 && !highs(log).length; i++) await sleep(100);
    const tFinish = Date.now(), id1 = await finish(P);
    const h1 = highs(log);
    if (h1.length !== 1) fail('1) high re-reads of L1: ' + h1.length + ' (want exactly one)');
    else if (h1[0].at > tFinish) fail('1) the high re-read started only after Finish');
    if (log.some(c => c.kind === 'main')) fail('1) a full read was paid for as well');
    await shoot(Q, ['L1', 'A', 'B']);
    const idQ = await finish(Q);
    const a = await card(P, id1), b = await card(Q, idQ);
    if (JSON.stringify(a) !== JSON.stringify(b)) fail('1) the box differs from app v39\'s read: ' + JSON.stringify(a) + ' vs ' + JSON.stringify(b));
    if (!a || a.trk !== 'TBA111111111111' || !a.esc) fail('1) the high re-read was not used: ' + JSON.stringify(a));
    if (!highs(log2).length || highs(log2)[0].at < tFinish) fail('1) (control) app v39 did not read at high after Finish');

    // 2) a discarded early read (L2 alone) never reaches the card
    unsure.clear(); unsure.add('L2'); slowHigh.L2 = 2500; wrongHigh.L2 = 'DISCARDED NAME';
    const n2 = log.length;
    await shoot(P, ['L2']);
    for (let i = 0; i < 80 && !highs(log, n2).some(c => c.ids === 'L2'); i++) await sleep(100);
    if (!highs(log, n2).some(c => c.ids === 'L2')) fail('2) (setup) no early high re-read of L2');
    await shoot(P, ['L3', 'C']);
    const id2 = await t.ev('S.current');
    await P.t.page.click('#curFinish');
    let leaked = false;
    for (let i = 0; i < 100; i++) { const c = await card(P, id2); if (c && /DISCARDED/.test(c.c)) leaked = true; if (c && c.status === 'read' || c && c.status === 'error') break; await sleep(100); }
    await R.idle(P, 60000);
    const c2 = await card(P, id2);
    if (leaked || /DISCARDED/.test(c2.c)) fail('2) the discarded early read reached the card: ' + JSON.stringify(c2));
    if (c2.c !== 'MARY JONES' || c2.trk !== 'TBA222222222222' || !c2.esc) fail('2) the card does not show the high read of L2+L3: ' + JSON.stringify(c2));
    const sets = {}; highs(log, n2).forEach(c => { sets[c.ids] = (sets[c.ids] || 0) + 1; });
    if (sets['L2+L3'] !== 1) fail('2) L2+L3 read at high ' + (sets['L2+L3'] || 0) + ' times');

    // 3) the note changes after the early re-read started: the card shows the read made with the note
    unsure.clear(); unsure.add('L4'); slowHigh.L4 = 2500; wrongHigh.L4 = 'DISCARDED NOTE';
    const n3 = log.length;
    await shoot(P, ['L4']);
    for (let i = 0; i < 80 && !highs(log, n3).length; i++) await sleep(100);
    if (!highs(log, n3).length) fail('3) (setup) no early high re-read of L4');
    await t.page.fill('#curNote', 'ZEBRA42 two boxes taped');
    await t.page.dispatchEvent('#curNote', 'change');
    await sleep(400);
    const id3 = await finish(P);
    const c3 = await card(P, id3);
    if (/DISCARDED/.test(c3.c) || c3.c !== 'ANNA LEE' || !c3.esc) fail('3) after a note change: ' + JSON.stringify(c3));
    if (!highs(log, n3).some(c => c.ids === 'L4' && c.note)) fail('3) no high re-read with the note');

    // 4) "Always read at high": no early re-read while shooting
    unsure.clear(); unsure.add('L1');
    await t.ev('(S.alwaysHigh = true, 1)');
    const n4 = log.length;
    await shoot(P, ['L1', 'D']);
    await sleep(1500);
    if (highs(log, n4).length) fail('4) an early high re-read with "Always read at high" on');
    await finish(P);
    await t.ev('(S.alwaysHigh = false, 1)');
    // 5) a clear label: no high re-read
    unsure.clear();
    const n5 = log.length;
    await shoot(P, ['L3', 'E']);
    await finish(P);
    if (highs(log, n5).length) fail('5) a clear label was read again at high');
    const errs = R.pageErrors(P).concat(R.pageErrors(Q));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
  finally { if (W) await W.close(); }
  R.report(NAME, ok, why);
})();
