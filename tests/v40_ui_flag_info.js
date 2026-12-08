// Review, Dec 8 2026 (the flag pins #notice in the sticky header): an info or ✓ message would stay there until Dismiss.
// Now a ✓ message goes by itself after 6 s and any other info message after about 8 s — the message itself decides, not
// the words on screen: a ✓ that replaced an older ✓ gets its own 6 s. An automatic print of 20 labels (4 requests) shows
// "Sending labels to the printer… k of n" while it goes, and that line goes when the print ends (all is well: nothing
// else is said). A red message under them shows again.
// Before: an info message stayed until the next one or Dismiss, and the print's last progress line stayed on screen.
const G = require('./lib_g4.js'), L = G.L;
const NAME = 'v40_ui_flag_info';
(async () => {
  let ok = true, why = '', t;
  const fail = s => { ok = false; why += ' ' + s; };
  const RED = 'Box #2 may already be in the sheet. Check it, then tap Send.';
  const shown = () => t.ev('document.querySelector("#notice").hidden ? "" : document.querySelector("#notice").textContent.replace(/Dismiss$/, "")');
  try {
    t = await G.begin({});
    await t.page.route('https://script.google.com/**', r => r.abort());    // never the live backend (the app's default address)
    await t.ev('(FLAG.errs = [], notice(null), 1)');
    // (1) ✓ A, then ✓ B 4 s later: A's 6 s don't take B off; B goes 6 s after it came
    await t.ev(`(notice('✓ Box #4 is attached to row 12.'), 1)`);
    await t.page.waitForTimeout(4000);
    await t.ev(`(notice('✓ Box #5 is in the sheet (row 13). Photos are saving in the background.'), 1)`);
    await t.page.waitForTimeout(2600);
    if (!/^✓ Box #5/.test(await shown())) fail('(1) the newer ✓ went with the older one\'s 6 s: ' + JSON.stringify(await shown()) + ';');
    await t.page.waitForTimeout(3800);
    if (await shown()) fail('(1) the ✓ message is still up 6.4 s after it came: ' + JSON.stringify(await shown()) + ';');
    // (2) an info message, with a red one under it: up at 6.5 s, gone at 8.5 s (the red one shows again)
    await t.ev(`(notice(${JSON.stringify(RED)}, true), notice('Box #6 is on hold on this phone. It goes into the sheet in red once it is ready.'), 1)`);
    await t.page.waitForTimeout(6500);
    if (!/^Box #6 is on hold/.test(await shown())) fail('(2) the info message went before 8 s: ' + JSON.stringify(await shown()) + ';');
    await t.page.waitForTimeout(2000);
    if (await shown() !== RED) fail('(2) 8.5 s on, #notice shows ' + JSON.stringify(await shown()) + ' (the red one expected);');
    // (3) an automatic print of 20 labels: its progress line while it goes, gone once it ended
    await t.ev(`(FLAG.errs = [], notice(null), window.__pb = { id: 'flaginfopb', row: { customer: 'ACME' } }, 1)`);
    const seen = t.ev(`new Promise(res => { const seen = new Set(), n = document.querySelector('#notice'), o = new MutationObserver(() => { if (!n.hidden) seen.add(n.textContent); });
      o.observe(n, { childList: true, characterData: true, subtree: true, attributes: true }); window.__seenStop = () => { o.disconnect(); res([...seen]); }; })`);
    await t.ev('printLabel(window.__pb, true, 20).then(() => 1)');
    await t.page.waitForTimeout(200);
    await t.ev('(window.__seenStop(), 1)');
    const during = await seen;
    if (!during.some(s => /^Sending labels to the printer… \d+ of 4/.test(s))) throw new Error('setup: no progress line while it printed: ' + JSON.stringify(during));
    if (/Sending labels/.test(await shown())) fail('(3) the print ended and its progress line is still up: ' + JSON.stringify(await shown()) + ';');
    if (G.pageErrors(t).length) fail('page errors: ' + G.pageErrors(t).join(' | '));
  } catch (e) { fail(String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (t) await t.close(); }
  L.report(NAME, ok, why);
})();
