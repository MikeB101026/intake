// The card's Phone camera uses the native capture input and finishes the selected card's shot.
const assert = require('node:assert/strict');
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_ui_card_phone_camera';

(async () => {
  let T, failure;
  try {
    T = await I.open();
    const { t, sh, be } = T, sent = 'sentcam01', ready = 'readycam1';
    const sentRows = await I.sendBoxes(T, [{ id: sent, row: { customer: 'JOHN SMITH', tracking: 'TBA111111111118' } }]);
    await I.settle(T);
    const row = sentRows[sent], oldLinks = I.linksAt(sh, row), oldCells = sh.row(row);
    assert.ok(row && sh.id(row) && oldLinks.length === 2, 'setup: a sent card with a code and two links');
    await G.seed(t, [G.readyBox({ id: ready, seq: 2, row: { customer: 'READY CARD', tracking: 'TBA222222222228' } })]);
    await L.phonePhoto(t, 'L3');
    await G.idle(t, 20000);
    const current = await t.ev('S.current');
    assert.ok(current && current !== ready && current !== sent, 'setup: another box in progress');
    const record = id => t.ev(`JSON.stringify(S.boxes.get(${JSON.stringify(id)}))`);
    let originalCurrent = await record(current);
    const card = id => t.page.locator(`[data-id="${id}"]`);
    const phone = id => card(id).getByRole('button', { name: 'Phone camera', exact: true });
    const input = t.page.locator('#nativeCam');
    const open = async id => {
      await I.cardText(t, id);
      assert.equal(await phone(id).count(), 1, 'the card has its own Phone camera button');
      const [chooser] = await Promise.all([t.page.waitForEvent('filechooser'), phone(id).click()]);
      assert.equal(await chooser.element().getAttribute('id'), 'nativeCam');
      assert.equal(await chooser.element().getAttribute('capture'), 'environment');
    };
    const deliver = async (id, shape) => {
      await open(id);
      await input.setInputFiles({ name: shape + '.jpg', mimeType: 'image/jpeg', buffer: await L.jpeg(t.page, shape) });
      await L.waitFor(t, `S.boxes.get(${JSON.stringify(id)}).photos.length === 3`, 10000);
      await G.idle(t, 20000);
    };
    const intactCurrent = async () => {
      assert.equal(await t.ev('S.current'), current);
      assert.equal(await record(current), originalCurrent, 'the box in progress keeps its original photos, note and state');
    };
    await t.ev(`(() => { window.cardReads = []; const run = readBox; readBox = (id, opts) => { window.cardReads.push({ id, waiting: opts.waiting }); return run(id, opts); }; return 1; })()`);

    await deliver(ready, 'B');
    let b = JSON.parse(await record(ready));
    assert.ok(!b.sheetRow && b.row.contents.includes('BRAVO SOCK'), 'the unsent card was sorted and read with the new shot');
    assert.ok(b.proof.some(c => c.photos.includes(b.photos[2])), 'the unsent card proof cites its new photo');
    await intactCurrent();

    const mark = I.mark(T);
    await deliver(sent, 'C');
    b = JSON.parse(await record(sent));
    assert.ok(b.photosLinked && b.row.contents.includes('CHARLIE LAMP'), 'the sent card linked and read its new shot');
    const links = I.linksAt(sh, row), writes = I.writes(T, mark);
    assert.equal(links.length, 3);
    assert.deepEqual(links.slice(0, 2), oldLinks, 'the two prior links stay on the sent row');
    assert.deepEqual(sh.row(row), oldCells, 'a camera read leaves sheet fields for an explicit Update');
    assert.deepEqual(writes.map(w => [w.op, w.stamp, w.photos?.length]), [['photosId', sh.id(row), 1]]);
    assert.deepEqual(await t.ev('window.cardReads'), [{ id: ready, waiting: true }, { id: sent, waiting: true }]);
    await intactCurrent();

    const beforeCancel = await record(ready), beforeCalls = I.mark(T);
    await open(ready);
    await input.dispatchEvent('cancel', { bubbles: true });
    await G.idle(t, 20000);
    assert.equal(await record(ready), beforeCancel);
    assert.equal(I.writes(T, beforeCalls).length, 0, 'Cancel makes no sheet write');
    assert.equal(await t.ev('window.cardReads.length'), 2, 'Cancel starts no read');
    assert.deepEqual(await t.ev('shotsOut()'), [], 'Cancel leaves no lost-shot entry');
    await intactCurrent();

    // The existing bottom PHONE CAMERA still routes to the box in progress after the card picker is cancelled.
    await Promise.all([t.page.waitForEvent('filechooser'), t.page.locator('#phoneCamBtn').click()]);
    await input.setInputFiles({ name: 'D.jpg', mimeType: 'image/jpeg', buffer: await L.jpeg(t.page, 'D') });
    await L.waitFor(t, `S.boxes.get(${JSON.stringify(current)}).photos.length === 2`, 10000);
    await G.idle(t, 20000);
    assert.equal(await record(ready), beforeCancel);
    originalCurrent = await record(current);

    await t.page.setViewportSize({ width: 320, height: 568 });
    const layout = await card(ready).locator('.card-actions').evaluate(actions => {
      const width = document.documentElement.clientWidth;
      const boxes = [...actions.querySelectorAll('button')].map(button => {
        const rect = button.getBoundingClientRect();
        return { name: button.textContent.trim(), left: rect.left, right: rect.right, top: rect.top, height: rect.height,
          fits: button.scrollWidth <= button.clientWidth + 1 };
      });
      return { width, scroll: document.documentElement.scrollWidth, boxes };
    });
    // Owner, Dec 7 2026 (morning): swap the two cameras: Phone camera goes with Print label, + Camera goes in the MORE
    // row right after No (TOTAL).
    const names = await card(ready).locator('.card-more .row-actions button').evaluateAll(bs => bs.map(b => b.dataset.act));
    assert.equal(names[names.indexOf('totals') + 1], 'cam', `+ Camera follows No (TOTAL) in MORE: ${names}`);
    assert.ok(!names.includes('phone-cam'), `Phone camera is not in MORE too: ${names}`);
    assert.deepEqual(await card(ready).locator('.card-pair button').evaluateAll(bs => bs.map(b => b.dataset.act)), ['phone-cam', 'print']);
    assert.ok(layout.boxes.find(b => b.name === '+ Camera') && layout.boxes.find(b => b.name === 'Phone camera'), 'both camera buttons are on the card');
    for (const b of layout.boxes) assert.ok(b.left >= 0 && b.right <= layout.width + 1 && b.height >= 44 && b.fits, JSON.stringify(b));
    assert.equal(layout.scroll, layout.width, 'the cards fit at 320 px without sideways scroll');
    await t.ev('(S.ready = false, render(), 1)');
    assert.ok(await phone(ready).isDisabled(), 'the card camera is disabled while loading');
    assert.ok(await card(ready).getByRole('button', { name: '+ Camera', exact: true }).isDisabled());
    await t.ev('(S.ready = true, render(), 1)');

    await open(ready);
    await input.setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') });
    await L.waitFor(t, '/camera photo was NOT saved/.test(document.querySelector("#notice").textContent)', 10000);
    assert.equal(await record(ready), beforeCancel, 'a decode failure leaves the card intact');
    assert.deepEqual(await t.ev('shotsOut()'), [], 'a reported failure is cleared from the loss journal');
    await intactCurrent();

    // Reloading with the phone camera open names the selected card and leaves the in-progress box alone.
    await open(ready);
    await G.reload(t);
    b = JSON.parse(await record(ready));
    assert.equal(b.lostShots, 1);
    assert.match(await G.noticeText(t), new RegExp(`box #${b.seq}.*NOT saved`, 'i'));
    await intactCurrent();
    assert.deepEqual(be.violations, []);
    assert.deepEqual(G.pageErrors(t), []);
  } catch (e) { failure = e.stack || e.message; }
  finally { if (T) await T.t.close(); }
  I.report(NAME, !failure, failure);
})();
