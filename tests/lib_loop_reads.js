// Helper for the v40_loop_* reads tests (copied from redlib_reads.js) (not a test itself): the real app (h.js) on the real backend/Code.gs with box codes
// (lib_g6, through lib_ids.open), with a fake Claude the test steers per request. Every Claude request that arrives is
// kept (R.calls: kind, photo shapes, effort, careful, fast, waiting, the prompt), so a test can count what was paid for.
//   ai.item[shape]            → that photo's own reading ({items, slip, invoice, flags}); default: lib_g1's item name
//   ai.merge(arr, shapes, body) → the merge call's answer ({contents, flags}); arr = the per-photo readings it was sent
//   ai.main(shapes, body)     → a full read's answer (Read again); default: lib_g1's
//   ai.hook(kind, shapes, body) → awaited first for every Claude request; a value other than undefined is the backend's reply
//   ai.net(op, body)          → awaited first for EVERY request (sheet ones too); 'ABORT': it never arrives (no signal)
'use strict';
const I = require('./lib_ids.js');
const { G, L, G2 } = I;
const crypto = require('crypto');
const noteOf = body => { const m = String(body.prompt || '').match(/The operator's note[^"]*"([^"]*)"/); return m ? m[1] : ''; };
// → { T, t, ctl, calls, ai }. v: 11 (box codes) | '11off' | 10 — as lib_ids.open.
async function open(ai = {}, opts = {}) {
  const calls = [];
  const T = await I.open(opts);
  T.ctl.hook = async (kind, shapes, body) => {
    if (!Array.isArray(shapes)) {                             // (the harness's own hook call for every request: kind = the op, shapes = its body)
      if (ai.net) { const r = await ai.net(kind, shapes); if (r !== undefined) return r; }   // 'ABORT': the request never arrives (no signal)
      return undefined;
    }
    const rec = { kind, shapes, effort: body.effort, careful: !!body.careful, fast: !!body.fast, waiting: !!body.waiting, note: noteOf(body), at: Date.now(),
      key: crypto.createHash('sha1').update(JSON.stringify([body.prompt, body.images, body.effort, !!body.careful, !!body.fast])).digest('hex').slice(0, 12) };
    calls.push(rec);
    if (ai.hook) { const r = await ai.hook(kind, shapes, body); if (r !== undefined) return r; }
    if (kind === 'item' && ai.item && ai.item[shapes[0]] !== undefined) { await L.sleep(60); return { text: JSON.stringify(ai.item[shapes[0]]) }; }
    if (kind === 'merge' && ai.merge) {
      let arr = []; try { arr = JSON.parse(String(body.prompt).split('\n')[1]); } catch (e) {}
      const out = await ai.merge(arr, shapes, body);
      if (out !== undefined) { await L.sleep(60); return { text: JSON.stringify(out) }; }
    }
    if (kind === 'main' && ai.main) { const out = await ai.main(shapes, body); if (out !== undefined) { await L.sleep(60); return { text: JSON.stringify(out) }; } }
    return undefined;
  };
  await T.t.ev('S.autoSend = false, 1');                     // off, also in this page (lib_ids.open: for later starts) — autoSendOn turns it on
  return { T, t: T.t, ctl: T.ctl, calls, ai };
}
// PHONE CAMERA: one photo into the box in progress, stored and sorted before it returns.
async function shot(t, shape) {
  await L.phonePhoto(t, shape);
  await L.waitFor(t, '!S.sortP.size && !(S.saving > 0)', 15000);
  await t.page.waitForTimeout(150);
}
// The operator shoots a box (shapes in order) and taps "Finish this box"; → its id, once nothing reads any more.
async function shootBox(t, shapes, { finish = true } = {}) {
  for (const s of shapes) await shot(t, s);
  const id = await t.ev('S.current');
  if (finish) { await t.page.click('#curFinish'); await t.page.waitForTimeout(200); await G.idle(t, 40000); }
  return id;
}
// What the operator sees on the box's opened card, and what the app holds for it.
const box = (t, id) => t.ev(`JSON.stringify((b => b && { view: viewStatus(b), status: b.status, contents: b.row.contents, customer: b.row.customer, tracking: b.row.tracking, weight: b.row.weight, invoice: !!b.row.invoice,
  flags: b.flags || [], reasons: reasons(b), sheetRow: b.sheetRow || 0, readError: b.readError || '', note: b.note || '', ok: !!b.ok, edited: b.edited || {},
  photos: b.photos.map(pid => (S.photos.get(pid) || {}).kind || '?'), proof: (b.proof || []).map(c => ({ line: c.line, n: (c.photos || []).map(pid => b.photos.indexOf(pid) + 1) })) })(S.boxes.get(${JSON.stringify(id)})))`).then(JSON.parse);
const cardText = (t, id) => I.cardText(t, id);
// The opened card's contents block: each line with the box's photo numbers drawn beside it, and the photos drawn on no line.
const drawn = (t, id) => t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), JSON.stringify((card => { const b = S.boxes.get(${JSON.stringify(id)}); if (!card) return null;
  const n = el => b.photos.indexOf(el.dataset.photo) + 1;
  const lines = [...card.querySelectorAll('.lines .line')].map(l => ({ text: (l.querySelector('span') || {}).firstChild ? l.querySelector('span').firstChild.textContent.trim() : '', photos: [...l.querySelectorAll('[data-photo]')].map(n) }));
  const onLine = new Set(lines.flatMap(l => l.photos));
  const inside = b.photos.map((pid, i) => ({ i: i + 1, kind: (S.photos.get(pid) || {}).kind })).filter(x => x.kind !== 'label').map(x => x.i);
  return { lines, loose: inside.filter(i => !onLine.has(i)) }; })(document.querySelector('[data-id="${id}"]'))))`).then(JSON.parse);
// The sheet's box rows (A–G) as they are now.
const sheetRows = T => T.sh.findRows(r => String(r[0] || '').trim()).map(n => ({ row: n, cells: T.sh.row(n).slice(0, 7) }));
const pageErrors = t => G.pageErrors(t);
// The card says in words that a photo gave nothing ("nothing read: retake it or type it in").
const NOTHING_READ = /nothing\s+(was\s+|could\s+be\s+)?read|retake/i;
// Auto-send on, as on the floor (lib_ids.open turns it off), with the watch list loaded (nothing goes in before it is).
async function autoSendOn(t) { await G.setLs(t, { autoSend: '1' }); await t.ev('S.autoSend = true, 1'); await L.waitFor(t, 'Array.isArray(S.watch)', 10000); }
// Long enough for a box that reads Ready to go into the sheet by itself.
async function settle(t, ms = 1500) { await t.page.waitForTimeout(ms); await G.idle(t, 40000); }
module.exports = { I, G, L, G2, open, shot, shootBox, box, cardText, drawn, sheetRows, pageErrors, noteOf, NOTHING_READ, autoSendOn, settle, report: L.report };
