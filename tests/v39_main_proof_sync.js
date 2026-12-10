// Contents and Photo proof in step (owner, 10 DEC 2026: "Changing the contents should also change the text in photo
// proof"; chose "Contents leads", and liked editing a photo proof line in place; tools/make_v39_main.py PROOF).
//  1) Contents: a line renamed keeps its photos, and the card shows the new name beside them (before: the old read's
//     line stayed there). 2) A line added: no photos. 3) A line removed: its photos drop to the loose row.
//  4) A Photo proof line edited in place: Contents follows, the photos stay; + still works after. 5) Emptied: the line
//  goes. 6) Enter on a proof line: done, no new line. 7) "No (TOTAL)": a line typed without a count keeps its old one
//  (Add (TOTAL) brings it back). 8) A box with no Photo proof: a Contents edit stays as typed, no proof made up.
'use strict';
const R = require('./lib_loop_oldphones.js');
const NAME = 'v39_main_proof_sync';
(async () => {
  let ok = true, why = '', W = null;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    W = R.world({ v: 10, v10file: 'backend-v39/Code.gs' });
    const P = await R.phone(W, { app: 'v39main' }), t = P.t, page = t.page;
    await page.route('https://script.google.com/**', r => r.abort());
    const two = 'ALPHA SHOE (1 TOTAL) ///\nBRAVO SOCK (2 TOTAL)';
    await R.seed(P, [
      R.ready({ id: 'bx', seq: 1, ok: false, row: { contents: two }, proof: [{ line: 'ALPHA SHOE (1 TOTAL)', photos: ['bxp1'] }, { line: 'BRAVO SOCK (2 TOTAL)', photos: ['bxp2'] }], _shapes: ['L1', 'A', 'B'] }),
      R.ready({ id: 'nt', seq: 2, ok: false, noTotals: true, row: { customer: 'MARY JONES', tracking: 'TBA222222222222', contents: 'CHARLIE HAT ///\nDELTA CUP' },
        proof: [{ line: 'CHARLIE HAT (4 TOTAL)', photos: ['ntp1'] }, { line: 'DELTA CUP (3 TOTAL)', photos: ['ntp2'] }], _shapes: ['L2', 'A', 'B'] }),
      R.ready({ id: 'tr', seq: 4, ok: false, row: { customer: 'TOM RAY', tracking: 'TBA444444444444', contents: 'ALPHA SHOE (1 TOTAL) ///\nBRAVO SOCK (1 TOTAL) ///\nCHARLIE HAT (1 TOTAL)' },
        proof: [{ line: 'ALPHA SHOE (1 TOTAL)', photos: ['trp1'] }, { line: 'BRAVO SOCK (1 TOTAL)', photos: ['trp2'] }, { line: 'CHARLIE HAT (1 TOTAL)', photos: ['trp3'] }], _shapes: ['L1', 'A', 'B', 'C'] }),
      R.ready({ id: 'np', seq: 3, row: { customer: 'ANN LEE', tracking: 'TBA333333333333', contents: 'ECHO MUG (1 TOTAL)' }, proof: [], _shapes: ['L1', 'A'] }),
    ]);
    await R.idle(P, 30000);
    const get = id => t.ev(`JSON.stringify((b => ({ c: b.row.contents, p: b.proof.map(x => [x.line, x.photos]), ed: !!b.edited.contents, nt: !!b.noTotals }))(S.boxes.get('${id}')))`).then(JSON.parse);
    const setField = (id, sel, v) => t.ev(`(S.expanded.add('${id}'), render(), (el => { el.value = ${JSON.stringify(v)}; el.dispatchEvent(new Event('change', { bubbles: true })); return 1; })(document.querySelector('[data-id="${id}"] ${sel}')))`).then(() => page.waitForTimeout(300));
    const shown = id => t.ev(`(S.expanded.add('${id}'), render(), [...document.querySelectorAll('[data-id="${id}"] textarea.pl')].map(x => x.value))`);
    const looseIn = id => t.ev(`(S.expanded.add('${id}'), render(), document.querySelectorAll('[data-id="${id}"] .lines > .thumbs .thumb').length)`);
    const before = await get('bx');
    if (JSON.stringify(before.p) !== JSON.stringify([['ALPHA SHOE (1 TOTAL)', ['bxp1']], ['BRAVO SOCK (2 TOTAL)', ['bxp2']]])) throw new Error('setup ' + JSON.stringify(before));
    // 1) renamed in Contents
    await setField('bx', 'textarea[data-field="contents"]', 'ALPHA SHOE (1 TOTAL) ///\nPLASTIC SHED (2 TOTAL)');
    let b = await get('bx');
    if (JSON.stringify(b.p) !== JSON.stringify([['ALPHA SHOE (1 TOTAL)', ['bxp1']], ['PLASTIC SHED (2 TOTAL)', ['bxp2']]])) fail('1) proof after a rename ' + JSON.stringify(b.p));
    if (b.c !== 'ALPHA SHOE (1 TOTAL) ///\nPLASTIC SHED (2 TOTAL)' || !b.ed) fail('1) contents ' + JSON.stringify(b));
    let s = await shown('bx');
    if (JSON.stringify(s) !== JSON.stringify(['ALPHA SHOE (1 TOTAL)', 'PLASTIC SHED (2 TOTAL)'])) fail('1) the card shows ' + JSON.stringify(s));
    if (/BRAVO SOCK/.test(await R.cardText(P, 'bx')) || /BRAVO SOCK/.test(await t.ev(`document.querySelector('[data-id="bx"]').innerHTML`))) fail('1) the old line is still on the card');
    // 2) a line added (typed on its own line, no ///)
    await setField('bx', 'textarea[data-field="contents"]', 'ALPHA SHOE (1 TOTAL) ///\nPLASTIC SHED (2 TOTAL)\nfoxtrot box (1 total)');
    b = await get('bx');
    if (JSON.stringify(b.p) !== JSON.stringify([['ALPHA SHOE (1 TOTAL)', ['bxp1']], ['PLASTIC SHED (2 TOTAL)', ['bxp2']], ['FOXTROT BOX (1 TOTAL)', []]])) fail('2) proof after an added line ' + JSON.stringify(b.p));
    // 3) a line removed: its photos go loose
    await setField('bx', 'textarea[data-field="contents"]', 'PLASTIC SHED (2 TOTAL) ///\nFOXTROT BOX (1 TOTAL)');
    b = await get('bx');
    if (JSON.stringify(b.p) !== JSON.stringify([['PLASTIC SHED (2 TOTAL)', ['bxp2']], ['FOXTROT BOX (1 TOTAL)', []]])) fail('3) proof after a removed line ' + JSON.stringify(b.p));
    if (await looseIn('bx') < 1) fail('3) the removed line\'s photo is not in the loose row');
    // 4) a proof line edited in place; + still works
    await setField('bx', 'textarea.pl[data-i="0"]', 'plastic shed big (2 total)');
    b = await get('bx');
    if (b.c !== 'PLASTIC SHED BIG (2 TOTAL) ///\nFOXTROT BOX (1 TOTAL)' || JSON.stringify(b.p[0]) !== JSON.stringify(['PLASTIC SHED BIG (2 TOTAL)', ['bxp2']])) fail('4) after a proof line edit ' + JSON.stringify(b));
    const co = await t.ev(`(render(), document.querySelector('[data-id="bx"] textarea[data-field="contents"]').value)`);
    if (co !== b.c.split(' ///\n').map(l => '• ' + l).join('\n')) fail('4) the Contents box shows ' + JSON.stringify(co));   // (bullets, 10 DEC 2026)
    await page.click('[data-id="bx"] [data-act="lineqty"][data-i="0"][data-d="1"]'); await page.waitForTimeout(300);
    b = await get('bx');
    if (b.p[0][0] !== 'PLASTIC SHED BIG (3 TOTAL)' || !/^PLASTIC SHED BIG \(3 TOTAL\)/.test(b.c)) fail('4) + after the edit ' + JSON.stringify(b));
    // 5) emptied: the line goes
    await setField('bx', 'textarea.pl[data-i="1"]', '  ');
    b = await get('bx');
    if (b.c !== 'PLASTIC SHED BIG (3 TOTAL)' || b.p.length !== 1) fail('5) after emptying a line ' + JSON.stringify(b));
    // 6) Enter on a proof line: done, no new line
    await R.expand(P, 'bx');
    await page.click('[data-id="bx"] textarea.pl[data-i="0"]');
    await page.keyboard.press('End'); await page.keyboard.type(' X'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    const foc = await t.ev(`!!(document.activeElement && document.activeElement.matches('textarea.pl'))`);
    b = await get('bx');
    if (foc) fail('6) Enter left the line open');
    if (/\n/.test(b.p[0][0]) || b.p.length !== 1) fail('6) Enter made a new line ' + JSON.stringify(b));
    // 7) No (TOTAL): a renamed line keeps its hidden count
    s = await shown('nt');
    if (JSON.stringify(s) !== JSON.stringify(['CHARLIE HAT', 'DELTA CUP'])) fail('7) No (TOTAL) card shows ' + JSON.stringify(s));
    await setField('nt', 'textarea[data-field="contents"]', 'CHARLIE HAT ///\nGOLF CUP');
    b = await get('nt');
    if (b.c !== 'CHARLIE HAT ///\nGOLF CUP' || JSON.stringify(b.p) !== JSON.stringify([['CHARLIE HAT (4 TOTAL)', ['ntp1']], ['GOLF CUP (3 TOTAL)', ['ntp2']]])) fail('7) No (TOTAL) rename ' + JSON.stringify(b));
    await setField('nt', 'textarea.pl[data-i="0"]', 'hotel hat');
    b = await get('nt');
    if (b.c !== 'HOTEL HAT ///\nGOLF CUP' || b.p[0][0] !== 'HOTEL HAT (4 TOTAL)') fail('7) No (TOTAL) proof line edit ' + JSON.stringify(b));
    await R.tapCard(P, 'nt', 'totals');
    b = await get('nt');
    if (b.c !== 'HOTEL HAT (4 TOTAL) ///\nGOLF CUP (3 TOTAL)') fail('7) Add (TOTAL) after the edits ' + JSON.stringify(b));
    // 9) (review, 10 DEC 2026) Contents edited, then straight into a proof line: the card is drawn again under the cursor,
    //    the cursor stays on the same line by its text, and typing there changes that line, not the one that took its place
    b = await get('tr');
    const n0 = b.p.map(x => x[0]), ph = b.p.map(x => x[1]);
    await t.ev(`(S.expanded.add('tr'), render(), (() => { const c = document.querySelector('[data-id="tr"] textarea[data-field="contents"]');
      c.focus(); c.value = ${JSON.stringify(n0.slice(1).join(' ///\n'))}; c.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('[data-id="tr"] textarea.pl[data-i="1"]').focus(); return 1; })())`);
    await page.waitForTimeout(400);
    const f9 = await t.ev(`(a => a && a.matches('textarea.pl') ? [a.dataset.i, a.value] : null)(document.activeElement)`);
    if (!f9 || f9[1] !== n0[1]) fail('9) the cursor is not on the line it was put on: ' + JSON.stringify(f9));
    await page.keyboard.press('Control+A'); await page.keyboard.type('BRAVO SOCK BLUE (1 TOTAL)'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    b = await get('tr');
    if (JSON.stringify(b.p) !== JSON.stringify([['BRAVO SOCK BLUE (1 TOTAL)', ph[1]], [n0[2], ph[2]]])) fail('9) after Contents then a proof line ' + JSON.stringify({ was: n0, now: b.p }));
    await page.click('[data-id="tr"] [data-act="lineqty"][data-i="0"][data-d="1"]'); await page.waitForTimeout(300);
    b = await get('tr');
    if (b.p[0][0] !== 'BRAVO SOCK BLUE (2 TOTAL)' || b.p[1][0] !== n0[2]) fail('9) + after them ' + JSON.stringify(b.p));
    // 10) (review) a proof line edited, then straight into Contents: Contents shows the edit at once; adding a line keeps it
    await t.ev(`(render(), (() => { const l = document.querySelector('[data-id="tr"] textarea.pl[data-i="1"]');
      l.focus(); l.value = 'CHARLIE CAP (1 TOTAL)'; l.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('[data-id="tr"] textarea[data-field="contents"]').focus(); return 1; })())`);
    await page.waitForTimeout(400);
    const c10 = await t.ev(`(a => a && a.dataset.field === 'contents' ? a.value : null)(document.activeElement)`);
    if (c10 !== '• BRAVO SOCK BLUE (2 TOTAL)\n• CHARLIE CAP (1 TOTAL)') fail('10) Contents under the cursor shows ' + JSON.stringify(c10));
    await page.keyboard.press('Control+End'); await page.keyboard.type('\nDELTA CUP (1 TOTAL)');
    await t.ev(`document.activeElement.blur()`); await page.waitForTimeout(400);
    b = await get('tr');
    if (JSON.stringify(b.p) !== JSON.stringify([['BRAVO SOCK BLUE (2 TOTAL)', ph[1]], ['CHARLIE CAP (1 TOTAL)', ph[2]], ['DELTA CUP (1 TOTAL)', []]])) fail('10) after a proof line then Contents ' + JSON.stringify(b.p));
    // 11) (review) a Contents edit, then + and "Same as above" tapped before the card is drawn again: the lines they sat on
    await t.ev(`(S.expanded.add('tr'), render(), 1)`); await page.waitForTimeout(200);
    b = await get('tr');
    if (JSON.stringify(b.p.map(x => x[0])) !== JSON.stringify(['BRAVO SOCK BLUE (2 TOTAL)', 'CHARLIE CAP (1 TOTAL)', 'DELTA CUP (1 TOTAL)'])) throw new Error('11) setup ' + JSON.stringify(b.p));
    await t.ev(`(() => { const c = document.querySelector('[data-id="tr"] textarea[data-field="contents"]');
      c.value = 'CHARLIE CAP (1 TOTAL) ///\\nDELTA CUP (1 TOTAL)'; c.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('[data-id="tr"] [data-act="lineqty"][data-i="1"][data-d="1"]').click(); return 1; })()`);
    await page.waitForTimeout(400);
    b = await get('tr');
    if (JSON.stringify(b.p.map(x => x[0])) !== JSON.stringify(['CHARLIE CAP (2 TOTAL)', 'DELTA CUP (1 TOTAL)'])) fail('11) + right after a Contents edit ' + JSON.stringify(b.p));
    await t.ev(`(() => { const l = document.querySelector('[data-id="tr"] textarea.pl[data-i="0"]');
      l.value = 'CHARLIE CAP (2 TOTAL)'; l.dispatchEvent(new Event('change', { bubbles: true }));   // (no change: nothing moves)
      const c = document.querySelector('[data-id="tr"] textarea[data-field="contents"]');
      c.value = 'ECHO MUG (1 TOTAL) ///\\nCHARLIE CAP (2 TOTAL) ///\\nDELTA CUP (1 TOTAL)'; c.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('[data-id="tr"] [data-act="linesame"][data-i="1"]').click(); return 1; })()`);
    await page.waitForTimeout(400);
    b = await get('tr');
    if (JSON.stringify(b.p.map(x => x[0])) !== JSON.stringify(['ECHO MUG (1 TOTAL)', 'CHARLIE CAP (2 TOTAL)'])) fail('11) Same as above right after a Contents edit ' + JSON.stringify(b.p));
    // 8) no Photo proof: as typed, nothing made up
    await setField('np', 'textarea[data-field="contents"]', 'ECHO MUG (2 TOTAL)');
    b = await get('np');
    if (b.c !== 'ECHO MUG (2 TOTAL)' || b.p.length) fail('8) a box with no proof ' + JSON.stringify(b));
    const errs = R.pageErrors(P);
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
  finally { if (W) await W.close(); }
  R.report(NAME, ok, why);
})();
