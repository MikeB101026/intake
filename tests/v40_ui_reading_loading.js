// Owner, Dec 7 2026: "Need there to be a loading screen ... when Read again or when there is reading being done."
// A box being read shows a moving "Reading again… N s" panel on its card (where Looks good goes) with its old contents
// dimmed, a box waiting for its read (or for its photos from Drive) says so, and the bottom bar shows the read from
// anywhere. All of it goes when the read ends, also on a card whose field has focus (that card isn't drawn again). The
// live seconds never redraw the card, so a note being typed during a read keeps its keyboard.
const { G, G2, L, begin5, shot } = require('./lib_g5.js');
const NAME = 'v40_ui_reading_loading';
(async () => {
  const ctl = {};
  const t = await begin5(ctl);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  let release = () => {};
  const hold = () => { ctl.gate = { claude: new Promise(r => { release = () => { ctl.gate = null; r(); }; }) }; };
  const J = JSON.stringify;
  let step = 'setup';
  try {
    await t.ev(`S.autoSend = false, 1`);
    const card = id => t.page.locator(`[data-id="${id}"]`);
    const panelOf = id => card(id).locator('.card-actions > .reading-now');
    const opacity = id => card(id).locator('[data-field="contents"]').evaluate(el => +getComputedStyle(el).opacity);
    const seqOf = id => t.ev(`S.boxes.get(${J(id)}).seq`);
    const bar = () => t.page.locator('#barRead').innerText().catch(() => '');
    const allGone = async (label) => {
      if (await t.page.locator('.reading-now').count()) fail(`${label}: a reading panel stays`);
      if (await t.page.locator('.detail.is-reading').count()) fail(`${label}: contents stay dimmed`);
      if (!(await t.page.locator('#barRead').isHidden())) fail(`${label}: the bar strip stays`);
    };

    step = '(1)';
    // 1) the first read of a new box, started by Finish: "Reading…" (not again) on its card and in the bar
    hold();                                             // (so the box isn't read ahead while it is shot)
    await L.phonePhoto(t, 'L1'); await L.phonePhoto(t, 'A');
    await L.waitFor(t, '!(S.saving > 0) && S.boxes.get(S.current).photos.length === 2', 15000);
    const a = await t.ev('S.current');
    await t.page.click('#curFinish');
    await L.waitFor(t, `S.active.has(${J(a)})`, 10000);
    await G2.expand(t, a);
    await t.page.waitForTimeout(1300);
    const seqA = await seqOf(a);
    const p1 = await panelOf(a).innerText().catch(() => '');
    if (!/^READING…\s+\d+ s\b/.test(p1)) fail('(1) first read panel: ' + J(p1));
    if (!new RegExp(`^Reading box #${seqA}…\\s+\\d+ s`).test(await bar())) fail('(1) bar strip: ' + J(await bar()));
    release(); await t.page.waitForTimeout(300); await G.idle(t);
    await L.waitFor(t, `!S.active.size && !S.readQ.length`, 20000);
    await allGone('(1) after the first read');

    step = '(2)';
    // 2) Read again on A, and on B while A reads: panel, moving bar, dimmed contents; B waits; the bar shows both
    await shot(t, 'L2'); await shot(t, 'B');
    const b = await t.ev('S.current');
    await t.page.click('#curFinish'); await G.idle(t);
    await G2.expand(t, b);
    if (await opacity(a) !== 1) fail('contents dimmed before any read');
    hold();
    await t.page.click(`[data-id="${a}"] [data-act="reread"]`);
    await L.waitFor(t, `S.active.has(${J(a)})`, 10000);
    await t.page.click(`[data-id="${b}"] [data-act="reread"]`);
    await L.waitFor(t, `S.readQ.some(j => j.id === ${J(b)})`, 10000);
    await t.page.waitForTimeout(1300);
    const panel = panelOf(a);
    if (!(await panel.isVisible())) fail('(2) no visible reading panel on the card being read');
    else {
      const txt = await panel.innerText();
      if (!/^READING AGAIN…\s+\d+ s\b/.test(txt)) fail('(2) panel text: ' + J(txt));
      if (!/careful model · high effort/.test(txt)) fail('(2) panel does not say how it reads: ' + J(txt));
      if (await card(a).locator('.card-actions > *').first().evaluate(el => !el.classList.contains('reading-now'))) fail('(2) the panel is not first in the card actions');
      const lb = await panel.locator('.loadbar').evaluate(el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el, '::after'); return { h: r.height, w: r.width, anim: s.animationName }; });
      if (!(lb.h > 0 && lb.w > 0) || lb.anim === 'none') fail('(2) the moving bar: ' + J(lb));
      const x1 = await panel.locator('.loadbar').evaluate(el => getComputedStyle(el, '::after').left);
      await t.page.waitForTimeout(300);
      if (x1 === await panel.locator('.loadbar').evaluate(el => getComputedStyle(el, '::after').left)) fail('(2) the bar does not move');
      if (await panel.locator('[data-readsecs]').getAttribute('aria-hidden') !== 'true') fail('(2) the ticking seconds are read out');
    }
    if (!(await opacity(a) < 1)) fail('(2) the old contents are not dimmed during the read');
    if (await card(a).locator('[data-act="ok"], [data-act="send1"]').count()) fail('(2) Looks good or Send shows during the read');
    const wait = card(b).locator('.reading-now.waiting');
    const wt = await wait.innerText().catch(() => '');
    if (!(await wait.isVisible().catch(() => false)) || !new RegExp(`^WAITING TO READ — BOX #${seqA} FIRST…`).test(wt)) fail('(2) the waiting card says: ' + J(wt));
    if (await opacity(b) !== 1) fail('(2) the waiting card is dimmed as if reading');
    if (!(await t.page.locator('#barRead').isVisible()) || !new RegExp(`^Reading box #${seqA} · 1 waiting…\\s+\\d+ s`).test(await bar())) fail('(2) bar strip: ' + J(await bar()));
    if (await t.page.locator('#barReadSecs').getAttribute('aria-hidden') !== 'true') fail('(2) the strip seconds are read out');
    // another day on screen: the strip names the box with its day (numbers start again each day)
    await t.ev(`(S.day = dayBefore(TODAY()), render(), 1)`);
    if (!/^Reading box #\d+ of \d\d [A-Z]{3}/.test(await bar())) fail('(2) the strip on another day: ' + J(await bar()));
    await t.ev(`(S.day = TODAY(), render(), 1)`);

    step = '(3)';
    // 3) the seconds move without drawing the card again: a note typed now keeps its field and keyboard
    const s1 = await t.ev(`document.querySelector('[data-readsecs]').textContent`);
    await card(a).locator('[data-field="note"]').click();
    const before = await card(a).elementHandle();
    await t.page.waitForTimeout(2200);
    const s2 = await t.ev(`document.querySelector('[data-readsecs]').textContent`);
    if (s1 === s2 || !/^\d+ s$/.test(s2)) fail(`(3) the seconds did not move (${s1} -> ${s2})`);
    if (!(await t.ev(`document.activeElement && document.activeElement.dataset.field === 'note'`))) fail('(3) the note lost focus while the seconds ticked');
    if (!(await before.evaluate(el => el.isConnected))) fail('(3) the card was drawn again by the ticking seconds');

    step = '(4)';
    // 4) the reads end while A's note still has focus: A's panel and dimming go anyway, B's read then shows on B
    release(); await t.page.waitForTimeout(300);
    await L.waitFor(t, `!S.active.has(${J(a)})`, 20000);
    await t.page.waitForTimeout(1500);
    if (!(await t.ev(`document.activeElement && document.activeElement.dataset.field === 'note'`))) fail('(4) the note lost focus when the read ended');
    if (await panelOf(a).count()) fail('(4) the panel stays on the card being typed on after its read');
    if (await opacity(a) !== 1) fail('(4) the contents stay dimmed on the card being typed on');
    await G.idle(t);
    await L.waitFor(t, `!S.active.size && !S.readQ.length`, 20000);
    await t.page.waitForTimeout(1200);
    if (await panelOf(a).count() || await panelOf(b).count()) fail('(4) a panel stays after both reads');
    await t.ev(`document.activeElement && document.activeElement.blur(), 1`);
    await t.page.waitForTimeout(200);
    await allGone('(4) after the reads');

    step = '(5)';
    // 5) a read that starts while a field of that card has focus shows its panel on the card as it is
    await card(a).locator('[data-field="note"]').click();
    hold();
    await t.ev(`queueRead(${J(a)}, { effort: 'high', careful: true, waiting: true }), 1`);
    await L.waitFor(t, `S.active.has(${J(a)})`, 10000);
    await t.page.waitForTimeout(1300);
    if (!(await panelOf(a).isVisible().catch(() => false))) fail('(5) no panel when the read starts on a card being typed on');
    if (!(await opacity(a) < 1)) fail('(5) no dimming when the read starts on a card being typed on');
    release(); await t.page.waitForTimeout(300); await G.idle(t);
    await L.waitFor(t, `!S.active.size && !S.readQ.length`, 20000);
    await t.page.waitForTimeout(1200);
    await t.ev(`document.activeElement && document.activeElement.blur(), 1`);
    await t.page.waitForTimeout(200);
    await allGone('(5) after the read');

    step = '(6)';
    // 6) another phone's box whose photos are still coming from Drive (picsWait): its card and the bar say so
    await t.ev(`(picsWait.set(${J(b)}, {}), render(), 1)`);
    const pw = await panelOf(b).innerText().catch(() => '');
    if (!/^LOADING ITS PHOTOS FROM DRIVE, THEN READING…/.test(pw)) fail('(6) photos loading panel: ' + J(pw));
    if (!new RegExp(`^Loading the photos of box #${await seqOf(b)} from Drive, then reading…`).test(await bar())) fail('(6) photos loading strip: ' + J(await bar()));
    await t.ev(`(picsWait.delete(${J(b)}), render(), 1)`);
    await allGone('(6) after the photos');

    if (G.pageErrors(t).length) fail('page errors ' + J(G.pageErrors(t)));
  } catch (e) { fail(`exception in ${step}: ` + String(e.stack).split('\n').slice(0, 4).join(' | ')); }
  finally { release(); await t.close(); }
  L.report(NAME, ok, why);
})();
