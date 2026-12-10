// Contents as bullets (owner, 10 DEC 2026: chose "Bullet per line"; tools/make_v39_main.py BULLETS).
//  1) A box sent: the sheet's Contents cell is one item a line, "• " in front, no " ///".
//  2) The card's Contents box shows the same bullets; an edit typed with bullets, plain lines or " ///" keeps the items.
//  3) A box sent before (its sent cells with " ///"): not Changed. 4) The day's list refresh: a row with " ///" in the
//  sheet is that box unchanged; the office rewriting the cell with bullets and a new item: the box takes the new items.
//  5) Update sheet row: only the cells changed here are written; the bullets go in. 6) Copy rows: one line, • between.
'use strict';
const R = require('./lib_loop_oldphones.js');
const NAME = 'v39_main_bullets';
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  const J = x => JSON.stringify(x);
  try {
    W = R.world({ v: 10, v10file: 'backend-v39/Code.gs' });
    const P = await R.phone(W, { app: 'v39main' }), page = P.t.page;
    await page.route('https://script.google.com/**', r => r.abort());
    const day = W.day;
    W.be.props.set('NEXT_ROW', '101');
    const two = 'ALPHA SHOE (1 TOTAL) ///\nBRAVO SOCK (2 TOTAL)';
    // an older box already in the sheet, row 100, sent with " ///"
    R.G6.boxRow(W.sh, 100, day, ['OLD BOX', '1Z0000000000000B00', '1', '3', 'UPS', 'NO INVOICE', two], []);
    await R.seed(P, [
      R.ready({ id: 'bnew000001', seq: 2, row: { customer: 'NEW BOX', tracking: '1Z0000000000000B01', weight: '3', contents: two } }),
      R.sentBox({ id: 'bold000001', seq: 1, sheetRow: 100, photosLinked: true, row: { customer: 'OLD BOX', tracking: '1Z0000000000000B00', weight: '3', shipper: 'UPS', contents: two } }),
    ]);
    const t = P.t;
    await t.ev(`(b => { b.sentCells = ['OLD BOX', '1Z0000000000000B00', '1', '3', 'UPS', 'NO INVOICE', ${J(two)}, capsDate(b.day)]; return saveBox(b); })(S.boxes.get('bold000001')).then(() => 1)`);
    const get = id => t.ev(`JSON.stringify((b => ({ c: b.row.contents, v: viewStatus(b), sc: b.sentCells && b.sentCells[6] }))(S.boxes.get('${id}')))`).then(JSON.parse);
    const box = (id, sel) => t.ev(`(S.expanded.add('${id}'), render(), document.querySelector('[data-id="${id}"] ${sel}').value)`);
    const setContents = (id, v) => t.ev(`(S.expanded.add('${id}'), render(), (el => { el.value = ${J(v)}; el.dispatchEvent(new Event('change', { bubbles: true })); return 1; })(document.querySelector('[data-id="${id}"] textarea[data-field="contents"]')))`).then(() => page.waitForTimeout(300));
    // 3) sent before with ///: not Changed
    if ((await get('bold000001')).v !== 'sent') fail('3) a box sent with /// shows ' + J(await get('bold000001')));
    // 2) the Contents box
    const shown = await box('bnew000001', 'textarea[data-field="contents"]');
    if (shown !== '• ALPHA SHOE (1 TOTAL)\n• BRAVO SOCK (2 TOTAL)') fail('2) the Contents box shows ' + J(shown));
    for (const typed of ['• ALPHA SHOE (1 TOTAL)\n• BRAVO SOCK (2 TOTAL)\n• charlie hat (1 total)', 'ALPHA SHOE (1 TOTAL)\nBRAVO SOCK (2 TOTAL)\n\nCHARLIE HAT (1 TOTAL)',
      'ALPHA SHOE (1 TOTAL) ///\nBRAVO SOCK (2 TOTAL) /// CHARLIE HAT (1 TOTAL)', '• ALPHA SHOE (1 TOTAL)\n•\n* BRAVO SOCK (2 TOTAL)\n· CHARLIE HAT (1 TOTAL)']) {
      await setContents('bnew000001', typed);
      const c = (await get('bnew000001')).c;
      if (c !== 'ALPHA SHOE (1 TOTAL) ///\nBRAVO SOCK (2 TOTAL) ///\nCHARLIE HAT (1 TOTAL)') fail('2) typed ' + J(typed) + ' kept as ' + J(c));
    }
    // 1) sent: bullets in the sheet
    await R.tapCard(P, 'bnew000001', 'send1'); await R.idle(P); await page.waitForTimeout(800); await R.idle(P);
    const rows = R.rowsOfCustomer(W.sh, 'NEW BOX');
    const cell = rows.length === 1 ? W.sh.get(rows[0], 7) : null;
    if (cell !== '• ALPHA SHOE (1 TOTAL)\n• BRAVO SOCK (2 TOTAL)\n• CHARLIE HAT (1 TOTAL)') fail('1) the sheet cell is ' + J(cell) + ' rows ' + J(rows));
    if ((await get('bnew000001')).v !== 'sent') fail('1) after the send ' + J(await get('bnew000001')));
    // 4) list refresh: the /// row is unchanged; the office rewrites it with bullets and a new item
    await R.sync(P);
    if ((await get('bold000001')).c !== two || (await get('bold000001')).v !== 'sent') fail('4) the /// row after a refresh ' + J(await get('bold000001')));
    W.sh.set(100, 7, '• ALPHA SHOE (1 TOTAL)\n• BRAVO SOCK (2 TOTAL)\n• DELTA CUP (1 TOTAL)');
    await R.sync(P);
    let o = await get('bold000001');
    if (o.c !== 'ALPHA SHOE (1 TOTAL) ///\nBRAVO SOCK (2 TOTAL) ///\nDELTA CUP (1 TOTAL)' || o.v !== 'sent') fail('4) the office\'s bullets ' + J(o));
    // 5) Update sheet row: the weight changed here; the contents cell (same items) left as the sheet has it
    await t.ev(`(S.expanded.add('bold000001'), render(), (el => { el.value = '4'; el.dispatchEvent(new Event('change', { bubbles: true })); return 1; })(document.querySelector('[data-id="bold000001"] input[data-field="weight"]')))`);
    await page.waitForTimeout(300);
    if ((await get('bold000001')).v !== 'dirty') fail('5) a changed weight is not Changed');
    await R.tapCard(P, 'bold000001', 'upd'); await R.idle(P);
    if (W.sh.get(100, 4) !== '4' && String(W.sh.get(100, 4)) !== '4') fail('5) weight not written: ' + J(W.sh.get(100, 4)));
    if (W.sh.get(100, 7) !== '• ALPHA SHOE (1 TOTAL)\n• BRAVO SOCK (2 TOTAL)\n• DELTA CUP (1 TOTAL)') fail('5) contents cell now ' + J(W.sh.get(100, 7)));
    await setContents('bold000001', '• ALPHA SHOE (1 TOTAL)\n• DELTA CUP (1 TOTAL)');
    await R.tapCard(P, 'bold000001', 'upd'); await R.idle(P);
    if (W.sh.get(100, 7) !== '• ALPHA SHOE (1 TOTAL)\n• DELTA CUP (1 TOTAL)') fail('5) contents after an edit ' + J(W.sh.get(100, 7)));
    if ((await get('bold000001')).v !== 'sent') fail('5) after Update ' + J(await get('bold000001')));
    // 6) Copy rows: one line
    const tsv = await t.ev(`cells(S.boxes.get('bold000001'), true)[6]`);
    if (tsv !== '• ALPHA SHOE (1 TOTAL) • DELTA CUP (1 TOTAL)') fail('6) Copy rows contents ' + J(tsv));
    // (review) Copy rows pasted into the sheet reads back as its items
    const back = await t.ev(`rowFromCells(['X', 'Y', '1', '1', '', '', ${J(tsv)}]).contents`);
    if (back !== 'ALPHA SHOE (1 TOTAL) ///\nDELTA CUP (1 TOTAL)') fail('6) a pasted Copy rows cell reads as ' + J(back));
    const errs = R.pageErrors(P);
    if (errs.length) fail('page errors ' + J(errs));
  } catch (e) { fail('exception ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
  finally { if (W) await W.close(); }
  R.report(NAME, ok, why);
})();
