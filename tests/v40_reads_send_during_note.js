// recheck-4 #6: "Send to sheet" tapped while the card's note is being read (the read started after a pause in typing, or
// as the tap blurs the note field) does not ask for a second read of the same note: the tap is kept and the box goes in
// once that one read is Ready. Before: planSend / send1 queued the box again while it was being read, so a second paid
// read of the same note ran first. (1) a real tap after the note's idle read began; (2) a tap that keeps the focus in
// the note (send1's pending-edit branch); (3) a tap right after typing, before any read began.
const { start } = require('./h.js');
const G = require('./lib_g2.js'), L = G.L;
const NAME = 'v40_reads_send_during_note';
(async () => {
  const ctl = { lat: { merge: 2500 } };
  const t = await start({ backend: G.makeBackend2(ctl) });
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  try {
    await t.page.waitForTimeout(500);
    await t.ev(`S.autoSend = false, 1`);
    await t.ev(`(() => { window.__reads = []; const o = readBox; readBox = (id, opts) => { window.__reads.push({ id, note: (S.boxes.get(id) || {}).note || '' }); return o(id, opts); }; return 1; })()`);
    const ids = [];
    for (const [lab, it] of [['L1', 'A'], ['L2', 'B'], ['L3', 'C']]) {
      await L.phonePhoto(t, lab); await L.phonePhoto(t, it);
      ids.push(await t.ev('S.current'));
      await t.page.click('#curFinish');
      await L.waitIdle(t);
    }
    const reads = id => t.ev(`window.__reads.filter(x => x.id === ${JSON.stringify(id)}).map(x => x.note)`);
    for (const id of ids) if ((await reads(id)).length !== 1) throw new Error('setup reads ' + JSON.stringify(await reads(id)));
    await t.ev('NOTE_IDLE_MS = 600, 1');
    const send = (id, how) => how === 'real' ? t.page.click(`[data-id="${id}"] [data-act="send1"]`)
      : t.ev(`document.querySelector('[data-id="${id}"] [data-act="send1"]').click(), 1`);
    const run = async (i, label, how, idleFirst) => {
      const id = ids[i], note = `${i + 1}0 OF THE GREEN`;
      await G.expand(t, id);
      await t.page.click(`[data-id="${id}"] [data-field="note"]`);
      await t.page.keyboard.type(note);
      if (idleFirst) await L.waitFor(t, `S.active.has(${JSON.stringify(id)})`, 10000);
      else await t.page.waitForTimeout(900);
      if (!(await t.ev(`!!document.querySelector('[data-id="${id}"] [data-act="send1"]')`))) throw new Error(label + ': no Send button on the card');
      await send(id, how);
      await t.page.waitForTimeout(300); await L.waitIdle(t); await t.page.waitForTimeout(400); await L.waitIdle(t);
      const r = await reads(id), b = (await L.boxes(t)).find(x => x.id === id);
      if (r.length !== 2) fail(`${label}: ${r.length - 1} reads after the note (expected 1): ${JSON.stringify(r)}`);
      if (b.readNote !== note) fail(`${label}: read note ${JSON.stringify(b.readNote)}`);
      if (!b.sheetRow) fail(`${label}: the tap was not kept (not sent): ${b.view}`);
    };
    await run(0, '(1) tap after the idle read began', 'real', true);
    await run(1, '(2) tap with the focus kept in the note', 'js', true);
    await run(2, '(3) tap right after typing', 'js', false);
    const errs = t.errs.filter(e => !/Failed to load resource/.test(e));
    if (errs.length) fail('page errors ' + JSON.stringify(errs));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  L.report(NAME, ok, why);
})();
