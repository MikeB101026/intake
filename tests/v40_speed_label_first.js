// SPEED print fix 1 (owner, Dec 9 2026): with auto-print on, the labels of a box that just went into the sheet go out
// BEFORE the next automatic send starts, so they never wait behind it. A box of 6 pieces makes 6 numbered labels:
// (1) on a backend without printAddMany (the live v11: "Unknown request.") they go one by one, 4 at a time, and every
// one is on its way before the next box's append; (2) on a backend with printAddMany (many: 1 in its ping and sheet check) they go in
// ONE request, before that append. Every label is queued exactly once. Real backend/Code.gs (v11, box codes on).
const I = require('./lib_ids.js'), { G, L } = I;
const NAME = 'v40_speed_label_first';
const spec = (id, n, pieces) => G.readyBox({ id, seq: n, row: { customer: 'BOX ' + n, tracking: 'TBA' + String(900000000000 + n), shipper: 'UPS', pieces, contents: 'ITEM ' + n + ' (1 TOTAL)' } });
const BIG = { 1: 'BOX 1', 3: 'BOX 3' };
(async () => {
  const T = await I.open();
  const t = T.t;
  let ok = true, why = '';
  const fail = m => { ok = false; why += m + '; '; };
  const seen = [];
  let many = false;
  T.ctl.hook = async (op, body) => {
    seen.push({ op, ids: (body.rows || []).map(r => r.id), name: body.name || '', piece: body.piece || '', jobs: (body.jobs || []).map(j => j.piece) });
    if ((op === 'ping' || op === 'dayRows') && many) return Object.assign(T.be.call(body), { many: 1 });   // (the update: ping and sheet check)
    if ((op === 'ping' || op === 'dayRows') && !many) { const r = T.be.call(body); delete r.many; return r; }   // (the live v11: no many, even on a Code.gs that has it)
    if (op === 'printAddMany' && !many) return { error: 'Unknown request.' };
    if (op === 'printAdd') await L.sleep(400);             // a label request takes a while (the 4 at a time then matter)
    if (op === 'printAddMany' && many) {                   // printAddMany as the backend update has it: all or none, on Code.gs's own queue
      await L.sleep(400);
      const ids = []; let r = null;
      for (const j of body.jobs || []) { r = T.be.call({ op: 'printAdd', token: body.token, name: body.name, piece: j.piece, copies: j.copies }); if (r.error) return r; ids.push(r.id); }
      return { ok: true, ids, waiting: r.waiting, max: r.max, printerOnline: r.printerOnline };
    }
  };
  const queued = () => JSON.parse(T.be.cache.get('printQ') || '[]');
  const run = async (a, b, n, label) => {
    const m = seen.length;
    await G.setLs(t, { autoSend: '0', autoPrint: '1', autoPrintN: '1' });
    await G.seed(t, [spec(a, n, 6), spec(b, n + 1, 1)]);
    await t.ev('S.autoSend = true, 1'); await L.waitFor(t, 'Array.isArray(S.watch)', 10000);
    await t.ev(`planSend([S.boxes.get('${a}')]).then(() => 1)`);   // the operator sends the big box; the next one goes by itself
    await G.idle(t, 60000); await L.waitFor(t, '!S.printing.size', 20000);
    const s = seen.slice(m), ap = s.findIndex(x => x.op === 'append' && x.ids.includes(b));
    const labelsA = s.map((x, i) => ({ x, i })).filter(({ x }) => /^printAdd/.test(x.op) && x.name === BIG[n]);
    if (ap < 0) fail(`${label}: the next box was not sent by itself`);
    const late = labelsA.filter(({ i }) => i > ap);
    if (late.length) fail(`${label}: labels went after the next box’s send: ` + JSON.stringify(late.map(({ x }) => x.piece || x.jobs.join(','))));
    const q = queued().filter(j => j.name === BIG[n]).map(j => j.piece).sort((x, y) => parseInt(x, 10) - parseInt(y, 10));
    if (q.join(',') !== '1 / 6,2 / 6,3 / 6,4 / 6,5 / 6,6 / 6') fail(`${label}: labels queued: ` + JSON.stringify(q));
    return labelsA.map(({ x }) => x);
  };
  try {
    // 1) the live backend: printAddMany unknown, one by one (4 at a time)
    const one = await run('bigaa', 'nexta', 1, 'one by one');
    if (one.filter(x => x.op === 'printAdd').length !== 6) fail('one by one: printAdd requests ' + JSON.stringify(one));
    // 2) a backend with printAddMany
    T.be.cache.put('printQ', '[]');
    many = true;
    const all = await run('bigbb', 'nextb', 3, 'in one request');
    if (!(await t.ev('S.many === 1'))) fail('the ping’s many: 1 was not seen');
    if (all.length !== 1 || all[0].op !== 'printAddMany' || all[0].jobs.join(',') !== '1 / 6,2 / 6,3 / 6,4 / 6,5 / 6,6 / 6') fail('in one request: ' + JSON.stringify(all));
    if (G.pageErrors(t).length) fail('page errors ' + JSON.stringify(G.pageErrors(t)));
  } catch (e) { fail('exception ' + String(e.message).split('\n')[0]); }
  finally { await t.close(); }
  I.report(NAME, ok, why);
})();
