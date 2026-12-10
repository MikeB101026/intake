// Review, Dec 8 2026 (the flag keeps red messages): printing must not fill it.
// (a) "Only some labels for ACME went to the printer … Tap the same Print again" leaves the flag once ACME's print fully
//     goes; a "didn't go to the printer" message names its customer and leaves once that box's print goes (another
//     box's stays).
// (b) The label printer on the laptop not running: ONE red message, "Label printer on the laptop isn't running: labels for
//     SMITH, JONES are waiting — they print as soon as it starts.", said again in place as more wait (SMITH once), gone as
//     soon as a label's answer says the printer is running. Automatic prints never open a folded flag (also when one fails).
// Before: one red message per label ("Label for SMITH is waiting — …"), each opening the flag, kept until its ✕.
const { start } = require('./h.js');
const L = require('./lib_g1.js');
const NAME = 'v40_platform_print_flag';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const ctl = { bodies: [], failOnce: new Set(), failAll: '', online: true };
  const backend = async (op, body) => {
    if (op !== 'printAdd') return null;
    await sleep(40);
    if (ctl.failAll) return { error: ctl.failAll };
    if (ctl.failOnce.has(body.name + '|' + body.piece)) { ctl.failOnce.delete(body.name + '|' + body.piece); return { error: 'The backend is busy. Try again in a moment.' }; }
    ctl.bodies.push({ name: body.name, piece: body.piece, copies: body.copies });
    return { ok: true, id: 'j' + ctl.bodies.length, waiting: 1, max: 200, printerOnline: ctl.online };
  };
  const t = await start({ repo: process.env.REPO || require('path').resolve(__dirname, '..'), backend });
  const kept = () => t.ev('FLAG.errs.map(e => e.msg)');
  const folded = () => t.ev(`document.querySelector('#flagToggle').getAttribute('aria-expanded') === 'false'`);
  const print = (id, auto, n, numbered) => t.ev(`printLabel(S.boxes.get(${JSON.stringify(id)}), ${auto}, ${n}, ${!!numbered}).then(() => 1)`);
  try {
    await page_ready();
    // (a) a set that only partly went, then the same Print again: its message goes
    ctl.failOnce.add('ACME|3 / 6');
    await print('pfacme', false, 6, true);
    if (!(await kept()).some(m => /^Only some labels for ACME/.test(m))) throw new Error('setup: no "Only some labels": ' + JSON.stringify(await kept()));
    await print('pfacme', false, 6, true);
    if (ctl.bodies.filter(b => b.name === 'ACME').length !== 6) throw new Error('setup: ACME\'s set did not all go: ' + JSON.stringify(ctl.bodies));
    if ((await kept()).some(m => /Only some labels for ACME/.test(m))) fail('(a) ACME\'s print went and the flag still says only some went: ' + JSON.stringify(await kept()));
    // nothing goes: each box its own message; BETA's print then goes, so BETA's leaves and DELTA's stays
    ctl.failAll = 'The backend is busy. Try again in a moment.';
    await print('pfbeta', false, 1); await print('pfdelta', false, 2);
    ctl.failAll = '';
    await print('pfbeta', false, 1);
    const dg = (await kept()).filter(m => /didn’t go to the printer/.test(m));
    if (dg.length !== 1 || !/^Labels for DELTA didn’t go to the printer: The backend is busy/.test(dg[0])) fail('(a) after BETA\'s print went: ' + JSON.stringify(dg));

    // (b) the printer not running, the flag folded: three automatic prints (SMITH, JONES, SMITH) → one message, still folded
    await t.ev(`(FLAG.shut = false, drawFlag(), 1)`);
    await t.page.click('#flagToggle');
    if (!(await folded())) throw new Error('setup: the flag did not fold');
    const n0 = (await kept()).length;
    ctl.online = false;
    await print('pfsmith', true, 1); await print('pfjones', true, 2); await print('pfsmith2', true, 1);
    const off = (await kept()).filter(m => /isn’t running/.test(m));
    if (off.length !== 1 || off[0] !== 'Label printer on the laptop isn’t running: labels for SMITH, JONES are waiting — they print as soon as it starts.') fail('(b) printer not running: ' + JSON.stringify(off));
    if ((await kept()).length !== n0 + 1) fail('(b) the printer not running took ' + ((await kept()).length - n0) + ' places in the flag;');
    if (!(await folded())) fail('(b) an automatic print opened the folded flag;');
    // an automatic print that fails: kept, still folded
    ctl.failAll = 'No connection to the backend. Check your signal and try again.';
    await print('pfjones', true, 1);
    ctl.failAll = '';
    if (!(await kept()).some(m => /^Label for JONES didn’t go to the printer/.test(m))) fail('(b) the failed automatic print is not kept: ' + JSON.stringify(await kept()));
    if (!(await folded())) fail('(b) a failed automatic print opened the folded flag;');
    // the printer runs again: the next label's answer says so, and the message goes
    ctl.online = true;
    await print('pfsmith', true, 1);
    if ((await kept()).some(m => /isn’t running/.test(m))) fail('(b) the printer runs again and the flag still says it isn\'t: ' + JSON.stringify(await kept()));
    const errs = t.errs.filter(e => !/Failed to load resource|net::ERR_FAILED/.test(e));
    if (errs.length) fail('page errors: ' + errs.join(' | '));
  } catch (e) { fail('exception: ' + (e && e.stack || e)); }
  finally { await t.close(); }
  L.report(NAME, ok, why);

  async function page_ready() {
    await t.page.route('https://script.google.com/**', r => r.abort());
    await t.page.setViewportSize({ width: 360, height: 740 });
    await L.waitFor(t, 'S.ready', 15000);
    await t.ev(`(() => {
      S.boxes.clear(); S.photos.clear(); S.readQ = []; S.current = null; S.watch = [];
      S.active.clear(); S.sending.clear(); S.autoSend = false; S.autoPrint = false; S.busy = false;
      ${JSON.stringify([['pfacme', 'ACME'], ['pfbeta', 'BETA'], ['pfdelta', 'DELTA'], ['pfsmith', 'SMITH'], ['pfjones', 'JONES'], ['pfsmith2', 'SMITH']])}.forEach(([id, c], i) => S.boxes.set(id, { id, seq: i + 1, day: TODAY(), createdAt: Date.now(), status: 'read', ok: true,
        imported: false, noTotals: false, row: { customer: c, tracking: 'TRK555123' + i, pieces: 1, weight: '1', shipper: 'UPS', invoice: false, contents: 'WIDGET (2 TOTAL)' },
        note: '', photos: [], proof: [{ line: 'WIDGET (2 TOTAL)', photos: [] }], flags: [], badges: [], edited: {}, sheetRow: null }));
      FLAG.errs = []; notice(null); render(); return 1;
    })()`);
  }
})();
