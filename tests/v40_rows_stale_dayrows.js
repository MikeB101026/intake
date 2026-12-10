// ROWS (recheck 5 item 1; box codes, v40 fix 8): the sheet check asks for the day's rows; while that answer is on its
// way a box is sent (Send does not wait for the check) and its send finishes. The answer was read before the box's row
// went in, so it lacks that row: it is thrown away (a row was written meanwhile) — the box is never marked gone, never
// bound to another phone's similar row, and its own row never comes back as a second card. Then a fresh check shows it
// on its row, and its photos are saved there. Variants: another phone's similar row in the sheet; an unrelated one.
// (v40 round 5: the just-sent vendor-name box was moved onto the other phone's similar row and took its cells.)
const I = require('./lib_ids.js'), { G } = I;
const NAME = 'v40_rows_stale_dayrows';
(async () => {
  let ok = true, why = '';
  for (const kind of ['similar', 'unrelated']) {
    const fail = m => { ok = false; why += `${kind}: ${m}; `; };
    let T;
    try {
      T = await I.open();
      const o = I.other(T, { id: 'phone2box1', cells: kind === 'similar' ? ['ACME', 'DELIVERED BY XPO', '1', '280', 'UPS', 'NO INVOICE', 'CHAIRS (1 TOTAL)'] : ['BOB', 'TBA555555555555', '1', '1', 'AMAZON', 'NO INVOICE', 'X (1 TOTAL)'] });
      await I.sync(T);
      await G.seed(T.t, [G.readyBox({ id: 'boxa', row: { customer: 'ACME', tracking: 'DELIVERED BY XPO', weight: '300', shipper: 'UPS', contents: 'DESKS (1 TOTAL)' } })]);
      // a sheet check whose answer is read now and arrives after the send
      let open; const gate = new Promise(r => { open = r; });
      T.ctl.hook = async (op, body) => { if (op === 'dayRows' && gate) { const out = T.be.call(body); T.ctl.hook = null; await gate; return out; } };
      const sync = T.t.ev('syncDay().then(() => 1)');
      await T.t.page.waitForTimeout(300);
      await T.t.ev('(queueLinks = (q => id => { if (id === "boxa" && !window.__go) return; q(id); })(queueLinks), 1)');   // (its photos wait until the check is back)
      await T.t.ev('planSend([S.boxes.get("boxa")]).then(() => 1)');
      open(); await sync; await G.idle(T.t, 60000);
      let a = await I.st(T.t, 'boxa');
      if (!a.row || a.state !== 'ok' || a.w !== '300') fail('after the stale answer: ' + JSON.stringify({ row: a.row, state: a.state, w: a.w }));
      if (I.linksAt(T.sh, o.row).length !== 1) fail('the other phone\'s row changed');
      await T.t.ev('(window.__go = true, 1)');
      await I.settle(T);
      a = await I.st(T.t, 'boxa');
      const cs = (await I.cards(T.t, T.day)).filter(x => x.row === a.row);
      if (!a.linked || I.linksAt(T.sh, a.row).length !== 2 || cs.length !== 1) fail('after a fresh check: ' + JSON.stringify({ linked: a.linked, cards: cs }));
      if (I.linksAt(T.sh, o.row).length !== 1 || (await I.st(T.t, 'boxa')).c !== 'ACME') fail('the other phone\'s row got a\'s photos');
      if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
    finally { if (T) await T.t.close(); }
  }
  I.report(NAME, ok, why);
})();
