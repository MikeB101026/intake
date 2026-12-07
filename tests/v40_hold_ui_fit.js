// SPEC-HOLD 7.3 A11 (4.2, 4.6), dark and light, at 320, 360 and 412 px. (1) A held card's header keeps the customer's
// name as wide as a plain card's (HELD sits above the status, in one column): "ACME CORP" is never cut, with "✓ Row N"
// or "Check", and the held header is no taller than a plain one; both badges show whole. (2) The reason sheet never
// moves under the finger: the first quick reason tapped (Hold box turns on, the hint is no longer needed), the second,
// typing, and turning a reason off again leave every quick reason, the text box and Hold box exactly where they were, so
// a fast second tap at "Missing items" lands on "Missing items". (3) A quick reason breaks only between words or after
// its slash ("Opened/" "customs"), never inside a word, pressed (✓) or not.
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_hold_ui_fit';
const row = (n, o = {}) => Object.assign({ customer: 'ACME CORP', tracking: '1Z00000000000077' + String(n).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'THING (1 TOTAL)' }, o);
const IDS = ['fitheld1', 'fitplain', 'fitchekh', 'fitchekp'];
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    await I.sendBoxes(T, [{ id: 'fitheld1', seq: 1, row: row(1) }, { id: 'fitplain', seq: 2, row: row(2) }]);
    await G.seed(T.t, [G.readyBox({ id: 'fitchekh', seq: 3, ok: false, row: row(3, { weight: '' }) }), G.readyBox({ id: 'fitchekp', seq: 4, ok: false, row: row(4, { weight: '' }) })]);
    await H.idle(T);
    await H.holdTap(T, 'fitheld1');
    await H.holdTap(T, 'fitchekh');
    await T.t.ev('notice(null), 1');
    for (const scheme of ['dark', 'light']) {
      await T.t.page.emulateMedia({ colorScheme: scheme });
      for (const width of [320, 360, 412]) {
        const at = `${scheme} ${width}: `;
        await T.t.page.setViewportSize({ width, height: 800 });
        // (1) the collapsed list
        await T.t.ev("S.expanded.clear(), S.day = TODAY(), statusFilter = '', render(), window.scrollTo(0, 0), 1");
        await T.t.page.waitForTimeout(150);
        const m = await T.t.page.evaluate(ids => Object.fromEntries(ids.map(id => {
          const card = document.querySelector(`[data-id="${id}"]`), top = card && card.querySelector('.card-top'), b = card && card.querySelector('.who b');
          if (!top || !b) return [id, null];
          const tr = top.getBoundingClientRect();
          return [id, { held: card.classList.contains('onhold'), nameW: b.clientWidth, nameCut: b.scrollWidth > b.clientWidth, topH: Math.round(tr.height),
            badges: [...top.querySelectorAll('.st')].map(s => { const r = s.getBoundingClientRect(); return { t: s.textContent.trim(), cut: s.scrollWidth > s.clientWidth, out: r.left < tr.left - 0.5 || r.right > tr.right + 0.5 || r.top < tr.top - 0.5 || r.bottom > tr.bottom + 0.5 }; }) }];
        })), IDS);
        if (!m.fitheld1 || !m.fitheld1.held || !m.fitchekh || !m.fitchekh.held || !m.fitplain || m.fitplain.held || !m.fitchekp) { fail(at + 'setup: ' + JSON.stringify(m)); continue; }
        for (const [h, p] of [['fitheld1', 'fitplain'], ['fitchekh', 'fitchekp']]) {
          if (m[h].nameW < m[p].nameW - 6) fail(`${at}${h}'s name is ${m[h].nameW} px, a plain card's ${m[p].nameW}`);
          if (m[h].nameCut) fail(`${at}${h}: "ACME CORP" is cut (${m[h].nameW} px)`);
          if (m[h].topH > m[p].topH + 4) fail(`${at}${h}'s header is ${m[h].topH} px high, a plain card's ${m[p].topH}`);
          if (m[h].badges.length !== 2 || m[h].badges[0].t !== 'HELD' || m[h].badges.some(x => x.cut || x.out)) fail(`${at}${h}'s badges: ${JSON.stringify(m[h].badges)}`);
        }
        // (2) and (3): the reason sheet
        await H.openCard(T, 'fitplain');
        await T.t.page.click('[data-id="fitplain"] .card-more [data-act="hold"]');
        await T.t.page.waitForSelector('#holdPrompt:not([hidden])'); await T.t.page.waitForTimeout(100);
        const where = () => T.t.page.evaluate(() => {
          const r = e => { const x = e.getBoundingClientRect(); return [x.left, x.top, x.width, x.height].map(v => Math.round(v * 2) / 2); };
          const o = {}; for (const e of document.querySelectorAll('#hpWhy [data-why]')) o[e.dataset.why] = r(e);
          o.text = r(document.querySelector('#hpText')); o.go = r(document.querySelector('#hpGo')); o.title = r(document.querySelector('#hpTitle'));
          return o;
        });
        // every line break inside a quick reason is between words or after its slash
        const breaks = () => T.t.page.evaluate(() => [...document.querySelectorAll('#hpWhy [data-why]')].flatMap(e => {
          const bad = [], w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let top = null, prev = '', text = '';
          for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement.closest('.ck')) for (let i = 0; i < n.data.length; i++) {   // (its ✓ sits apart)
            const ch = n.data[i], rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + 1);
            const rc = [...rg.getClientRects()].find(x => x.width > 0); text += ch;
            if (rc) { if (top !== null && rc.top > top + 2 && !/[\s/]/.test(prev)) bad.push(e.textContent + ' breaks before "' + text.slice(-1) + '" at ' + text.length); top = rc.top; }
            prev = ch;
          }
          return bad;
        }));
        const b0 = await breaks(); if (b0.length) fail(at + b0.join(', '));
        const s0 = await where();
        const mi = s0['Missing items'];
        await T.t.page.click('#holdPrompt [data-why="Damaged"]');
        const s1 = await where();
        const hit = await T.t.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); const w = e && e.closest('[data-why]'); return w ? w.dataset.why : e ? (e.id || e.tagName) : ''; }, [mi[0] + mi[2] / 2, mi[1] + mi[3] / 2]);
        if (hit !== 'Missing items') fail(`${at}a second tap where "Missing items" was lands on ${hit}`);
        await T.t.page.click('#holdPrompt [data-why="Opened/customs"]');
        const s2 = await where();
        const b1 = await breaks(); if (b1.length) fail(at + 'pressed: ' + b1.join(', '));
        await T.t.page.fill('#hpText', 'tape cut');
        const s3 = await where();
        await T.t.page.click('#holdPrompt [data-why="Damaged"]'); await T.t.page.click('#holdPrompt [data-why="Opened/customs"]'); await T.t.page.fill('#hpText', '');
        const s4 = await where();
        if (!(await T.t.page.isDisabled('#hpGo')) || !(await T.t.page.isVisible('#hpHint'))) fail(at + 'nothing picked: Hold box on, or the hint hidden');
        for (const [k, s] of [['first reason', s1], ['second reason', s2], ['typing', s3], ['all off again', s4]])
          for (const e of Object.keys(s0)) if (JSON.stringify(s[e]) !== JSON.stringify(s0[e])) fail(`${at}after the ${k}, ${e} moved ${JSON.stringify(s0[e])} → ${JSON.stringify(s[e])}`);
        await T.t.page.click('#hpCancel');
      }
    }
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
