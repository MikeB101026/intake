// RED (bind): a linked phone is moved to another log and back (Linked devices, from another phone — e.g. moved by
// mistake and put right a minute later). While it was on the other log its boxes rightly say OTHER LOG (nothing is
// written for them from there). Back on its own log they must be ordinary boxes again: bound to their rows by their
// codes, their photos and changes going to their rows. Spec 3.4 step 6 / 3.9 / 3.10: a box is 'otherlog' when its tab is
// NOT the tab this phone logs into ("Its row is in {TAB}; this phone now logs into {TAB2}").
// Today: once a box is 'otherlog' nothing ever takes it out of that state (the sheet check skips it, no button, a
// reload doesn't help): the card says "Its row is in MARC; this phone now logs into MARC. Nothing is written for it from
// here.", a photo shot on it never reaches Drive, and the bar says all is sent.
const I = require('./lib_ids.js'), { G, L, G2 } = I;
const NAME = 'v40_loop_bind_otherlog_back';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open({ device: 'MARC', props: { LOGS: 'MARC', 'NEXT_ROW:MARC': '20' } });
    const marc = T.be.ss.getSheetByName('MARC');
    I.G6.sepRow(marc, 19, T.day);
    const move = tab => T.be.call({ op: 'setTab', id: T.dev.id, tab });
    const r = await I.sendBoxes(T, [{ id: 'marcbox1', row: { customer: 'MIA', tracking: 'DELIVERED BY VENDOR', weight: '2', contents: 'M (1 TOTAL)' } }]);
    await I.settle(T);
    const s0 = await I.st(T.t, 'marcbox1');
    if (s0.state !== 'ok' || !s0.linked || I.linksAt(marc, r.marcbox1).length !== 2) throw new Error('setup: sent and saved on MARC: ' + JSON.stringify({ state: s0.state, linked: s0.linked, links: I.linksAt(marc, r.marcbox1).length }));
    // moved to the main log by mistake: the phone's sheet check sees it
    if (!move('MAIN LOG (MBS)').ok) throw new Error('setup: move to the main log');
    await I.settle(T);
    const s1 = await I.st(T.t, 'marcbox1');
    if (s1.state !== 'otherlog') throw new Error('setup: on the main log the box is ' + s1.state);
    // … and back
    if (!move('MARC').ok) throw new Error('setup: move back');
    await I.settle(T); await I.settle(T);
    if (await T.t.ev('S.tabLive') !== 'MARC') throw new Error('setup: the phone is on ' + await T.t.ev('S.tabLive'));
    const s2 = await I.st(T.t, 'marcbox1'), text = await I.cardText(T.t, 'marcbox1');
    if (s2.state !== 'ok') fail(`back on its own log the box is '${s2.state}', not 'ok'`);
    if (/Nothing is written for it from here/.test(text)) fail('its card: ' + (text.match(/Its row is in[^.]*\.[^.]*\./) || [''])[0]);
    // the operator adds a photo to it (+ Camera on its card, DONE): it must reach its row
    await G2.camOnCard(T.t, 'marcbox1', 1);
    await T.t.page.click('#camDone');
    await L.waitFor(T.t, 'document.querySelector("#cam").hidden', 10000);
    await T.t.page.waitForTimeout(800); await G.idle(T.t, 60000);
    await I.settle(T);
    const s3 = await I.st(T.t, 'marcbox1'), links = I.linksAt(marc, r.marcbox1).length;
    if (links !== 3 || !s3.linked) fail(`a photo added on its card was not saved: ${links} links in its row (3 expected), photosLinked ${s3.linked}`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
