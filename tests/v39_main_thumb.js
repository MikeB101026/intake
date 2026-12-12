// The built page, on a fake phone with a camera. Check the effective tap areas, including
// the whole label when it switches a checkbox, in both hands and at both phone sizes.
'use strict';
const assert = require('node:assert/strict');
const R = require('./lib_loop_oldphones.js');

async function checkLayout(page, state, { scope = 'body', left = false, active = false, boxes = false } = {}) {
  const problems = await page.evaluate(({ scope, left, active, boxes }) => {
    const root = document.querySelector(scope), issues = [];
    const check = (ok, message) => { if (!ok) issues.push(message); };
    const visible = el => el && el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
    const inside = r => r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
    const hit = el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    };
    const main = (selector, mirrored = false) => {
      const el = root.querySelector(selector);
      if (!visible(el)) return issues.push(selector + ' missing');
      const r = el.getBoundingClientRect();
      check(r.height >= 72 && r.width >= (innerWidth - 56) / 2, selector + ' too small for a main action');
      check(inside(r) && hit(el) && r.top >= innerHeight * 2 / 3, selector + ' outside bottom third or covered');
      if (mirrored) check(left ? r.right <= innerWidth / 2 : r.left >= innerWidth / 2, selector + ' on wrong side');
    };
    check(document.documentElement.scrollWidth <= innerWidth && root.scrollWidth <= innerWidth, 'horizontal overflow');
    if (scope === 'body') {
      const bar = root.querySelector('.bar');
      check(getComputedStyle(bar).position === 'fixed' && bar.getBoundingClientRect().bottom === innerHeight, 'bar not fixed to bottom');
      for (const s of ['#gearBtn', '#daySel', 'label[for="pickAll"]', '#camBtn', ...(boxes ? ['#sendBtn'] : [])]) {
        const el = bar.querySelector(s);
        check(visible(el) && hit(el) && inside(el.getBoundingClientRect()), s + ' not reachable in bottom bar');
      }
      check(!bar.querySelector('#copyBtn'), 'Copy rows still next to Send');
      main('#camBtn', true);
      main((active ? '#curBar' : '.start') + ' label[for="nativeCam"]');
      if (boxes) main('#sendBtn');
      if (active) main('#curFinish');
    } else if (scope === '#cam') {
      const video = root.querySelector('video'), r = video.getBoundingClientRect();
      check(inside(r) && r.height > innerHeight / 3 && hit(video), 'preview missing, covered or off screen');
      main('#shutter', true);
      main('#newBoxBtn');
      main('#camDone');
    }

    // A scrollable card moves behind the dock, and settings move behind their sticky
    // header. Measure spacing within each layer, then check each target is reachable.
    function layer(el) {
      while (el !== root && !['fixed', 'sticky'].includes(getComputedStyle(el).position)) el = el.parentElement;
      return el;
    }
    const targets = [...root.querySelectorAll('button, input, select, textarea, a[href], [role="button"], label[for="nativeCam"], label[for="pickAll"], video')]
      .map(el => el.matches('[type="checkbox"]') ? el.closest('label') || el : el).filter(visible);
    const measured = [];
    for (const el of new Set(targets)) {
      const r = el.getBoundingClientRect(), group = layer(el);
      const name = el.id || el.dataset.act || el.htmlFor || el.className || el.tagName;
      check(r.width >= 48 && r.height >= 48, name + ' measures ' + r.width + '×' + r.height);
      for (const t of measured) {
        if (group !== t.group) continue;
        const gap = Math.max(r.top - t.r.bottom, t.r.top - r.bottom, r.left - t.r.right, t.r.left - r.right);
        check(gap >= 8, name + ' and ' + t.name + ' gap ' + gap);
      }
      measured.push({ name, r, group, el });
    }
    for (const { el, name } of measured) {
      if (el.disabled) continue;
      if (!hit(el)) el.scrollIntoView({ block: 'center', behavior: 'instant' });
      check(hit(el), name + ' unreachable even after scrolling');
    }
    return issues;
  }, { scope, left, active, boxes });
  assert.equal(problems.length, 0, page.viewportSize().width + 'px ' + state + ': ' + problems.join(', '));
}

async function run(width, height) {
  const W = R.world({ v: 10, v10file: 'backend-v39/Code.gs' });
  try {
    const P = await R.phone(W, { app: 'v39main', askPieces: true }), { page } = P.t;
    await page.route('https://script.google.com/**', r => r.abort());
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: width === 360 ? 'dark' : 'light' });
    await checkLayout(page, 'empty');
    const camera = page.locator('#camBtn');
    const resting = await camera.boundingBox();
    const contents = 'TEST MUG (2 TOTAL)';
    await R.seed(P, [R.ready({ id: 'demo', row: { customer: 'DEMO PARCEL', tracking: 'TBA000000000123', contents },
      proof: [{ line: contents, photos: ['demop1', 'demop2', 'demop3', 'demop4'] }], _shapes: ['L1', 'A', 'B', 'A', 'B'] })]);
    await page.click('.card-top');
    await page.waitForSelector('.line .thumb');
    assert.equal(await page.locator('.card-top:focus').count(), 1, 'card lost focus on expansion');
    await checkLayout(page, 'expanded box', { boxes: true });
    assert.deepEqual(await camera.boundingBox(), resting, 'camera moved when Send appeared');
    await page.locator('.line .thumb').first().click();
    await checkLayout(page, 'photo viewer', { scope: '#lb' });
    await page.click('#lbImg');
    assert.equal(await page.getAttribute('#lbImg', 'aria-pressed'), 'true');
    await page.click('#lbDel');
    await checkLayout(page, 'confirm removal', { scope: '#removePrompt' });
    await page.keyboard.press('Escape');
    assert(await page.isVisible('#lb'), 'cancel should return to the photo');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#lb', { state: 'hidden' });
    for (const left of [false, true]) {
      if (left) {
        await page.click('#gearBtn');
        await checkLayout(page, 'settings', { scope: '#settings' });
        await page.check('#setLeft');
        await page.click('#setClose');
        assert.equal(await page.locator('#gearBtn:focus').count(), 1, 'settings did not return focus');
        await P.reload();
        await checkLayout(page, 'left after reload', { left, boxes: true });
      }
      await page.click('#camBtn');
      await checkLayout(page, 'piece count', { scope: '#pcPrompt' });
      await page.click('#pcGo');
      await page.waitForFunction(() => document.querySelector('#video').videoWidth > 0 && !document.querySelector('#shutter').disabled);
      await checkLayout(page, 'camera', { scope: '#cam', left });
      const motion = await page.evaluate(() => ['#shutter', '#flash', '#camBtn'].some(s =>
        getComputedStyle(document.querySelector(s)).transitionDuration.split(',').some(t => parseFloat(t) > 0.001)));
      assert(!motion, 'transitions still active with reduced motion');
      if (left) {
        await page.click('#shutter');
        await P.t.ev('CAM.queue.then(() => 1)');
        await checkLayout(page, 'after capture', { scope: '#cam', left });
      }
      await page.click('#camClose');
      await page.waitForSelector('#cam', { state: 'hidden' });
    }
    await checkLayout(page, 'box in progress', { left: true, active: true, boxes: true });
    assert.deepEqual(R.pageErrors(P), []);
  } finally { await W.close(); }
}

(async () => {
  await run(390, 844);
  await run(360, 740);
})().then(() => R.report('v39_main_thumb', true), e => R.report('v39_main_thumb', false, e.stack));
