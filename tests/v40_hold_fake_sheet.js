// SPEC-HOLD 7.2 B0: the fake sheet keeps backgrounds and notes the way Google Sheets does, and the harness invariant
// sees a color or note written where no hold may write. (a) reads and writes; (b) formats move with their cells by every
// hand edit (whole rows, A:G or A:H only, cell copies), clearing contents keeps them, and a row with only formats is not
// the last row; (c) the last-instant hand edit fires before a format write too, and a write can fail once like a
// transient Sheets error; (d) a Code.gs planted to paint a row in updateId_, or to write a value in hold_, is a violation.
'use strict';
const fs = require('fs'), path = require('path');
const G = require('./lib_g6.js'), H = require('./lib_hold.js');
const NAME = 'v40_hold_fake_sheet'; let ok = true, why = '';
const fail = m => { ok = false; why += m + '; '; };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const SRC = fs.readFileSync(path.join(process.env.REPO || path.resolve(__dirname, '..'), 'backend/Code.gs'), 'utf8');
const plant = (a, b) => { if (SRC.split(a).length !== 2) throw new Error('setup: Code.gs has no ' + JSON.stringify(a.slice(0, 60))); return SRC.replace(a, () => b); };
const quiet = fn => { const log = console.log; console.log = () => {}; try { return fn(); } finally { console.log = log; process.exitCode = 0; } };
const day = G.today();
const mk = (src) => { const be = G.loadBackend({ src, props: { ID_READY: '1', NEXT_ROW: '100', LAST_SEP: JSON.stringify({ row: 99, day }) } }); G.sepRow(be.sh, 99, day); return be; };
try {
  // (a)
  {
    const be = mk(), sh = be.sh;
    eq(sh.getRange(5, 3).getBackground(), '#ffffff', 'default background');
    sh.getRange(5, 1, 1, 3).setBackground('#FFF2CC');
    eq(sh.getRange(5, 1, 1, 4).getBackgrounds()[0], ['#fff2cc', '#fff2cc', '#fff2cc', '#ffffff'], 'set/get lowercased');
    sh.getRange(6, 1).setBackground('red'); eq(sh.bg(6, 1), '#ff0000', "'red'");
    sh.getRange(6, 2).setBackground('#F66'); eq(sh.bg(6, 2), '#ff6666', "'#F66'");
    let threw = false; try { sh.getRange(6, 3).setBackground('xyz'); } catch (e) { threw = true; } if (!threw) fail("'xyz' accepted as a color");
    sh.getRange(5, 2).setBackground(null); eq(sh.getRange(5, 1, 1, 3).getBackgrounds()[0], ['#fff2cc', '#ffffff', '#fff2cc'], 'setBackground(null) resets');
    sh.getRange(5, 1, 1, 2).setBackgrounds([['#00FF00', null]]); eq([sh.bg(5, 1), sh.bg(5, 2)], ['#00ff00', '#ffffff'], 'setBackgrounds');
    sh.getRange(7, 1).setNote('call first'); eq(sh.getRange(7, 1).getNote(), 'call first', 'note set');
    eq(sh.getRange(7, 1, 1, 2).getNotes(), [['call first', '']], 'getNotes');
    sh.getRange(7, 1).setNote(''); eq(sh.note(7, 1), '', 'note deleted');
    sh.getRange(7, 1).setNote('x'); sh.getRange(7, 1).setNote(null); eq(sh.note(7, 1), '', 'note deleted (null)');
  }
  // (b)
  {
    const be = mk(), sh = be.sh, mark = r => { sh.set(r, 1, 'ROW' + r); sh.set(r, 2, '1Z' + r); sh.set(r, 63, 'box' + r + '.abcd'); sh.paint(r, 1, 62, '#ff0000'); sh.paint(r, 3, 3, '#fff2cc'); sh.handNote(r, 1, 'N' + r); };
    const at = (r) => [sh.get(r, 1), sh.bg(r, 1), sh.bg(r, 3), sh.bg(r, 62), sh.note(r, 1), sh.id(r)];
    mark(101); const was = at(101);
    sh.insertRowsBefore(100, 2); eq(at(103), was, 'insertRowsBefore carries formats'); eq(at(101).slice(1, 5), ['#ffffff', '#ffffff', '#ffffff', ''], 'inserted rows have none');
    sh.deleteRows(100, 2); eq(at(101), was, 'deleteRows carries formats');
    sh.moveRow(101, 108); eq(at(108), was, 'moveRow carries formats'); eq(at(101)[1], '#ffffff', 'moveRow leaves none behind');
    sh.cutRow(108, 110); eq(at(110), was, 'cutRow carries formats'); eq(at(108)[1], '#ffffff', 'cutRow source');
    sh.copyRow(110, 111); eq(at(111), was, 'copyRow copies formats'); eq(at(110), was, 'copyRow source keeps');
    const b2 = mk(), s2 = b2.sh;
    for (const r of [120, 121, 122]) { s2.set(r, 1, 'K' + (125 - r)); s2.set(r, 63, 'b' + r + 'xxx.abcd'); }
    s2.paint(120, 1, 62, '#ff0000'); s2.handNote(120, 1, 'held');
    s2.sortRows(120, 122, x => x[0]);                    // whole rows: K3 K4 K5 → 122 has K3 (was 122? no: 120 was K5)
    const k5 = [120, 121, 122].find(r => s2.get(r, 1) === 'K5');
    eq([s2.bg(k5, 1), s2.bg(k5, 62), s2.note(k5, 1), s2.id(k5)], ['#ff0000', '#ff0000', 'held', 'b120xxx.abcd'], 'whole-row sort carries formats and code');
    const b3 = mk(), s3 = b3.sh;
    for (const r of [130, 131]) { s3.set(r, 1, 'Q' + (132 - r)); s3.set(r, 63, 'c' + r + 'xxx.abcd'); }
    s3.paint(130, 1, 62, '#ff0000'); s3.handNote(130, 1, 'held');
    s3.sortRows(130, 131, x => x[0], 8);                 // A:H only: Q2 (was 130) goes to 131, its code stays on 130
    eq([s3.get(131, 1), s3.bg(131, 1), s3.bg(131, 8), s3.bg(131, 9), s3.note(131, 1), s3.bg(130, 9), s3.bg(130, 1), s3.id(130)], ['Q2', '#ff0000', '#ff0000', '#ffffff', 'held', '#ff0000', '#ffffff', 'c130xxx.abcd'], 'A:H sort carries only A:H formats');
    const b4 = mk(), s4 = b4.sh; s4.set(140, 1, 'CUT'); s4.set(140, 63, 'd140xxx.abcd'); s4.paint(140, 1, 62, '#ff0000'); s4.handNote(140, 1, 'held');
    s4.cutCells(140, 145);                               // A:G
    eq([s4.get(145, 1), s4.bg(145, 1), s4.bg(145, 7), s4.bg(145, 8), s4.note(145, 1), s4.bg(140, 1), s4.bg(140, 7), s4.bg(140, 8), s4.note(140, 1), s4.id(140)],
      ['CUT', '#ff0000', '#ff0000', '#ffffff', 'held', '#ffffff', '#ffffff', '#ff0000', '', 'd140xxx.abcd'], 'cutCells A:G');
    s4.copyCells(140, 150, 1, 62);                       // A..BJ (BK hidden: not copied)
    eq([s4.bg(150, 8), s4.bg(150, 62), s4.id(150), s4.bg(140, 8)], ['#ff0000', '#ff0000', '', '#ff0000'], 'copyCells A..BJ');
    const b5 = mk(), s5 = b5.sh; s5.set(160, 1, 'CLEAR'); s5.set(160, 63, 'e160xxx.abcd'); s5.paint(160, 1, 62, '#ff0000'); s5.handNote(160, 1, 'held');
    s5.clearCells(160, 1, 63);
    eq([s5.get(160, 1), s5.id(160), s5.bg(160, 1), s5.bg(160, 62), s5.note(160, 1)], [undefined, '', '#ff0000', '#ff0000', 'held'], 'clearCells keeps formats');
    if (s5.getLastRow() >= 160) fail('getLastRow counts a row with only formats: ' + s5.getLastRow());
  }
  // (c)
  {
    const be = mk(), sh = be.sh; let seen = [];
    sh.set(101, 1, 'A101');
    be.ss.beforeWrite = () => { seen.push('bg:' + sh.get(101, 1)); sh.insertRowsBefore(101, 1); };
    sh.getRange(101, 1).setBackground('#ff0000');
    eq(seen, ['bg:A101'], 'beforeWrite before setBackground'); eq([sh.bg(101, 1), sh.bg(102, 1)], ['#ff0000', '#ffffff'], 'the paint lands where the row is now');
    be.ss.beforeWrite = () => { seen.push('note'); };
    sh.getRange(102, 1).setNote('n'); eq(seen, ['bg:A101', 'note'], 'beforeWrite before setNote');
    be.ss.failOnce = 'note';
    let threw = 0; try { sh.getRange(102, 1).setNote('m'); } catch (e) { threw++; }
    sh.getRange(102, 1).setNote('k');
    eq([threw, sh.note(102, 1)], [1, 'k'], 'failOnce note throws once');
    be.ss.failOnce = 'bg'; threw = 0; try { sh.getRange(103, 1).setBackground('#ff0000'); } catch (e) { threw++; }
    eq([threw, sh.bg(103, 1)], [1, '#ffffff'], 'failOnce bg throws once, nothing written');
  }
  // (d)
  quiet(() => {
    const cells = ['JOHN SMITH', '1Z0000000000000A01', '1', '4', 'UPS', 'NO INVOICE', 'SHOES (1 TOTAL)'];
    {
      const be = mk(plant('    sh.getRange(R, 1, 1, 7).setValues(', "    sh.getRange(R, 1, 1, 62).setBackground('#00ff00');\n    sh.getRange(R, 1, 1, 7).setValues("));
      const a = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'paintbox1', day, cells }] }).placed[0];
      const exp = be.sh.row(a.row).slice(0, 7), n0 = be.violations.length;
      const r = be.call({ op: 'updateId', stamp: a.stamp, tab: H.MAIN, expect: exp, expectCells: exp, cells: exp.map((v, i) => i === 3 ? '9' : v) });
      if (!r.ok || be.sh.bg(a.row, 1) !== '#00ff00') throw new Error('setup: the planted update did not paint: ' + JSON.stringify(r));
      if (be.violations.length === n0) fail('an update that painted its row was not caught by the invariant');
    }
    {
      const be = mk(plant('function hold_(req, who) {', "function hold_(req, who) {\n  { const t0 = tabOf_(who), s0 = sheetOf_(t0), r0 = rowsWith_(readIds_(s0, t0), String(req.stamp))[0]; if (r0) s0.getRange(r0, 4).setValue(99); }"));
      const a = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'valuebox1', day, cells }] }).placed[0];
      const exp = be.sh.row(a.row).slice(0, 7), n0 = be.violations.length;
      H.holdCall(be, a.stamp, { expect: exp });
      if (String(be.sh.get(a.row, 4)) !== '99') throw new Error('setup: the planted hold did not write a value');
      if (be.violations.length === n0) fail('a hold that wrote a cell value was not caught by the invariant');
    }
  });
} catch (e) { fail('exception ' + String(e.stack || e.message).split('\n').slice(0, 2).join(' ')); }
G.report(NAME, ok, why);
