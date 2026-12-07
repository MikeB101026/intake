// SPEC-HOLD 7.3 A10 (4.2–4.5), light and dark. Every main card button has its own look: Hold box is solid red (not the
// red-outlined Delete box), Release hold differs from all of them in fill and border (kraft, dashed). The hold panel's
// strip is the hold red, and an error panel right under it has none. Text on the hold colors is readable (≥ 4.5:1).
// The buttons are big enough to tap (48 px), the quick reasons sit two per row down to 320 px, and the reason sheet never
// makes the page scroll sideways with the keyboard up. Opening the sheet focuses Damaged; Escape closes it. Outside the
// hold feature no visible text says "held" or "hold" (the auto-send error says "This box waits").
'use strict';
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_hold_ui_look';
const row = (n, o = {}) => Object.assign({ customer: 'LOOK ' + n, tracking: '1Z00000000000099' + String(n).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'THING (1 TOTAL)' }, o);
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    await I.sendBoxes(T, [{ id: 'lookhold', seq: 1, row: row(1) }, { id: 'lookdirt', seq: 2, row: row(2) }]);
    await G.seed(T.t, [G.readyBox({ id: 'lookchek', seq: 3, ok: false, row: row(3, { weight: '' }) }), G.readyBox({ id: 'lookredy', seq: 4, row: row(4) }),
      G.readyBox({ id: 'looksend', seq: 5, row: row(5), sendError: 'No connection to the backend (test)' })]);
    await H.idle(T);
    await H.holdTap(T, 'lookhold', { why: ['Damaged', 'Wrong count'], text: 'corner crushed' });
    await T.t.ev("patchBox('lookhold', x => { x.readError = 'Claude is busy (test).'; }).then(() => 1)");
    await H.openCard(T, 'lookdirt');
    await T.t.page.fill('[data-id="lookdirt"] [data-field="weight"]', '9'); await T.t.page.press('[data-id="lookdirt"] [data-field="weight"]', 'Tab');
    await T.t.page.waitForTimeout(300);
    for (const scheme of ['light', 'dark']) {
      await T.t.page.emulateMedia({ colorScheme: scheme });
      await T.t.page.setViewportSize({ width: 412, height: 915 });
      await T.t.ev("['lookhold', 'lookdirt', 'lookchek', 'lookredy', 'looksend'].forEach(id => S.expanded.add(id)), S.day = TODAY(), render(), 1");
      await T.t.page.waitForTimeout(150);
      const m = await T.t.page.evaluate(() => {
        const rgb = s => (String(s).match(/[\d.]+/g) || []).map(Number);
        const bgOf = e => { for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length === 3 || c[3] > 0) return c.slice(0, 3); } return [255, 255, 255]; };
        const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const ratio = e => { if (!e) return 0; const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(bgOf(e)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
        const q = s => document.querySelector(s), st = e => e && { bg: getComputedStyle(e).backgroundColor, border: getComputedStyle(e).borderTopStyle, h: e.getBoundingClientRect().height };
        const probe = document.createElement('div'); probe.style.background = 'var(--hold)'; document.body.append(probe); const hold = getComputedStyle(probe).backgroundColor; probe.remove();
        const panel = q('[data-id="lookhold"] .hold-panel');
        return {
          hold, holdBtn: st(q('[data-id="lookchek"] .card-more [data-act="hold"]')), del: st(q('[data-id="lookchek"] [data-act="del"]')), rel: st(q('[data-id="lookhold"] [data-act="release"]')),
          others: { send: st(q('[data-id="lookredy"] [data-act="send1"]')), good: st(q('[data-id="lookchek"] [data-act="ok"]')), upd: st(q('[data-id="lookdirt"] [data-act="upd"]')),
            cam: st(q('[data-id="lookchek"] [data-act="phone-cam"]')), hold: st(q('[data-id="lookchek"] .card-more [data-act="hold"]')), del: st(q('[data-id="lookchek"] [data-act="del"]')) },
          strip: st(q('[data-id="lookhold"] .hold-strip')), errNext: !!(panel && panel.nextElementSibling && panel.nextElementSibling.matches('.err') && !panel.nextElementSibling.querySelector('.hold-strip')),
          contrast: { holdBtn: ratio(q('[data-id="lookchek"] .card-more [data-act="hold"]')), release: ratio(q('[data-id="lookhold"] [data-act="release"]')), badge: ratio(q('[data-id="lookhold"] .st.onhold')),
            header: ratio(q('[data-id="lookhold"] .who b')), sub: ratio(q('[data-id="lookhold"] .who span')), strip: ratio(q('[data-id="lookhold"] .hold-strip')), panel: ratio(panel && panel.querySelector('.hold-reason')) },
          waits: (q('[data-id="looksend"]') || {}).textContent || '',
        };
      });
      const at = scheme + ': ';
      const red = (m.holdBtn ? m.holdBtn.bg.match(/\d+/g) || [] : []).map(Number);
      if (!(red[0] > red[1] + 80 && red[0] > red[2] + 80)) fail(at + 'Hold box is not red: ' + (m.holdBtn && m.holdBtn.bg));
      if (!m.del || m.holdBtn && m.holdBtn.bg === m.del.bg) fail(at + 'Hold box looks like Delete box');
      if (!m.rel) fail(at + 'no Release hold button');
      else for (const [k, o] of Object.entries(m.others)) {
        if (!o) { fail(at + 'no ' + k + ' button to compare'); continue; }
        if (o.bg === m.rel.bg || o.border === m.rel.border) fail(`${at}Release looks like ${k} (${m.rel.bg}/${m.rel.border} vs ${o.bg}/${o.border})`);
      }
      if (!m.strip || m.strip.bg !== m.hold) fail(at + 'the strip is not the hold red: ' + (m.strip && m.strip.bg) + ' vs ' + m.hold);
      if (!m.errNext) fail(at + 'no error panel right under the hold panel, or it has a strip');
      for (const [k, v] of Object.entries(m.contrast)) if (!(v >= 4.5)) fail(`${at}contrast of ${k} ${v.toFixed(2)}`);
      if (!m.holdBtn || m.holdBtn.h < 48) fail(at + 'Hold box height ' + (m.holdBtn && m.holdBtn.h));
      if (!m.rel || m.rel.h < 48) fail(at + 'Release height ' + (m.rel && m.rel.h));
      if (!/Automatic send failed: No connection to the backend \(test\)\. This box waits; fix it and tap Send\./.test(m.waits.replace(/\s+/g, ' '))) fail(at + 'auto-send error text');
      // the reason sheet
      for (const width of [412, 360, 320]) {
        await T.t.page.setViewportSize({ width, height: width === 320 ? 400 : 915 });
        await H.openCard(T, 'lookchek');
        await T.t.page.click('[data-id="lookchek"] .card-more [data-act="hold"]');
        await T.t.page.waitForSelector('#holdPrompt:not([hidden])');
        await T.t.page.waitForTimeout(100);
        if (width === 412 && !(await T.t.ev("document.activeElement && document.activeElement.dataset.why === 'Damaged'"))) fail(at + 'Damaged is not focused');
        await T.t.page.click('#holdPrompt [data-why="Damaged"]');
        const s = await T.t.page.evaluate(() => {
          const rgb = x => (String(x).match(/[\d.]+/g) || []).map(Number).slice(0, 3);
          const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
          const e = document.querySelector('#holdPrompt [data-why="Damaged"]'), cs = getComputedStyle(e), a = lum(rgb(cs.color)), b = lum(rgb(cs.backgroundColor));
          const why = [...document.querySelectorAll('#holdPrompt [data-why]')].map(x => x.getBoundingClientRect());
          return { pressed: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), whyH: Math.min(...why.map(r => r.height)), rows: [why[0].top === why[1].top, why[1].top < why[2].top],
            btns: ['#hpCancel', '#hpGo'].map(x => document.querySelector(x).getBoundingClientRect().height), sw: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth };
        });
        if (s.pressed < 4.5) fail(`${at}${width}: pressed quick word contrast ${s.pressed.toFixed(2)}`);
        if (s.whyH < 48) fail(`${at}${width}: quick reasons ${s.whyH}px`);
        if (!s.rows[0] || !s.rows[1]) fail(`${at}${width}: quick reasons not two per row`);
        if (s.btns.some(h => h < 48)) fail(`${at}${width}: sheet buttons ${JSON.stringify(s.btns)}`);
        if (s.sw > s.vw) fail(`${at}${width}: the page scrolls sideways (${s.sw} > ${s.vw})`);
        await T.t.page.keyboard.press('Escape');
        if (!(await T.t.page.isHidden('#holdPrompt'))) fail(`${at}${width}: Escape did not close the sheet`);
      }
    }
    // copy: no "held"/"hold" outside the hold feature (the hold's own notice is part of it: dismissed first)
    await T.t.page.setViewportSize({ width: 412, height: 915 });
    await T.t.ev('notice(null), render(), 1');
    const words = await T.t.page.evaluate(() => {
      const skip = '.hold-panel, .chip.onhold, .st.onhold, #holdPrompt, [data-act="hold"], .day-chip.onhold, script, style';
      const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const p = n.parentElement; if (!p || p.closest(skip) || !p.getClientRects().length) continue;
        let t = n.textContent; if (p.id === 'dayStats') t = t.replace(/ · \d+ held$/, '');
        if (/\b(held|hold)\b/i.test(t)) out.push(t.trim().slice(0, 80));
      }
      for (const e of document.querySelectorAll('[aria-label],[placeholder],[title]')) for (const a of ['aria-label', 'placeholder', 'title']) { const v = e.getAttribute(a) || ''; if (/\b(held|hold)\b/i.test(v) && !e.closest(skip)) out.push(a + ': ' + v); }
      return out;
    });
    if (words.length) fail('"held"/"hold" outside the hold feature: ' + JSON.stringify(words));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
