// recheck 4 item 2 (box codes, v40 fix 8): a vendor-name box whose customer AND tracking are typed over in its row (its
// code still on it). The row is still the box's (by its code) — never a second card — but its writes wait (CHECK: the
// card says what changed). [Still this box]: its photos save there. Another box, same edit: [Not this box] gives the
// row's code back (release: only while the row holds what the card showed), the card shows what it was accepted with,
// the box is gone (nothing written for it), and the row comes in as a typed card.
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_ids_check_release';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const r = await I.sendBoxes(T, [{ id: 'stillbox', row: { customer: 'ACME', tracking: 'DELIVERED BY ACME', weight: '30', contents: 'DESK (1 TOTAL)' } },
      { id: 'notbox01', row: { customer: 'BETA', tracking: 'DELIVERED BY BETA', weight: '20', contents: 'SOFA (1 TOTAL)' } }], { holdPhotos: true });
    T.sh.set(r.stillbox, 1, 'ACME CORP'); T.sh.set(r.stillbox, 2, 'DELIVERED BY ACME CORP');
    T.sh.set(r.notbox01, 1, 'GAMMA'); T.sh.set(r.notbox01, 2, 'DELIVERED BY GAMMA');
    await I.settle(T);
    for (const id of ['stillbox', 'notbox01']) {
      const b = await I.st(T.t, id);
      if (b.state !== 'check' || b.linked || I.linksAt(T.sh, r[id]).length) fail(`${id} before: ${JSON.stringify({ state: b.state, linked: b.linked })}`);
    }
    if ((await I.cards(T.t, T.day)).length !== 2) fail('a second card: ' + JSON.stringify(await I.cards(T.t, T.day)));
    const text = await I.cardText(T.t, 'stillbox');
    if (!/Row \d+ was changed in the sheet: customer ACME → ACME CORP; tracking DELIVERED BY ACME → DELIVERED BY ACME CORP\. Its photos and changes wait until you check it\./.test(text)) fail('CHECK text: ' + text.slice(0, 300));
    await I.tap(T, 'stillbox', 'still'); await I.save(T);
    const s = await I.st(T.t, 'stillbox');
    if (!s.linked || I.linksAt(T.sh, r.stillbox).length !== 2 || s.state !== 'ok') fail('after Still: ' + JSON.stringify({ linked: s.linked, state: s.state }));
    const before = I.snap(T.sh, r.notbox01);
    await I.tap(T, 'notbox01', 'notthis');
    await I.settle(T);
    const n = await I.st(T.t, 'notbox01'), cs = (await I.cards(T.t, T.day)).filter(x => x.row === r.notbox01 && x.id !== 'notbox01');
    if (n.state !== 'gone' || n.why !== 'released' || n.c !== 'BETA' || n.linked) fail('after Not this box: ' + JSON.stringify({ state: n.state, why: n.why, c: n.c, linked: n.linked }));
    if (T.sh.id(r.notbox01) || JSON.parse(I.snap(T.sh, r.notbox01)).slice(0, 23).join() !== JSON.parse(before).slice(0, 23).join()) fail('the row after release: code ' + T.sh.id(r.notbox01));
    if (cs.length !== 1 || cs[0].state !== 'typed' || cs[0].c !== 'GAMMA') fail('the released row\'s card: ' + JSON.stringify(cs));
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
