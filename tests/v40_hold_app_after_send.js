// SPEC-HOLD 7.3 A1: the operator holds a box that is in the sheet. MORE has "Hold box" after Print 1/N…; it opens the
// reason sheet, whose "Hold box" stays off until a reason is given (a quick word, or 2 letters typed). One hold request
// by the box's code goes; the row turns solid red with the reason in its note; the card turns red (red header, HELD in
// front of its status, a HELD chip, the hold panel with its red strip) and Hold box leaves MORE. The day's stats and a
// "held" chip count it. A box of yesterday is held the same way from its own day. The reason sheet closes when its card
// is deleted.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_hold_app_after_send';
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const yday = G.daysAgo(1);
    const r = await I.sendBoxes(T, [{ id: 'holdboxa', row: { customer: 'ACME CORP', tracking: '1Z0000000000000A11', weight: '4', contents: 'DESK (1 TOTAL)' } },
      { id: 'holdboxb', day: yday, row: { customer: 'BETA LTD', tracking: '1Z0000000000000B11', weight: '6', contents: 'LAMP (1 TOTAL)' } }]);
    const R = r.holdboxa, a0 = await I.st(T.t, 'holdboxa');
    if (!R || !a0.rid) throw new Error('setup: send ' + JSON.stringify(r));
    await H.openCard(T, 'holdboxa');
    const more = (await H.app(T.t, 'holdboxa')).card.more.filter(x => x !== 'Timings');   // (Show step timings: its own switch)
    if (JSON.stringify(more) !== JSON.stringify(['Read again', 'No (TOTAL)', '+ Camera', 'Print 1/N…', 'Hold box'])) fail('MORE: ' + JSON.stringify(more));
    // the reason sheet
    await T.t.page.click('[data-id="holdboxa"] .card-more [data-act="hold"]', { timeout: 5000 }).catch(() => { throw new Error('no Hold box button in MORE'); });
    await T.t.page.waitForSelector('#holdPrompt:not([hidden])', { timeout: 5000 });
    const title = await T.t.page.textContent('#hpTitle');
    if (!/^Hold box #\d+ — ACME CORP$/i.test(title.trim())) fail('sheet title: ' + title);
    if (!(await T.t.page.isDisabled('#hpGo'))) fail('Hold box is on before a reason');
    await T.t.page.click('#holdPrompt [data-why="Damaged"]');
    const dmg = await T.t.page.$eval('#holdPrompt [data-why="Damaged"]', e => [e.getAttribute('aria-pressed'), e.textContent.trim()]);
    if (dmg[0] !== 'true' || dmg[1] !== '✓ Damaged') fail('pressed Damaged: ' + JSON.stringify(dmg));
    if (await T.t.page.isDisabled('#hpGo')) fail('Hold box still off after Damaged');
    await T.t.page.fill('#hpText', 'corner crushed');
    const from = I.mark(T);
    await T.t.page.click('#hpGo');
    await H.idle(T);
    const ops = H.holdOps(T, from);
    if (ops.length !== 1) fail('hold requests: ' + ops.length);
    else {
      const q = ops[0];
      if (q.mode !== 'hold' || q.stamp !== a0.rid || JSON.stringify(q.expect) !== JSON.stringify(a0.acc) || JSON.stringify(q.why) !== '["Damaged"]' || q.text !== 'corner crushed' || typeof q.tap !== 'number') fail('hold request: ' + JSON.stringify(q).slice(0, 300));
    }
    if (I.writes(T, from).length) fail('other writes: ' + JSON.stringify(I.writes(T, from).map(w => w.op)));
    if (!H.allRed(T.sh, R)) fail('row not red');
    const note = H.noteAt(T.sh, R);
    if (!/^HELD [^\n]+ · main code · 1Z0000000000000A11\nDamaged: corner crushed$/.test(note)) fail('note: ' + JSON.stringify(note));
    // the card
    const c = await H.app(T.t, 'holdboxa');
    if (!c.held || !/\bonhold\b/.test(c.card.cls)) fail('card not held: ' + c.card.cls);
    if (JSON.stringify(c.card.badges) !== JSON.stringify(['HELD', `✓ Row ${R}`])) fail('badges: ' + JSON.stringify(c.card.badges));
    if (c.card.chips[0] !== 'HELD: Damaged: corner crushed') fail('chip: ' + JSON.stringify(c.card.chips));
    if (!/^HELD · \d{1,2}:\d{2} · main code$/.test(c.card.strip.trim())) fail('strip: ' + c.card.strip);
    if (!c.card.panel.includes(`Row ${R} is red in the sheet. The reason is in a note on its customer cell.`)) fail('panel: ' + c.card.panel);
    if (c.card.more.includes('Hold box')) fail('Hold box still in MORE');
    if (c.card.release !== 'Release hold') fail('Release button: ' + c.card.release);
    const colors = await T.t.page.evaluate(() => {
      const top = document.querySelector('[data-id="holdboxa"] .card-top'), probe = document.createElement('div');
      probe.style.background = 'var(--hold)'; document.body.append(probe);
      const want = getComputedStyle(probe).backgroundColor; probe.remove();
      return [getComputedStyle(top).backgroundColor, want];
    });
    if (colors[0] !== colors[1]) fail('header background ' + colors[0] + ' is not --hold ' + colors[1]);
    if (/\bonhold\b/.test((await H.app(T.t, 'holdboxb')).card ? '' : '')) fail('-');
    // stats and the held chip
    const stats = await T.t.page.textContent('#dayStats');
    if (!/ · 1 held$/.test(stats.trim())) fail('day stats: ' + stats);
    const chip = await T.t.page.$('#dayChips [data-status-filter="onhold"]');
    if (!chip || (await chip.textContent()).trim() !== '1 held') fail('held chip: ' + (chip && await chip.textContent()));
    else {
      await chip.click(); await T.t.page.waitForTimeout(200);
      const shown = await T.t.page.$$eval('#boxes > .card', els => els.map(e => e.dataset.id));
      if (JSON.stringify(shown) !== '["holdboxa"]') fail('held filter shows ' + JSON.stringify(shown));
      await T.t.page.click('#dayChips [data-status-filter="onhold"]'); await T.t.page.waitForTimeout(150);
    }
    // yesterday's box
    const b0 = await I.st(T.t, 'holdboxb');
    await H.holdTap(T, 'holdboxb', { why: ['Wrong label'] });
    if (!H.allRed(T.sh, r.holdboxb) || !(await H.app(T.t, 'holdboxb')).held) fail(`yesterday's box: red ${H.allRed(T.sh, r.holdboxb)} (day ${b0.day})`);
    // typing alone
    await I.sendBoxes(T, [{ id: 'holdboxc', seq: 3, row: { customer: 'GAMMA', tracking: '1Z0000000000000C11', weight: '2', contents: 'CUP (1 TOTAL)' } }]);
    await H.openCard(T, 'holdboxc');
    await T.t.page.click('[data-id="holdboxc"] .card-more [data-act="hold"]');
    await T.t.page.waitForSelector('#holdPrompt:not([hidden])');
    await T.t.page.fill('#hpText', 'x');
    if (!(await T.t.page.isDisabled('#hpGo'))) fail('one letter turned Hold box on');
    if (!(await T.t.page.isVisible('#hpHint'))) fail('the hint is hidden while Hold box is off');
    await T.t.page.fill('#hpText', 'xy');
    if (await T.t.page.isDisabled('#hpGo')) fail('two letters keep Hold box off');
    await T.t.page.click('#hpCancel');
    if (!(await T.t.page.isHidden('#holdPrompt')) || (await H.app(T.t, 'holdboxc')).onHold) fail('Cancel kept something');
    // the card deleted while its reason sheet is open: the sheet closes
    await T.t.page.click('[data-id="holdboxc"] .card-more [data-act="hold"]');
    await T.t.page.waitForSelector('#holdPrompt:not([hidden])');
    await T.t.ev("deleteBox('holdboxc').then(() => 1)"); await T.t.page.waitForTimeout(200);
    if (!(await T.t.page.isHidden('#holdPrompt')) || await T.t.ev('S.holdFor')) fail('the reason sheet stayed open on a deleted card');
    if (T.be.violations.length) fail('harness invariant: ' + T.be.violations.join(' | '));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
