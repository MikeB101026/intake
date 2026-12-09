// QUICK CAM's label check (owner, Dec 9 2026): while the worker is still at the box, the read ahead's answer for its label
// shows at the camera's top. Against Code.gs, the fake Claude of lib_g1 (every camera frame sorted as a label here).
// (a) The label read is on its way: "Checking the label…", and the shutter still shoots. (b) It answers with no tracking:
// "Label hard to read — shoot closer" (its high re-read, no better, leaves it so). (c) A closer shot (a new label photo)
// whose read is sure: "Label …1234 ✓". (d) NEXT BOX: the new box has no label yet, so nothing shows.
'use strict';
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_stuck_cam_label';
(async () => {
  let ok = true, why = '', T, open1;
  const fail = m => { ok = false; why += m + '; '; };
  const lbl = () => T.t.ev(`JSON.stringify((e => ({ t: e.hidden ? '' : e.textContent, cls: e.className }))(document.querySelector('#camLbl') || { hidden: true, className: 'none' }))`).then(JSON.parse);
  try {
    T = await I.open();
    T.ctl.classifyAs = { '?': 'label' };
    let mode = 'gate'; const gate = new Promise(r => { open1 = r; });
    const good = { customer: 'JOHN SMITH', tracking: 'TBA999999991234', weight_printed: '4', weight_unit: 'lb', shipper: 'AMAZON', invoice: false, label_photo: 1, label_box: null, paperwork_items: [], carton_items: [], note_items: [], flags: [], badges: [] };
    T.ctl.hook = async (op, body) => {
      if (op !== 'claude') return;
      const p = String(body.prompt || ''), label = /^Read (this photo|these \d+ photos) of the OUTSIDE/.test(p), check = p.startsWith('This is a shipping label or a bill of lading');
      if (!label && !check) return;
      if (mode === 'gate') await gate;
      if (mode === 'good') return { text: JSON.stringify(label ? good : { tracking: good.tracking, weight_printed: '4', weight_unit: 'lb', sure: true }) };
    };
    await T.t.page.click('#camBtn');
    await L.waitFor(T.t, 'CAM.stream && document.querySelector("#video").videoWidth > 0 && document.querySelector("#camMsg").hidden', 10000);
    await T.t.page.waitForTimeout(300);
    // (a)
    await T.t.page.click('#shutter');
    await L.waitFor(T.t, 'S.current && S.boxes.get(S.current).photos.some(id => (S.photos.get(id) || {}).kind === "label")', 15000);
    await T.t.page.waitForTimeout(300);
    const a = await lbl();
    if (a.t !== 'Checking the label…') fail('(a) ' + JSON.stringify(a));
    if (await T.t.ev('document.querySelector("#shutter").disabled')) fail('(a) the shutter is off while the label reads');
    // (b)
    mode = 'bad'; open1();
    await L.waitFor(T.t, 'document.querySelector("#camLbl").textContent !== "Checking the label…"', 15000).catch(() => {});
    await T.t.page.waitForTimeout(1500);
    const b = await lbl();
    if (b.t !== 'Label hard to read — shoot closer' || !/\bbad\b/.test(b.cls)) fail('(b) ' + JSON.stringify(b));
    // (c)
    mode = 'good';
    const n = await T.t.ev('S.boxes.get(S.current).photos.length');
    await T.t.page.click('#shutter');
    await L.waitFor(T.t, `S.boxes.get(S.current).photos.length > ${n} && S.boxes.get(S.current).photos.every(id => (S.photos.get(id) || {}).kind)`, 15000);
    await L.waitFor(T.t, 'document.querySelector("#camLbl").textContent.endsWith("✓")', 15000).catch(() => {});
    const c = await lbl();
    if (c.t !== 'Label …1234 ✓' || !/\bok\b/.test(c.cls)) fail('(c) ' + JSON.stringify(c));
    // (d)
    await T.t.page.click('#newBoxBtn');
    await L.waitFor(T.t, '!S.current', 10000).catch(() => {});
    await T.t.page.waitForTimeout(500);
    const d = await lbl();
    if (d.t) fail('(d) after NEXT BOX: ' + JSON.stringify(d));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { if (open1) open1(); if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
