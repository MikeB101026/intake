// Backend v11 with box codes, append from apps before round 8 (loop 1 batch 1, owner decision): v39 sends no cv, the
// round-7 test build sends cv 39. They know only placed, dupes and error, so they get v10's answer shapes: again is
// {id, row} (with its code), never cells or ids; a box whose own code is on an emptied row, whose row was deleted (its
// cache entry stamped), or whose pre-codes cache entry no longer matches is written again as a new row (as v10 does);
// two rows with its code, or its row in another log, are an error text (nothing written); a repeat's answer has
// placed: [] as on v10. The round-8 app (cv 40) keeps the new shapes (v40_ids_backend_append).
const G = require('./lib_g6.js');
const NAME = 'v40_loop_old_shapes'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today();
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' THING (1 TOTAL)'];
  for (const [app, cv] of [['v39', {}], ['r7', { cv: 39 }]]) {
    const be = G.idsBackend({ props: { NEXT_ROW: '101', LAST_SEP: JSON.stringify({ row: 99, day }), 'NEXT_ROW:MARC': '11' } }), sh = be.sh;
    G.fillLog(sh, 99, [day], 1);
    const send = (rows, token) => be.call(Object.assign({ op: 'append', checkDupes: true, rows }, cv, token ? { token } : {}));
    const rowsOf = name => sh.findRows(x => x[0] === name), codeRows = id => sh.findRows((x, n) => sh.id(n) === G.stampOf(id, ''));
    const newShapes = r => ['gone', 'twoRows', 'elsewhere', 'ids'].filter(k => k in r).concat((r.placed || []).some(p => 'cells' in p || 'again' in p) ? ['cells/again in placed'] : []);
    const one = (what, id, name, r) => {
      const rows = rowsOf(name), p = (r.placed || []).find(x => x.id === id);
      if (newShapes(r).length) fail(`${app} ${what}: answer has ${newShapes(r).join(', ')}: ${JSON.stringify(r).slice(0, 200)}`);
      if (rows.length !== 1 || !p || p.row !== rows[0] || codeRows(id).join() !== String(rows[0])) fail(`${app} ${what}: ${name} on rows ${rows.join(',') || 'none'}, code on ${codeRows(id).join(',') || 'none'}, answer ${JSON.stringify(r).slice(0, 200)}`);
    };
    // 1. again: its answer lost, sent again
    send([{ id: 'oldagain01', day, cells: C('ANDY AGAIN', 'DELIVERED BY ANDCO') }]);
    one('again', 'oldagain01', 'ANDY AGAIN', send([{ id: 'oldagain01', day, cells: C('ANDY AGAIN', 'DELIVERED BY ANDCO') }]));
    // 2. its row emptied by hand (its code stays): written again as a new row, the old code taken off
    const re = send([{ id: 'oldempty01', day, cells: C('EMMA EMPTY', 'DELIVERED BY EMCO') }]).placed[0].row;
    sh.clearCells(re);
    one('emptied row', 'oldempty01', 'EMMA EMPTY', send([{ id: 'oldempty01', day, cells: C('EMMA EMPTY', 'DELIVERED BY EMCO') }]));
    // 3. its row deleted by hand (the cache says it was stamped): written again
    const rd = send([{ id: 'olddelet01', day, cells: C('DAN DELETED', 'DELIVERED BY DANCO') }]).placed[0].row;
    sh.deleteRows(rd, 1);
    one('deleted row', 'olddelet01', 'DAN DELETED', send([{ id: 'olddelet01', day, cells: C('DAN DELETED', 'DELIVERED BY DANCO') }]));
    // 4. sent before codes (its cache entry has no stamp), its row typed over since: written again
    be.props.set('ID_READY', '0');
    const rv = send([{ id: 'oldv10ab01', day, cells: C('VERA VTEN', 'DELIVERED BY VECO') }]).placed[0].row;
    be.props.set('ID_READY', '1');
    sh.set(rv, 1, 'VERA TYPED OVER');
    one('pre-codes row typed over', 'oldv10ab01', 'VERA VTEN', send([{ id: 'oldv10ab01', day, cells: C('VERA VTEN', 'DELIVERED BY VECO') }]));
    // 5. its row copied by hand (two rows carry its code): an error, nothing written, no code changed
    const rc = send([{ id: 'oldcopy001', day, cells: C('CORY COPY', 'DELIVERED BY COCO') }]).placed[0].row;
    sh.copyRow(rc, rc + 1);
    const snap = JSON.stringify([...sh.rows].map(([k, m]) => [k, [...m]]));
    let r = send([{ id: 'oldcopy001', day, cells: C('CORY COPY', 'DELIVERED BY COCO') }, { id: 'oldother01', day, cells: C('OLLIE OTHER', 'DELIVERED BY OLCO') }]);
    if (!r.error || /^✓/.test(r.error) || newShapes(r).length || r.placed && r.placed.length) fail(`${app} two rows: answer ${JSON.stringify(r).slice(0, 200)}`);
    if (JSON.stringify([...sh.rows].map(([k, m]) => [k, [...m]])) !== snap) fail(`${app} two rows: the sheet changed`);
    // 6. a try that went to another log (a retry flag, which these apps never send): an error, nothing written
    const m = G.device(be, 'MARC'), marc = be.ss.getSheetByName('MARC');
    G.fillLog(marc, 10, [day], 0);
    send([{ id: 'oldmarc001', day, cells: C('MARA MARC', 'DELIVERED BY MACO') }], m.token);
    be.call({ op: 'setTab', id: m.id, tab: 'MAIN LOG (MBS)' });
    r = send([{ id: 'oldmarc001', day, cells: C('MARA MARC', 'DELIVERED BY MACO'), retry: true }], m.token);
    if (!r.error || newShapes(r).length || rowsOf('MARA MARC').length) fail(`${app} elsewhere: answer ${JSON.stringify(r).slice(0, 200)}, main-log rows ${rowsOf('MARA MARC').join(',')}`);
    // 7. a repeat next to a box found again: placed [] and the repeat, as on v10
    send([{ id: 'oldrept001', day, cells: C('RAY REPEAT', '1Z0000000000000R07') }]);
    r = send([{ id: 'oldagain01', day, cells: C('ANDY AGAIN', 'DELIVERED BY ANDCO') }, { id: 'oldrept002', day, cells: C('RAY TWO', '1Z0000000000000R07') }]);
    if (!r.dupes || !Array.isArray(r.placed) || r.placed.length || newShapes(r).length) fail(`${app} repeat: answer ${JSON.stringify(r).slice(0, 200)}`);
    if (be.violations.length) fail(`${app}: harness invariant: ${be.violations.join(' | ')}`);
  }
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
