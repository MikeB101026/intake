// RED (ui lens, round 8): the 30-second sheet check on a day with many cards. Nothing changed in the sheet since the last
// check, so the check must change nothing on the phone: no box is saved again and the list is not drawn again for every
// card (SPEC-8 P4: "the 30-s sheet check only updates what the screen shows"; DECISIONS: slow-downs are the floor's main
// complaint; the brief: the app with 300 cards must stay responsive).
//   Another phone's boxes fill today's block (200 rows, appended through the real Code.gs with their box codes). This
//   phone shows them as cards. After two sheet checks everything is bound and settled. A third check — the sheet
//   untouched — is watched: how many box records are written to the phone's storage, how often the whole list is drawn.
// Today (round 8): bindRow() runs patchBox → saveBox → putBox + render() for EVERY bound card at EVERY check: 200 saves
// and 200 full redraws (200 × 200 card builds) per check, every 30 s (300 cards: 7.5 s of a PC's time per check,
// more than the 30 s between two checks on a phone-speed CPU).
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_loop_sync_resaves_all';
const N = 200;
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const dev = I.G6.device(T.be), t = T.t;
    const rows = [];
    for (let i = 0; i < N; i++) rows.push({ id: 'oth' + String(i).padStart(5, '0') + 'abcd', day: T.day, cells: I.C('CUSTOMER ' + i, '1Z' + String(1000000000000000 + i), 3 + (i % 9), 'THING ' + i) });
    for (let i = 0; i < N; i += 50) { const r = T.be.call({ op: 'append', token: dev.token, checkDupes: true, cv: 39, rows: rows.slice(i, i + 50) }); if ((r.placed || []).length !== 50) throw new Error('setup: the other phone’s append: ' + JSON.stringify(r).slice(0, 200)); }
    await I.sync(T);                                   // the cards come in
    if (await t.ev('allBoxes().length') !== N) throw new Error('setup: cards ' + await t.ev('allBoxes().length'));
    await I.sync(T);                                   // each is bound to its row by its code: settled
    const states = JSON.parse(await t.ev(`JSON.stringify([...new Set(allBoxes().map(b => (b.rowState || '') + '/' + (b.rid ? 'coded' : 'no code') + '/' + (b.photosLinked ? 'linked' : 'waiting')))])`));
    if (states.join() !== 'ok/coded/linked') throw new Error('setup: the cards are ' + states.join());
    // watch the next check (observation only: the storage's put and the list's draw are counted, not changed)
    await t.ev(`(() => { window.__n = { put: 0, list: 0, ms: 0 };
      const p = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { if (this.name === 'boxes') window.__n.put++; return p.apply(this, arguments); };
      const rl = renderList; renderList = function () { window.__n.list++; const a = performance.now(); try { return rl(); } finally { window.__n.ms += performance.now() - a; } }; return 1; })()`);
    const asked = T.ctl.ops.filter(o => o === 'dayRows').length, sheet = JSON.stringify(T.sh.findRows(() => true).map(r => I.snap(T.sh, r))), t0 = Date.now();
    await t.ev('syncDay().then(() => 1)'); await G.idle(t, 60000);
    const took = Date.now() - t0, n = JSON.parse(await t.ev('JSON.stringify(window.__n)'));
    if (T.ctl.ops.filter(o => o === 'dayRows').length !== asked + 1) throw new Error('setup: the watched sheet check did not read the day once');
    if (JSON.stringify(T.sh.findRows(() => true).map(r => I.snap(T.sh, r))) !== sheet) throw new Error('setup: the sheet changed during the watched check');
    if (n.put > 3 || n.list > 3) fail(`a sheet check that found nothing changed saved ${n.put} of ${N} boxes again and drew the whole list ${n.list} times (${Math.round(n.ms)} ms drawing, ${took} ms in all) — expected none`);
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
