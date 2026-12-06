// Paid twice with identical inputs, no Read again: the operator saves a note on a card ("FRAGILE"), then adds to it a
// moment later ("FRAGILE GLASS") while the read for the first note still waits on its label reading (a real label read
// takes a few seconds; here 3 s). That read's combining call (merge) does not take the note the read started with: it
// takes the box's note as it is NOW (readAhead builds MERGE_PROMPT from the live b0.note). So it goes out with
// "FRAGILE GLASS" — and because the note changed during the read, the box is read again (pump), whose merge is the
// very same request: same per-photo readings, same images, same note. Paid twice, the second answer can only repeat it.
// Expected (paid-call rule of the reads: no two paid requests with identical inputs for one box unless the operator
// tapped Read again; noteReadOn's own comment: "Asking again would pay for it twice"): every Claude request for this
// box after the notes goes out once; the box ends Ready with the second note.
const R = require('./lib_loop_reads.js');
const { L, G } = R;
const NAME = 'v40_loop_note_amend_twice';
(async () => {
  let slow = false;
  const ai = { hook: async (kind) => { if (slow && kind === 'label') await L.sleep(3000); } };
  const { T, t, calls } = await R.open(ai);
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const lab = c => c.kind + ':' + c.shapes.join('+') + (c.note ? ` (note "${c.note}")` : '');
  try {
    await t.ev('S.autoSend = false, 1');
    const id = await R.shootBox(t, ['L2', 'C', 'D']);
    await R.settle(t, 300);
    if ((await R.box(t, id)).view !== 'ready') throw new Error('setup: the box did not read Ready: ' + JSON.stringify(await R.box(t, id)));
    slow = true;
    const n = calls.length;
    const typeNote = async text => {
      await t.ev(`(S.expanded.add(${JSON.stringify(id)}), render(), 1)`);
      const sel = `[data-id="${id}"] [data-field="note"]`;
      await t.page.fill(sel, text); await t.page.press(sel, 'Tab');
    };
    await typeNote('FRAGILE');
    await t.page.waitForTimeout(1500);                 // the label reading for "FRAGILE" is still out
    await typeNote('FRAGILE GLASS');
    await t.page.waitForTimeout(500); await G.idle(t, 40000);
    const b = await R.box(t, id), post = calls.slice(n);
    if (b.view !== 'ready' || b.note !== 'FRAGILE GLASS') throw new Error('setup: the box did not end read with the second note: ' + JSON.stringify(b));
    const seen = new Map(); for (const c of post) seen.set(c.key, (seen.get(c.key) || []).concat(c));
    const twice = [...seen.values()].filter(x => x.length > 1);
    if (twice.length) fail(twice.map(x => `${lab(x[0])} went out ${x.length} times with identical inputs`).join(', ') + ` (no Read again was tapped); requests after the notes: ${post.map(lab).join(', ')}`);
    if (R.pageErrors(t).length) fail('page errors ' + JSON.stringify(R.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  R.report(NAME, ok, why);
})();
