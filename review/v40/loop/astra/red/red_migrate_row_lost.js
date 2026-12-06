// Upgrade of the owner's test phone (the app before box codes, c75b5d6, on the live-shaped backend v10) that holds a box
// whose row the office deleted (found by running that app, then this one on its storage, against Code.gs itself).
// Two vendor deliveries are sent (ANNA row 100, BOB row 101). The office deletes ANNA's row, so BOB's row is row 100
// now. The operator adds a photo to ANNA's card with "+ Camera"; the old app does not save it there and says so on the
// card ("row 100 holds another box now"). Then the app update arrives, and backend v11 with box codes is deployed.
// Expected (plain data safety; SPEC-8 3.9/3.10 give a box whose row is no longer in the sheet [Send as a new row]
// [Attach to a row…] [Delete card]; the task's rule "every legacy box has a way to get its waiting photos saved"):
// ANNA's waiting photo has a way into a row that holds ANNA's box, and nothing of ANNA's is written into BOB's row.
// Today: the old app's mark is dropped on load; ANNA's card says "Sent before the sheet kept box codes (it was row 100)"
// and its only button, "This is its row…", lists one row — row 100, BOB's. There is no other way: the photo can never
// be saved (or it goes into BOB's row if the operator believes "it was row 100").
const M = require('./redlib_migrate.js'), { G2 } = M;
const NAME = 'red_migrate_row_lost';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await M.open({ app: 'r7', v: 10 });
    const { W } = T;
    const a = await M.shoot(T, ['L1', 'A'], { customer: 'ANNA ONE', tracking: '1Z0000000000000A01' });
    await M.edit(T, a, 'tr', 'DELIVERED BY ACME');                 // vendor deliveries: no carrier number
    const b = await M.shoot(T, ['L2', 'B'], { customer: 'BOB TWO', tracking: '1Z0000000000000B02' });
    await M.edit(T, b, 'tr', 'DELIVERED BY ACME');
    if (!await M.send(T)) throw new Error('setup: the bar offers no Send');
    if (M.rowsOf(W.sh, 'ANNA ONE').join() !== '100' || M.rowsOf(W.sh, 'BOB TWO').join() !== '101') throw new Error('setup: rows ' + JSON.stringify([M.rowsOf(W.sh, 'ANNA ONE'), M.rowsOf(W.sh, 'BOB TWO')]));
    W.sh.deleteRows(100, 1);                                        // the office deletes ANNA's row: BOB's is row 100 now
    await M.ev(T, 'syncDay(), 1'); await T.t.page.waitForTimeout(800); await M.idle(T);
    await G2.camOnCard(T.t, a, 1);                                  // "+ Camera" on ANNA's card: one more photo
    await T.t.page.click('#camDone').catch(() => {}); await T.t.page.waitForTimeout(800); await M.idle(T);
    const a0 = await M.box(T, a);
    if (!a0.rowLost || a0.photosLinked || a0.photos.length !== 3) throw new Error('setup: the old app: ' + JSON.stringify({ rowLost: a0.rowLost, linked: a0.photosLinked, n: a0.photos.length }));
    const newShot = a0.photos[2];
    const bobRow = JSON.stringify(W.sh.row(100).slice(0, 7)), bobLinks = M.linksAt(W.sh, 100).join();
    await M.load(T, 'v40');                                         // the app update (backend still v10)
    W.deploy(11);                                                   // backend v11, setup(): box codes on
    await M.load(T, 'v40');                                         // the phone opens the app again
    await M.ev(T, 'syncDay().then(() => 1)'); await M.idle(T);
    const card = await M.cardText(T, a);
    const resend = await T.t.page.$(`[data-id="${a}"] [data-act="resend"]`);
    const asked = [];
    if (resend) {                                                   // "Send as a new row" (the operator looked: ANNA's row is gone)
      T.t.page.on('dialog', d => { asked.push(d.message().slice(0, 80)); d.accept().catch(() => {}); });
      await resend.click(); await T.t.page.waitForTimeout(500); await M.idle(T, 60000);
      await M.ev(T, 'retryLinks(true), 1'); await M.idle(T, 60000);
    }
    const annaRows = M.rowsOf(W.sh, 'ANNA ONE'), shotId = await M.ev(T, `(S.photos.get(${JSON.stringify(newShot)}) || {}).driveId || ''`);
    const saved = annaRows.length === 1 && !!shotId && M.linksAt(W.sh, annaRows[0]).includes(shotId);
    if (!saved) {
      const offered = (await M.ev(T, `JSON.stringify([...document.querySelectorAll('[data-id="${a}"] [data-act]')].map(x => x.textContent.trim()).filter(t => /row|sheet/i.test(t)))`));
      let list = '';
      if (!resend && await T.t.page.$(`[data-id="${a}"] [data-act="attach"]`)) {   // what "This is its row…" lists (the operator only looks)
        await T.t.page.click(`[data-id="${a}"] [data-act="attach"]`); await T.t.page.waitForTimeout(500); await M.idle(T);
        list = ((await M.cardText(T, a)).match(/Rows of [^:]*:.*?Cancel|No row of that day[^.]*\./) || [''])[0];
      }
      fail(`ANNA's box, whose row the office deleted, has no way to get its waiting photo saved: its card says “${(card.match(/Sent before the sheet[^.]*\.|Its row is no longer[^.]*\./) || [card.slice(0, 80)])[0]}” and offers ${offered}${list ? `, which lists “${list}”` : ''}${resend ? ` (after Send as a new row: ANNA rows ${JSON.stringify(annaRows)}, photo ${shotId ? 'in Drive, not linked there' : 'not in Drive'})` : ''}`);
    }
    await M.ev(T, `S.attach = null, render(), 1`);
    if (JSON.stringify(W.sh.row(100).slice(0, 7)) !== bobRow || M.linksAt(W.sh, 100).join() !== bobLinks) fail('BOB’s row 100 was changed: ' + JSON.stringify(W.sh.row(100).slice(0, 7)) + ' links ' + M.linksAt(W.sh, 100).length);
    if (W.be.violations.length) fail('harness invariant: ' + W.be.violations.join(' | '));
    if (M.pageErrors(T).length) fail('page errors ' + JSON.stringify(M.pageErrors(T)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  M.report(NAME, ok, why);
})();
