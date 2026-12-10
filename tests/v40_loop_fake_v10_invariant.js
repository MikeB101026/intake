// A simulated save leaks its links to the next row in each fake v10 sheet. The model exposes the bad write
// through an ordinary photo assignment so the test can check the invariant independently of the answer.
'use strict';
const H = require('./h.js'), L = require('./lib_g1.js'), G2 = require('./lib_g2.js'), G4 = require('./lib_g4.js');
const NAME = 'v40_loop_fake_v10_invariant';

function rows(n, day) {
  const cells = ['ANN LEE', 'TBA100000000001', '1', '4', 'UPS', 'NO INVOICE', 'HATS (1 TOTAL)'];
  const own = { row: n, day, cells, pics: [] };
  const next = { row: n + 1, day, cells: ['BOB KIM', ...cells.slice(1)], pics: [] };
  let links = [];
  Object.defineProperty(own, 'pics', { enumerable: true, get: () => links, set: pics => { links = pics; next.pics = pics; } });
  return [own, next];
}
const save = row => ({ token: 'tok', op: 'photos', row, expectTracking: 'TBA100000000001', photos: [{ label: 'LABEL 1', b64: 'eA==' }] });

(async () => {
  const misses = [], day = G2.today();
  const check = (name, record, next, out) => {
    if (!out.links?.length || !next.pics.length) throw new Error(`setup: ${name} did not make the planted write`);
    if (!(record.violations || []).some(x => x.includes(`row ${next.row}`))) misses.push(name);
  };
  const log = console.log;
  let t;
  try {
    console.log = (...args) => { if (!String(args[0]).startsWith('FAIL invariant ')) log(...args); };
    for (const [name, factory] of [['G1', L.makeBackend], ['G2', G2.makeBackend2], ['G4', G4.makeBackend4]]) {
      const [own, next] = rows(100, day);
      const pairs = [[100, own], [101, next]];
      const ctl = { v: 10, sheet: name === 'G4' ? new Map(pairs) : { rows: [own, next], next: 102 } };
      check(name, ctl, next, await factory(ctl)('photos', save(100)));
    }
    t = await H.start();
    const [own, next] = rows(10, day);
    t.fake.rows['MAIN LOG (MBS)'].push(own, next);
    const out = await t.page.evaluate(body => fetch('https://backend.test/exec', { method: 'POST', body: JSON.stringify(body) }).then(r => r.json()), save(10));
    check('default', t.fake, next, out);
  } catch (e) { misses.push(e.message); }
  finally {
    console.log = log;
    process.exitCode = 0;
    if (t) await t.close();
  }
  L.report(NAME, !misses.length, 'the fake sheet invariant missed the link on another row in ' + misses.join(', '));
})();
