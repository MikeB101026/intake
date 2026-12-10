// Review of b08cb8a (Dec 8 2026): yesterday's box is not in the sheet (it waits on Check); today's box is in the sheet but
// Drive keeps refusing its photos. The grey note about yesterday comes before "Save photos" (photos go again by
// themselves; R28: v38 showed "Save photos for 1 row" while a box of another day wasn't in the sheet). b08cb8a showed
// "Save photos for 1 row" and hid the note for as long as the photos failed.
const I = require('./lib_ids.js'), H = require('./lib_hold.js'), { G } = I;
const NAME = 'v40_bar_note_before_photos';
const box = (id, seq, o = {}) => G.readyBox(Object.assign({ id, seq }, o, { row: Object.assign({ customer: 'CUSTOMER ' + seq, tracking: '1Z00000000000020' + String(seq).padStart(2, '0'), weight: '4', shipper: 'UPS', contents: 'ALPHA SHOE (1 TOTAL)' }, o.row || {}) }));
(async () => {
  let ok = true, why = '', T;
  const fail = m => { ok = false; why += m + '; '; };
  try {
    T = await I.open();
    const YD = G.daysAgo(1), TD = G.today();
    T.ctl.hook = async op => { if (op === 'photosId') return { error: 'Drive storage is full' }; };
    await G.seed(T.t, [box('checky01', 3, { day: YD, ok: false, row: { weight: '' } }), box('todaysnt', 1, { day: TD })]);
    await H.idle(T);
    await T.t.ev(`planSend([S.boxes.get('todaysnt')]).then(() => 1)`);
    await I.L.waitFor(T.t, `!!S.boxes.get('todaysnt').sheetRow && unlinked().some(b => b.id === 'todaysnt')`, 30000);
    await H.idle(T, 60000);
    const b = JSON.parse(await T.t.ev(`JSON.stringify({ text: document.querySelector('#sendBtn').textContent.trim(), mode: document.querySelector('#sendBtn').dataset.mode, note: document.querySelector('#sendBtn').classList.contains('note'), u: unlinked().map(b => b.id), day: S.day })`));
    if (b.day !== TD || !b.u.includes('todaysnt')) throw new Error('setup: ' + JSON.stringify(b));
    if (b.mode !== '' || !b.note || !/^1 box of .+ not in the sheet$/.test(b.text)) fail('the bar: ' + JSON.stringify(b));
    if (G.pageErrors(T.t).length) fail('page errors ' + JSON.stringify(G.pageErrors(T.t)));
  } catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
  finally { if (T) await T.t.close(); }
  I.report(NAME, ok, why);
})();
