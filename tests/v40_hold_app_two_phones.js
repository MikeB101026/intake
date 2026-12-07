// SPEC-HOLD 7.3 A5 (3.4, 3.6): this phone and "phone 2" on one log. Phone 2's hold shows here within one sheet check (red,
// its name and reason, Release); this phone can release it. This phone holding a box phone 2 already held adds its reason
// (one HELD block, one ALSO line). A release made offline that reaches the sheet after phone 2 held the box again is
// refused, and the card shows phone 2's new hold. An answer is applied only to the tap it belongs to: Hold tapped while a
// release is on its way, or Release tapped while a hold is, ends as the newest tap says. A backend rolled back (no holds)
// never makes a held card plain or lets its photos be deleted. A sheet check asked before a hold's answer never undoes it.
// Another phone's card held here holds that phone's row; "Not this box" on it writes nothing and leaves that row held.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G, G6, L } = I;
const NAME = 'v40_hold_app_two_phones';
const row = n => ({ customer: 'PHONE ' + n, tracking: '1Z00000000000050' + String(n).padStart(2, '0'), weight: '4', contents: 'THING (1 TOTAL)' });
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    await T.t.ev("typeof HOLD_TRIES !== 'undefined' && (HOLD_TRIES = [0, 100, 100, 100]), 1");
    const r = await I.sendBoxes(T, [1, 2, 3, 4, 5, 6].map(n => ({ id: 'twobox0' + n, seq: n, row: row(n) })));
    const P2 = G6.device(T.be, '', 'Phone 2'), st = {};
    for (const n of [1, 2, 3, 4, 5, 6]) st[n] = await I.st(T.t, 'twobox0' + n);
    const p2hold = (n, o = {}) => T.be.call(H.holdBody(st[n].rid, Object.assign({ token: P2.token, expect: T.sh.row(r['twobox0' + n]).slice(0, 7) }, o)));
    const p2rel = (n, k) => T.be.call(H.relBody(st[n].rid, { token: P2.token, key: k, expect: T.sh.row(r['twobox0' + n]).slice(0, 7) }));
    // 1. phone 2 holds this phone's box
    const k1 = H.key();
    if (!p2hold(1, { key: k1, why: ['Missing items'], text: 'two short' }).ok) throw new Error('setup: phone 2 hold');
    await I.sync(T); await H.idle(T);
    await H.openCard(T, 'twobox01');
    const a = await H.app(T.t, 'twobox01');
    if (!a.held || !/· Phone 2$/.test(a.card.strip.trim()) || !a.card.panel.includes('Missing items: two short') || a.card.release !== 'Release hold') fail('1. after one sync: ' + JSON.stringify({ held: a.held, strip: a.card.strip, panel: a.card.panel.slice(0, 120) }));
    // 2. this phone releases it
    await H.releaseTap(T, 'twobox01');
    if (H.anyRed(T.sh, r.twobox01) || (await H.app(T.t, 'twobox01')).onHold) fail('2. release from here');
    if (!p2hold(1, { key: k1 }).released) fail('2. phone 2\'s key is not answered released');
    // 3. phone 2 holds again; this phone holds the same box before its next sheet check
    const k2 = H.key();
    if (!p2hold(2, { key: k2, why: ['Damaged'] }).ok) throw new Error('setup: phone 2 hold 2');
    await H.holdTap(T, 'twobox02', { why: ['Wrong count'] });
    const n3 = await H.notice(T.t), note3 = H.noteAt(T.sh, r.twobox02);
    if (!n3.startsWith('Box #2 was already on hold (Phone 2). Your reason was added to its note.')) fail('3. notice: ' + n3);
    if ((note3.match(/(^|\n)HELD /g) || []).length !== 1 || (note3.match(/\nALSO [^\n]+ · main code: Wrong count/g) || []).length !== 1) fail('3. note: ' + JSON.stringify(note3));
    const c3 = await H.app(T.t, 'twobox02');
    if (!c3.card.panel.includes('Damaged') || !/Also \d{1,2}:\d{2} · main code: Wrong count/.test(c3.card.panel)) fail('3. card: ' + c3.card.panel);
    // 4. a release made offline reaches the sheet after phone 2 released and held again
    T.ctl.hook = async op => (op === 'hold' ? 'ABORT' : undefined);
    await H.releaseTap(T, 'twobox02');
    const k3 = H.key();
    if (!p2rel(2, k2).ok || !p2hold(2, { key: k3, why: ['Wrong label'] }).ok) throw new Error('setup: phone 2 release and hold again');
    T.ctl.hook = null;
    await I.sync(T); await H.idle(T);
    const c4 = await H.app(T.t, 'twobox02'), n4 = await H.notice(T.t);
    if (!c4.held || !c4.onHold || c4.onHold.k !== k3 || !c4.card.panel.includes('Wrong label')) fail('4. card: ' + JSON.stringify(c4.onHold).slice(0, 200));
    if (!/^Box #2 was held again on another phone \(Phone 2, .+?: Wrong label\)\. Your release was not done\./.test(n4)) fail('4. notice: ' + n4);
    if (!H.allRed(T.sh, r.twobox02)) fail('4. row 2 is not red');
    // 5. a new tap while the request before it is on its way
    await H.holdTap(T, 'twobox03', { why: ['Damaged'] });
    let openR; const gR = new Promise(x => { openR = x; });
    T.ctl.hook = async (op, body) => { if (op === 'hold' && body.mode === 'release') await gR; };
    await H.releaseTap(T, 'twobox03', { wait: false });
    await L.waitFor(T.t, "!isOnHold(S.boxes.get('twobox03'))", 5000);
    await H.holdTap(T, 'twobox03', { why: ['Opened/customs'], wait: false });
    openR(); await H.idle(T); T.ctl.hook = null;
    const note5 = H.noteAt(T.sh, r.twobox03);
    if (!H.allRed(T.sh, r.twobox03) || (note5.match(/(^|\n)HELD /g) || []).length !== 2 || !/\nOpened\/customs$/.test(note5)) fail('5. Hold during a release: ' + JSON.stringify(note5));
    if (!(await H.app(T.t, 'twobox03')).held) fail('5. card not held');
    let openH; const gH = new Promise(x => { openH = x; });
    T.ctl.hook = async (op, body) => { if (op === 'hold' && body.mode === 'hold') await gH; };
    await H.holdTap(T, 'twobox04', { why: ['Damaged'], wait: false });
    await L.waitFor(T.t, "HOLDQ.cur === 'twobox04'", 5000);
    await H.releaseTap(T, 'twobox04', { wait: false });
    openH(); await H.idle(T); T.ctl.hook = null;
    if (H.anyRed(T.sh, r.twobox04) || (await H.app(T.t, 'twobox04')).onHold) fail('5. Release during a hold: red ' + H.anyRed(T.sh, r.twobox04));
    // 6. a rollback: the backend answers as before holds
    await H.holdTap(T, 'twobox05', { why: ['Damaged'] });
    await I.save(T);
    await T.t.ev("patchBox('twobox05', x => { x.createdAt = Date.now() - 8 * 86400000; }).then(() => 1)");
    const strip = o => { if (!o || typeof o !== 'object') return o; delete o.hold; (o.rows || []).forEach(q => delete q.hold); Object.values(o.at || {}).forEach(a2 => a2.forEach(q => delete q.hold)); return o; };
    T.ctl.hook = async (op, body) => op === 'hold' ? { error: 'Unknown request.' } : op === 'claude' || op === 'warm' ? undefined : strip(T.be.call(body));
    await I.sync(T); await I.sync(T); await H.idle(T);
    if (!(await H.app(T.t, 'twobox05')).held) fail('6. a rolled-back backend made the card plain');
    const photos0 = (await I.st(T.t, 'twobox05')).photos;
    await T.t.page.click('#gearBtn'); await T.t.page.click('#purgeBtn'); await T.t.page.click('#purgeBtn');
    await T.t.page.waitForFunction(() => /^Deleted /.test(document.querySelector('#storeInfo').textContent), null, { timeout: 8000 });
    const msg = await T.t.page.textContent('#storeInfo');
    if ((await I.st(T.t, 'twobox05')).photos !== photos0 || !photos0) fail('6. photos of the held box went: ' + msg);
    if (!/Kept \d+ photos? of boxes on hold\./.test(msg)) fail('6. purge message: ' + msg);
    await T.t.page.click('#setBack');
    T.ctl.hook = null; await I.sync(T);
    // 7. a sheet check asked before a hold's answer
    let oH, oD; const g1 = new Promise(x => { oH = x; }), g2 = new Promise(x => { oD = x; });
    T.ctl.hook = async (op, body) => { if (op === 'hold') await g1; if (op === 'dayRows') { const out = T.be.call(body); await g2; return out; } };
    await H.holdTap(T, 'twobox06', { why: ['Damaged'], wait: false });
    await L.waitFor(T.t, "HOLDQ.cur === 'twobox06'", 5000);
    await T.t.ev('syncDay(), 1'); await T.t.page.waitForTimeout(300);
    oH(); await L.waitFor(T.t, "!(S.boxes.get('twobox06').onHold || {}).due", 10000);
    oD(); await T.t.page.waitForTimeout(400); await H.idle(T); T.ctl.hook = null;
    if (!(await H.app(T.t, 'twobox06')).held || !H.allRed(T.sh, r.twobox06)) fail('7. a stale sheet check undid the hold');
    // 8. another phone's card held from here, then "Not this box" on it
    const cells = ['PHONE TWO OWN', '1Z0000000000005099', '1', '3', 'UPS', 'NO INVOICE', 'VASE (1 TOTAL)'];
    const p = T.be.call({ op: 'append', token: P2.token, checkDupes: true, cv: 39, rows: [{ id: 'p2box001', day: T.day, cells }] }).placed[0];
    await I.sync(T); await H.idle(T);
    const imp = (await I.cards(T.t, T.day)).find(c => c.rid === p.stamp);
    if (!imp || !imp.imported) throw new Error('setup: imported card ' + JSON.stringify(imp));
    await H.holdTap(T, imp.id, { why: ['Damaged'] });
    if (!H.allRed(T.sh, p.row) || T.sh.id(p.row) !== p.stamp) fail('8. held from here: red ' + H.allRed(T.sh, p.row));
    const ph = T.be.call(H.holdBody(p.stamp, { token: P2.token, expect: T.sh.row(p.row).slice(0, 7), why: ['Wrong count'] }));
    if (!ph.added) fail('8. phone 2 holding its own box: ' + JSON.stringify(ph).slice(0, 120));
    await H.openCard(T, imp.id);
    await T.t.page.fill(`[data-id="${imp.id}"] [data-field="weight"]`, '9'); await T.t.page.press(`[data-id="${imp.id}"] [data-field="weight"]`, 'Tab');
    T.sh.set(p.row, 2, '1Z0000000000005098');            // the office edits the row's tracking
    await I.sync(T); await H.idle(T);
    if ((await I.st(T.t, imp.id)).state !== 'check') fail('8. not CHECK: ' + (await I.st(T.t, imp.id)).state);
    const from = I.mark(T);
    await I.tap(T, imp.id, 'notthis');
    const after = T.ctl.bodies.slice(from).filter(q => q.op === 'hold' || q.op === 'claim');
    if (after.length || !H.allRed(T.sh, p.row) || !H.holdRec(T.be, p.stamp)) fail('8. Not this box: ' + JSON.stringify(after.map(q => q.op)) + ' red ' + H.allRed(T.sh, p.row));
    // 9. this phone's box marked as phone 2's held row (bindForeign, as "Mark as sent" does): one card for that row — this
    // box, held from the sheet; the other phone's card goes
    const c9 = ['PHONE TWO HELD', '1Z0000000000005097', '1', '3', 'UPS', 'NO INVOICE', 'BOWL (1 TOTAL)'];
    const p9 = T.be.call({ op: 'append', token: P2.token, checkDupes: true, cv: 39, rows: [{ id: 'p2box009', day: T.day, cells: c9 }] }).placed[0];
    if (!T.be.call(H.holdBody(p9.stamp, { token: P2.token, expect: T.sh.row(p9.row).slice(0, 7), why: ['Damaged'] })).ok) throw new Error('setup: phone 2 hold 9');
    await I.sync(T); await H.idle(T);
    const imp9 = (await I.cards(T.t, T.day)).find(c => c.rid === p9.stamp);
    if (!imp9 || !imp9.imported || !(await H.app(T.t, imp9.id)).held) throw new Error('setup: imported held card 9 ' + JSON.stringify(imp9));
    await G.seed(T.t, [G.readyBox({ id: 'mine0009', seq: 9, row: { customer: 'PHONE TWO HELD', tracking: '1Z0000000000005097', weight: '3', shipper: 'UPS', contents: 'BOWL (1 TOTAL)' } })]);
    await H.idle(T);
    await T.t.ev(`bindForeign(S.boxes.get('mine0009'), { rid: ${JSON.stringify(p9.stamp)}, row: ${p9.row}, cells: ${JSON.stringify(c9)}, tab: ${JSON.stringify(H.MAIN)}, day: ${JSON.stringify(T.day)} }, true).then(() => 1)`);
    await I.sync(T); await H.idle(T);
    const on9 = (await I.cards(T.t, T.day)).filter(c => c.rid === p9.stamp).map(c => c.id);
    if (JSON.stringify(on9) !== '["mine0009"]' || !(await H.app(T.t, 'mine0009')).held) fail('9. cards on phone 2\'s held row: ' + JSON.stringify(on9) + ' held ' + (await H.app(T.t, 'mine0009')).held);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
