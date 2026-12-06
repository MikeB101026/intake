// Box codes (v11) next to what runs now: app v39's requests get v39's answers (its new rows get codes too); its photo
// save by row number onto another device's coded row is refused with v39's own text (owner question 4), onto its own or
// an uncoded row it works as before. Codes not set up: the new requests answer NO_IDS. The live v10 (258f790) answers
// "Unknown request." to them and writes nothing. setup() turns codes on only over an empty column BK.
const G = require('./lib_g6.js');
const NAME = 'v40_ids_backend_versions'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
try {
  const day = G.today(), TAB = 'MAIN LOG (MBS)';
  const C = (name, trk, w = '4') => [name, trk, '1', w, 'UPS', 'NO INVOICE', name + ' (1 TOTAL)'];
  const be = G.idsBackend({ props: { NEXT_ROW: '101' } }), sh = be.sh;
  G.fillLog(sh, 99, [day], 2);
  const A = G.device(be), B = G.device(be);
  const pa = be.call({ op: 'append', token: A.token, checkDupes: true, cv: 39, rows: [{ id: 'v39boxa01', day, cells: C('PHONE A', '1Z0000000000000A39') }] }).placed[0];
  const pb = be.call({ op: 'append', token: B.token, checkDupes: true, cv: 39, rows: [{ id: 'v39boxb01', day, cells: C('PHONE B', 'DELIVERED BY VENDOR') }] }).placed[0];
  if (sh.id(pa.row) !== G.stampOf('v39boxa01', A.id) || sh.id(pb.row) !== G.stampOf('v39boxb01', B.id)) fail('v39 appends were not stamped with their own box ids');
  const v39photo = (tk, row, trk, label) => be.call({ op: 'photos', token: tk, row, expectTracking: trk, photos: [{ label, name: label + '.jpg', b64: 'eA==' }] });
  // its own coded row, and a typed (uncoded) row: as before (v39 replaces the row's links: its whole set)
  let r = v39photo(A.token, pa.row, '1Z0000000000000A39', 'LABEL 1');
  if (!r.links || r.links.length !== 1 || !sh.get(pa.row, 48)) fail('v39 save on its own coded row: ' + JSON.stringify(r));
  r = v39photo(A.token, 100, sh.row(100)[1], 'LABEL 1');
  if (!r.links || !sh.get(100, 48)) fail('v39 save on an uncoded row: ' + JSON.stringify(r));
  // another device's coded row: v39's own refusal, nothing uploaded or written
  const files = be.drive.files.size, linksB = sh.get(pb.row, 48);
  r = v39photo(A.token, pb.row, 'DELIVERED BY VENDOR', 'LABEL 1');
  if (r.error !== 'Sheet row ' + pb.row + ' no longer holds this box.' || be.drive.files.size !== files || sh.get(pb.row, 48) !== linksB) fail('v39 save on another device\'s row was not refused: ' + JSON.stringify(r));
  // v39 Update: unchanged (by row number and tracking)
  r = be.call({ op: 'update', token: B.token, row: pb.row, expectTracking: 'DELIVERED BY VENDOR', cells: C('PHONE B', 'DELIVERED BY VENDOR', '6') });
  if (!r.ok || sh.row(pb.row)[3] !== '6') fail('v39 update changed: ' + JSON.stringify(r));
  // main access code phones: one device tag between them (their rows are each other's)
  const pm = be.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'v39main01', day, cells: C('MAIN ONE', '1Z0000000000000M39') }] }).placed[0];
  if (sh.id(pm.row) !== G.stampOf('v39main01', '')) fail('a main-code append is not stamped with the main tag');
  r = v39photo('tok', pm.row, '1Z0000000000000M39', 'LABEL 1');
  if (!r.links) fail('a main-code phone could not save on a main-code row: ' + JSON.stringify(r));

  // codes not set up: NO_IDS, and append / dayRows / dupes as before (no bid, no ids)
  const off = G.loadBackend({ props: { NEXT_ROW: '101' } });
  G.fillLog(off.sh, 99, [day], 2);
  for (const op of ['locate', 'photosId', 'updateId', 'claim']) {
    r = off.call({ op, tab: TAB, stamp: 'abcd1234.0000', stamps: [], mode: 'attach', boxId: 'abcd1234', day, expect: C('X', 'Y'), expectCells: C('X', 'Y'), cells: C('X', 'Y') });
    if (r.code !== 'NO_IDS' || !/Box codes are not set up: run setup\(\) in the script editor\./.test(r.error || '')) fail(op + ' without codes: ' + JSON.stringify(r));
  }
  r = off.call({ op: 'append', checkDupes: true, cv: 39, rows: [{ id: 'offbox001', day, cells: C('OFF', '1Z0000000000000O01') }] });
  if (r.ids || r.placed[0].stamp || off.sh.id(r.placed[0].row)) fail('codes off: append stamped: ' + JSON.stringify(r));
  r = off.call({ op: 'dayRows', day });
  if (r.ids !== 0 || r.v !== 11 || r.rows.some(x => 'bid' in x)) fail('codes off: dayRows: ' + JSON.stringify(r).slice(0, 200));
  r = off.call({ op: 'ping' });
  if (r.ids !== 0) fail('codes off: ping ids: ' + JSON.stringify(r));

  // the live v10: "Unknown request." to the new ops, nothing written
  const v10 = G.loadBackend({ src: G.v10src(), props: { NEXT_ROW: '101' } });
  G.fillLog(v10.sh, 99, [day], 2);
  const snap = JSON.stringify([...v10.sh.rows].map(([k, m]) => [k, [...m]]));
  for (const op of ['locate', 'photosId', 'updateId', 'claim']) {
    r = v10.call({ op, tab: TAB, stamp: 'abcd1234.0000', mode: 'attach', boxId: 'abcd1234', day, expectCells: C('X', 'Y') });
    if (r.error !== 'Unknown request.') fail('v10 ' + op + ': ' + JSON.stringify(r));
  }
  if (JSON.stringify([...v10.sh.rows].map(([k, m]) => [k, [...m]])) !== snap) fail('v10 changed the sheet on a new op');

  // setup(): a filled BK leaves codes off; a narrow tab gets its columns; an empty BK turns them on
  const su = G.loadBackend({ props: { NEXT_ROW: '101' } }), marc = su.ss.getSheetByName('MARC');
  G.fillLog(su.sh, 99, [day], 2); marc.maxCols = 50;
  su.sh.set(100, 63, 'something typed');
  su.setup();
  if (su.props.get('ID_READY') || !su.logged.some(l => /NOT turned on/.test(l) && /something typed/.test(l))) fail('setup turned codes on over a filled BK: ' + su.logged.join(' | '));
  if (marc.getMaxColumns() < 63) fail('setup did not add columns to a narrow tab: ' + marc.getMaxColumns());
  su.sh.set(100, 63, '');
  su.setup();
  if (su.props.get('ID_READY') !== '1' || su.sh.get(1, 63) !== 'APP BOX ID - do not edit' || marc.get(1, 63) !== 'APP BOX ID - do not edit' || !su.logged.some(l => /Box codes: ready \(MAIN LOG \(MBS\), MARC\)/.test(l))) fail('setup did not turn codes on: ' + su.logged.join(' | '));
  if (su.call({ op: 'ping' }).ids !== 1) fail('ping after setup lacks ids:1');
  for (const b of [be, off, v10, su]) if (b.violations.length) fail('harness invariant: ' + b.violations.join(' | '));
} catch (e) { fail('exception ' + (e.stack || e.message)); }
G.report(NAME, ok, why);
