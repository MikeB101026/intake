// Upgrade of a v39 phone that holds a box v39 knows is NOT in the sheet (found by running v39, then this app on its
// storage). A parcel comes in with a tracking number that was logged on an earlier day. v39's Send says "1 of these is
// already in the sheet" and the operator taps "#2 is row 97 — mark as sent" (the wrong button). v39's next sheet check
// sees that row 97 is an earlier day's box and says so on the card, in red: status "Not in sheet", "Row 97 in the sheet
// is a box from an earlier day, so this box never went into the sheet. [Send as a new row]". Before the operator gets to
// it, the phone takes the update to this app (backend v11 with box codes, deployed first as DEPLOY.md asks).
// Expected (the severity rubric: a box never sent without the operator being told; RULES.md: nothing may lose a box):
// after the update the card still does not show the box as in the sheet, or it still offers "Send as a new row".
// Today: the mark is dropped when the boxes load (migrateBox), the card says "✓ Row 97 … In the sheet at row 97 · photos
// linked", the bar says "✓ All sent", and nothing offers to send it: the box never reaches the sheet.
const M = require('./redlib_migrate.js');
const NAME = 'red_migrate_wrong_row';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await M.open({ app: 'v39', v: 10 });
    const { W } = T, y = M.G6.daysAgo(1);
    // yesterday's block of the log (rows 96–98), above today's separator (row 99): the parcel's tracking is in row 97
    M.G6.sepRow(W.sh, 96, y);
    M.G6.boxRow(W.sh, 97, y, ['OLD OWNER', '1Z0000000000000X09', '1', '3', 'UPS', 'NO INVOICE', 'OLD THING (1 TOTAL)']);
    M.G6.boxRow(W.sh, 98, y, ['OLD TWO', '1Z0000000000000X10', '1', '3', 'UPS', 'NO INVOICE', 'OTHER THING (1 TOTAL)']);
    await M.shoot(T, ['L1', 'A'], { customer: 'ANNA ONE', tracking: '1Z0000000000000A01' });   // today's first box
    await M.send(T);
    const b = await M.shoot(T, ['L2', 'B'], { customer: 'BOB REPEAT', tracking: '1Z0000000000000X09' });
    await T.t.page.click('#sendBtn');
    await T.t.page.waitForSelector('#plan [data-adopt]', { timeout: 15000 });
    await T.t.page.click('#plan [data-adopt]');                     // "#2 is row 97 — mark as sent"
    await T.t.page.waitForTimeout(500); await M.idle(T);
    await M.ev(T, 'syncDay(), 1'); await T.t.page.waitForTimeout(600); await M.idle(T);
    const old = await M.cardText(T, b);
    if (await M.view(T, b) !== 'wrong' || !/never went into the sheet/.test(old) || !/Send as a new row/.test(old)) throw new Error('setup: v39 does not show the box as not in the sheet: ' + old.slice(0, 200));
    if (M.rowsOf(W.sh, 'BOB REPEAT').length) throw new Error('setup: the box is in the sheet');
    W.deploy(11);                                                   // backend v11, setup(): box codes on
    await M.load(T, 'v40');                                         // then the app update arrives
    await M.ev(T, 'syncDay().then(() => 1)'); await M.idle(T);
    const view = await M.view(T, b), card = await M.cardText(T, b), bar = (await T.t.page.textContent('#sendBtn')).trim();
    const offers = await T.t.page.$(`[data-id="${b}"] [data-act="resend"], [data-id="${b}"] [data-act="send"]`);
    if (M.rowsOf(W.sh, 'BOB REPEAT').length) throw new Error('the box was sent by itself');
    if ((view === 'sent' || view === 'dirty') && !offers) fail(`after the update the box that never went into the sheet shows as in the sheet (“${card.slice(0, 40).trim()}”${/In the sheet at row \d+/.test(card) ? ', “' + card.match(/✓ In the sheet at row \d+[^.]*/)[0] + '”' : ''}; bar: “${bar}”) and nothing offers to send it`);
    if (M.pageErrors(T).length) fail('page errors ' + JSON.stringify(M.pageErrors(T)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  M.report(NAME, ok, why);
})();
