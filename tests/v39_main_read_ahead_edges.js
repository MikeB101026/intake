// Read while shooting, review fixes (9 DEC 2026; tools/make_v39_main.py READ). The early high re-read of an unsure label:
//  a) fails (Claude busy): Finish asks it again, the box reads as with the re-read asked at Finish.
//  b) its tracking check fails (a tracking but no check): it is not used; Finish asks again (label and check).
//  c) the box is deleted while its medium label read is on its way: no high re-read is asked, nothing breaks.
//  d) the note holds the tracking number (byNoteOf: a second reading): no early re-read (and none at Finish); without the
//     note, the same label is re-read early (control).
//  e) the tracking check is kept per effort: after the early high re-read, a note change reads the label again at medium
//     with the medium check it already had (one medium check, one high check for the same photo).
//  f) a second label photo right after the first (within 3 s): no early re-read of the first alone; one of both, before
//     Finish.
//  g) a box read carefully before (Read again): no early re-read.
'use strict';
const R = require('./lib_loop_oldphones.js');
const NAME = 'v39_main_read_ahead_edges';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LABEL = (customer, trk) => ({ text: JSON.stringify({ customer, tracking: trk, weight_printed: '4', weight_unit: 'lb', shipper: 'AMAZON', invoice: false, label_photo: 1, label_box: null, paperwork_items: [], carton_items: [], note_items: [], flags: [], badges: [] }) });
const CHECK = (trk, sure) => ({ text: JSON.stringify({ tracking: trk, weight_printed: '4', weight_unit: 'lb', sure }) });
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    W = R.world({ v: 10, v10file: 'backend-v39/Code.gs' });
    const P = await R.phone(W, { app: 'v39main' }), t = P.t, page = t.page, log = [];
    await page.route('https://script.google.com/**', r => r.abort());
    const st = { unsure: new Set(), failHigh: 0, failHighCheck: 0, slowMedium: 0, checkAs: null };
    P.ai.hook = async (kind, ids, body) => {
      const e = { kind, ids: ids.join('+'), effort: body.effort, note: /ZEBRA|TBA111111111111 PER/.test(body.prompt || ''), at: Date.now() };
      log.push(e);
      if (kind === 'label' && body.effort === 'medium' && ids.some(i => st.unsure.has(i))) { if (st.slowMedium) await sleep(st.slowMedium); await sleep(150); return LABEL('JOHN SMITH', 'TBA1111111?1111'); }
      if (kind === 'label' && body.effort === 'high' && st.failHigh > 0) { st.failHigh--; e.failed = true; await sleep(200); return { error: 'Claude is busy (rate limit). Try again in a minute.' }; }
      if (kind === 'verify' && body.effort === 'high' && st.failHighCheck > 0) { st.failHighCheck--; e.failed = true; await sleep(200); return { error: 'Claude is busy (rate limit). Try again in a minute.' }; }
      if (kind === 'verify' && body.effort === 'medium' && st.checkAs) return CHECK(st.checkAs, false);
      return undefined;
    };
    const highs = (from = 0, kind = 'label') => log.slice(from).filter(c => c.kind === kind && c.effort === 'high');
    const card = id => t.ev(`JSON.stringify((b => b && { c: b.row.customer, trk: b.row.tracking, esc: b.read && b.read.escalated, verify: b.read && b.read.verify, status: b.status })(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
    const shoot = async shapes => { for (const s of shapes) { await R.L.phonePhoto(t, s); await sleep(250); } };
    const finish = async () => { const id = await t.ev('S.current'); await page.click('#curFinish'); await sleep(300); await R.idle(P, 60000); return id; };
    const waitHigh = async (from, ms = 9000) => { for (let i = 0; i < ms / 100 && !highs(from).length; i++) await sleep(100); return highs(from).length; };
    const note = async text => { await page.fill('#curNote', text); await page.dispatchEvent('#curNote', 'change'); await sleep(300); };

    // a) the early re-read fails: asked again at Finish
    st.unsure = new Set(['L1']); st.failHigh = 1;
    let n = log.length;
    await shoot(['L1', 'A']);
    if (!await waitHigh(n)) fail('a) (setup) no early re-read');
    await sleep(800);
    let id = await finish(), c = await card(id);
    if (highs(n).length !== 2 || !highs(n)[0].failed) fail('a) high re-reads: ' + JSON.stringify(highs(n)));
    if (!c.esc || c.trk !== 'TBA111111111111') fail('a) the box after a failed early re-read: ' + JSON.stringify(c));

    // b) the early re-read's tracking check fails: not used; label and check asked again at Finish
    st.failHighCheck = 1;
    n = log.length;
    await shoot(['L1', 'B']);
    if (!await waitHigh(n)) fail('b) (setup) no early re-read');
    await sleep(1200);
    id = await finish(); c = await card(id);
    if (highs(n).length !== 2) fail('b) high label reads ' + highs(n).length + ' (want the early one and one at Finish)');
    if (highs(n, 'verify').length !== 2 || !highs(n, 'verify')[0].failed) fail('b) high checks: ' + JSON.stringify(highs(n, 'verify')));
    if (!c.esc || !c.verify || c.verify.second !== 'TBA111111111111' || c.trk !== 'TBA111111111111') fail('b) the box used a re-read without its check: ' + JSON.stringify(c));

    // c) the box deleted while its medium read is on its way
    st.slowMedium = 1500;
    n = log.length;
    await shoot(['L1']);
    id = await t.ev('S.current');
    await sleep(300);
    await t.ev(`(deleteBox(${JSON.stringify(id)}), 1)`);
    await t.ev("(S.current = null, ls.set('curBox', ''), render(), 1)");
    await sleep(6000);
    if (highs(n).length) fail('c) a high re-read for a deleted box');
    st.slowMedium = 0;

    // d) the note holds the tracking number: no early re-read (control: without it, one)
    st.unsure = new Set(); st.checkAs = 'TBA111111111117';            // the check reads another number (not sure): unsure
    n = log.length;
    await shoot(['C']); await note('TBA111111111111 per label'); await shoot(['L1']);
    await sleep(6000);
    if (highs(n).length) fail('d) an early re-read although the note holds the tracking number');
    id = await finish(); c = await card(id);
    if (highs(n).length) fail('d) a high re-read at Finish although the note holds the tracking number');
    n = log.length;
    await shoot(['D', 'L1']);
    if (!await waitHigh(n)) fail('d) (control) no early re-read without the note');
    await finish();
    st.checkAs = null;

    // e) the tracking check per effort: one medium check and one high check for L1, across a note change
    st.unsure = new Set(['L1']);
    n = log.length;
    await shoot(['L1']);
    if (!await waitHigh(n)) fail('e) (setup) no early re-read');
    await sleep(800);
    await note('ZEBRA two boxes');
    await sleep(5000);
    const vm = log.slice(n).filter(x => x.kind === 'verify' && x.effort === 'medium').length, vh = highs(n, 'verify').length;
    if (vm !== 1 || vh !== 1) fail(`e) tracking checks after a note change: ${vm} medium, ${vh} high (want 1 and 1: one per effort, kept)`);
    if (!log.slice(n).some(x => x.kind === 'label' && x.effort === 'medium' && x.note)) fail('e) (setup) the label was not read again with the note');
    await finish();

    // f) a second label photo within 3 s: no early re-read of the first alone; one of both, before Finish
    st.unsure = new Set(['L2']);
    n = log.length;
    await shoot(['L2']);
    await sleep(700);
    await shoot(['L3']);
    await waitHigh(n);
    const tf = Date.now();
    await sleep(500);
    const fh = highs(n).map(x => x.ids);
    if (fh.includes('L2')) fail('f) an early re-read of the first label photo alone: ' + JSON.stringify(fh));
    if (!fh.includes('L2+L3')) fail('f) no early re-read of both label photos: ' + JSON.stringify(fh));
    id = await finish(); c = await card(id);
    if (highs(n).filter(x => x.ids === 'L2+L3').length !== 1 || highs(n)[0].at > tf) fail('f) high re-reads: ' + JSON.stringify(highs(n)));
    if (!c.esc || c.c !== 'MARY JONES') fail('f) ' + JSON.stringify(c));

    // g) a box read carefully before: no early re-read
    st.unsure = new Set(['L4']);
    await shoot(['E']);
    id = await t.ev('S.current');
    await t.ev(`(patchBox(${JSON.stringify(id)}, b => { b.read = { careful: true, effort: 'high' }; }), 1)`);
    n = log.length;
    await shoot(['L4']);
    await sleep(6000);
    if (highs(n).length) fail('g) an early re-read for a box read carefully before');
    await finish();

    const errs = R.pageErrors(P);
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
  finally { if (W) await W.close(); }
  R.report(NAME, ok, why);
})();
