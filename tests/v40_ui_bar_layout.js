// LAYOUT-1 / LAYOUT-M2: the bottom bar at phone widths (320 px up). PHONE CAMERA sits beside Send on the same line, both
// at least 52 px tall; Copy rows stays on the bar (nothing the owner kept is hidden) and can be tapped; the bar's message
// ("✓ Sent …", "Updated …", the watch-list warning) never squeezes Send or PHONE CAMERA and is shown in full; nothing
// overlaps and the page never scrolls sideways; the page's bottom padding follows the bar's real height.
const assert = require('assert');
const { start } = require('./h.js');

const MSGS = ['', '✓ Sent #3, #4 → rows 120, 121', 'Updated 2 rows · 1 need checking'];
(async () => {
  const t = await start();
  const fails = [];
  const check = (c, m) => { if (!c) fails.push(m); };
  try {
    for (const width of [320, 360, 375, 412]) {
      let first = null;
      for (const msg of MSGS) for (const warn of [false, true]) {
        await t.page.setViewportSize({ width, height: 915 });
        await t.ev(`barMsg(${JSON.stringify(msg)}), document.querySelector('#watchMsg').hidden = ${!warn}, 1`);
        await t.page.waitForTimeout(80);
        const r = await t.page.evaluate(() => {
          const box = s => { const e = document.querySelector(s), b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom, shown: getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && b.width > 0 && b.height > 0, clipped: e.scrollWidth > e.clientWidth + 1 }; };
          const copy = box('#copyBtn'), hit = document.elementFromPoint(copy.x + copy.w / 2, copy.y + copy.h / 2);
          return { send: box('#sendBtn'), cam: box('#phoneCamBtn'), copy, msg: box('#barMsg'), warn: box('#watchMsg'), bar: box('.bar'),
            copyTappable: !!hit && (hit.id === 'copyBtn' || !!hit.closest('#copyBtn')), vw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth,
            gap: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-gap')), pageBottom: parseFloat(getComputedStyle(document.querySelector('.wrap')).paddingBottom) };
        });
        const at = `${width}px${msg ? ' with "' + msg + '"' : ''}${warn ? ' + watch warning' : ''}`;
        const overlap = (a, b) => a.shown && b.shown && a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
        check(r.send.y === r.cam.y && r.send.h === r.cam.h, `${at}: PHONE CAMERA not beside Send (send y ${r.send.y} h ${r.send.h}, camera y ${r.cam.y} h ${r.cam.h})`);
        check(r.cam.x >= r.send.r, `${at}: PHONE CAMERA does not follow Send`);
        check(r.send.h >= 52, `${at}: bottom actions ${r.send.h}px tall (52px+ wanted)`);
        check(r.send.w >= 0.4 * (r.bar.w - 20), `${at}: Send squeezed to ${Math.round(r.send.w)}px`);
        check(r.cam.r <= r.vw + 0.5 && r.send.x >= 0, `${at}: Send/PHONE CAMERA run off the screen`);
        check(r.copy.shown && r.copyTappable, `${at}: Copy rows hidden or covered`);
        check(r.copy.r <= r.vw + 0.5 && r.copy.b <= r.bar.b + 0.5, `${at}: Copy rows off the screen`);
        if (msg) check(r.msg.shown && !r.msg.clipped && r.msg.r <= r.vw + 0.5 && r.msg.b <= r.bar.b + 0.5, `${at}: bar message not shown in full`);
        if (warn) check(r.warn.shown && r.warn.r <= r.vw + 0.5 && r.warn.b <= r.bar.b + 0.5, `${at}: watch warning not shown in full`);
        for (const [a, b] of [['send', 'cam'], ['send', 'copy'], ['cam', 'copy'], ['send', 'msg'], ['cam', 'msg'], ['copy', 'msg'], ['send', 'warn'], ['cam', 'warn'], ['copy', 'warn'], ['msg', 'warn']])
          check(!overlap(r[a], r[b]), `${at}: ${a} overlaps ${b}`);
        check(r.sw <= r.vw, `${at}: page scrolls sideways (${r.sw} > ${r.vw})`);
        check(r.gap === Math.ceil(r.bar.h), `${at}: --bar-gap ${r.gap} is not the bar's height ${Math.ceil(r.bar.h)}`);
        check(r.pageBottom >= r.gap + 20, `${at}: the last card would hide under the bar`);
        // a message on the bar must not move or shrink Send / PHONE CAMERA
        if (!first) first = r;
        else check(Math.abs(r.send.w - first.send.w) < 1 && Math.abs(r.cam.w - first.cam.w) < 1 && Math.abs(r.send.h - first.send.h) < 1, `${at}: Send/PHONE CAMERA changed size (${Math.round(first.send.w)}→${Math.round(r.send.w)} wide)`);
      }
    }
    // SPEC-HOLD 3.8: the bar's "holds" mode at 320 px: its text is shown in full on the bar's first line, beside PHONE
    // CAMERA, and nothing scrolls sideways
    await t.page.setViewportSize({ width: 320, height: 915 });
    await t.ev(`(() => { barMsg(''); document.querySelector('#watchMsg').hidden = true;
      S.boxes.set('heldbar', { id: 'heldbar', seq: 1, day: TODAY(), createdAt: Date.now(), status: 'sent', ok: true, imported: true, noTotals: false, sheetRow: 120, sentCells: ['HELD BAR', '', '1', '1', 'UPS', 'NO INVOICE', 'ITEM'],
        row: { customer: 'HELD BAR', tracking: '', pieces: 1, weight: '1', shipper: 'UPS', invoice: false, contents: 'ITEM' }, note: '', photos: [], proof: [], flags: [], badges: [], edited: {},
        onHold: { k: 'k1test0001', why: ['Damaged'], txt: '', at: Date.now(), tap: Date.now(), by: 'this phone', also: [], due: 'hold', err: 'No connection', errAt: Date.now(), fails: 4 } });
      render(); return 1; })()`);
    await t.page.waitForTimeout(80);
    const hb = await t.page.evaluate(() => {
      const e = document.querySelector('#sendBtn'), c = document.querySelector('#phoneCamBtn'), b = e.getBoundingClientRect(), k = c.getBoundingClientRect();
      return { text: e.textContent.trim(), y: b.y, camY: k.y, r: k.right, clipped: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, sw: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth };
    });
    check(hb.text === '1 hold not in the sheet yet — tap to see', 'holds mode text: ' + hb.text);
    check(hb.y === hb.camY && hb.r <= hb.vw + 0.5 && !hb.clipped, `holds mode at 320px not on the bar's first line in full: ${JSON.stringify(hb)}`);
    check(hb.sw <= hb.vw, `holds mode at 320px: the page scrolls sideways (${hb.sw} > ${hb.vw})`);
    check(!t.errs.length, 'page errors ' + JSON.stringify(t.errs));
  } catch (e) { fails.push('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  console.log(fails.length ? 'FAIL v40_ui_bar_layout ' + fails.slice(0, 6).join('; ') : 'PASS v40_ui_bar_layout');
  process.exit(fails.length ? 1 : 0);
})();
