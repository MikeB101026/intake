// Owner, 9 DEC 2026 (speed package, print fix 4): printing must not wait behind sends. Sends hold the script lock for the
// whole write; the label queue (printAdd, printAddMany, printTake, printDone) now has its own lock: the document lock when
// Apps Script gives one (a script bound to the sheet), else the script lock as before (a stand-alone script has no document
// lock: getDocumentLock() is null). Every op that changes the queue takes that one lock, so two phones adding labels at
// the same moment never lose or double a job, and the print helper never takes a half-written queue. doGet says which lock
// (printLock). A CacheService "lock" is not used: no atomic put-if-absent, and entries can vanish before their time.
// LockService here is a fake with real holders: a lock held by one request is refused to another (tryLock false).
const G = require('./lib_g6.js');
const NAME = 'v40_speed_print_lock';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
function lockWorld(be, withDoc) {
  const script = { held: false }, doc = { held: false };
  const handle = L => ({
    tryLock() { if (L.held) return false; L.held = true; return true; },
    waitLock() { if (L.held) throw new Error('Lock timeout: another process was holding the lock for too long.'); L.held = true; },
    releaseLock() { L.held = false; }, hasLock() { return L.held; },
  });
  be.ctx.LockService = { getScriptLock: () => handle(script), getDocumentLock: () => (withDoc ? handle(doc) : null) };
  return { script, doc };
}
const raw = (be, body) => JSON.parse(be.ctx.__api.doPost({ postData: { contents: JSON.stringify(Object.assign({ token: 'tok' }, body)) } }).s);
const set = (tag, n) => Array.from({ length: n }, (_, i) => ({ piece: `${i + 1} / ${n}`, copies: 1, tag }));
// Phone A adds its set; at the moment it has read the queue (inside its lock), phone B adds its set and the print helper
// asks for jobs and confirms some. → what each got, then B tries again after A is done.
function twoPhones(be, L, lockOf) {
  const seen = { during: null };
  const get0 = be.cache.get;
  be.cache.get = k => {
    const v = get0(k);
    if (k === 'printQ' && !seen.during && L[lockOf].held) {
      seen.during = {
        b: raw(be, { op: 'printAddMany', name: 'PHONE B', jobs: set('b', 4) }),
        take: raw(be, { op: 'printTake' }),
        done: raw(be, { op: 'printDone', ids: ['x'] }),
        one: raw(be, { op: 'printAdd', name: 'PHONE C', piece: '1 / 1' }),
      };
    }
    return v;
  };
  const a = raw(be, { op: 'printAddMany', name: 'PHONE A', jobs: set('a', 5) });
  be.cache.get = get0;
  const b2 = raw(be, { op: 'printAddMany', name: 'PHONE B', jobs: set('b', 4) });
  return { a, b2, during: seen.during };
}
function checkTwo(label, be, r) {
  if (!r.during) return fail(label + ': phone B never ran inside phone A\'s request');
  for (const k of ['b', 'take', 'done', 'one']) if (!r.during[k].error || !/busy/i.test(r.during[k].error)) fail(label + `: ${k} went on while phone A held the queue: ` + JSON.stringify(r.during[k]).slice(0, 160));
  if (!r.a.ok || !r.b2.ok) fail(label + ': ' + JSON.stringify([r.a, r.b2]).slice(0, 200));
  const jobs = (raw(be, { op: 'printTake' }).jobs || []);
  const ids = jobs.map(j => j.id), want = r.a.ids.concat(r.b2.ids);
  if (ids.join() !== want.join() || new Set(ids).size !== 9) fail(label + `: the helper got ${jobs.map(j => j.name + ' ' + j.piece).join(', ')} (want A's 5 then B's 4, each once)`);
  raw(be, { op: 'printDone', ids });
}
try {
  // 1) a script bound to the sheet: the document lock is the queue's own
  {
    const be = G.loadBackend({ props: { ID_READY: '1', NEXT_ROW: '12' } }), L = lockWorld(be, true), day = G.today();
    G.fillLog(be.sh, 2, [day], 10);
    if (JSON.parse(be.ctx.__api.doGet().s).printLock !== 'document') fail('doGet does not say printLock document');
    L.script.held = true;                                           // a send is writing (it holds the script lock)
    const many = raw(be, { op: 'printAddMany', name: 'DURING SEND', jobs: set('s', 3) });
    const one = raw(be, { op: 'printAdd', name: 'DURING SEND', piece: '1 / 1' });
    const take = raw(be, { op: 'printTake' });
    const done = raw(be, { op: 'printDone', ids: (take.jobs || []).map(j => j.id) });
    be.cache.put('printQ', JSON.stringify([{ id: 'w1', name: 'W', piece: '1 / 1', copies: 1, tag: 'MBS', at: Date.now() }]), 600);
    const wait = raw(be, { op: 'printWait', wait: 2 });
    L.script.held = false;
    if (!many.ok || !one.ok) fail('a label waited behind a send: ' + JSON.stringify([many, one]).slice(0, 200));
    if (!take.jobs || take.jobs.length !== 4 || !done.ok) fail('the helper waited behind a send: ' + JSON.stringify([take, done]).slice(0, 200));
    if (!wait.jobs || wait.jobs.length !== 1) fail('printWait waited behind a send: ' + JSON.stringify(wait));
    if (L.doc.held || L.script.held) fail('a lock was left held');
    raw(be, { op: 'printDone', ids: ['w1'] });
    // and a send doesn't wait behind printing
    L.doc.held = true;
    const sent = be.call({ op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'lockbox1', day, cells: ['LOCK BOX', '1Z0000000000LOCK01', '1', '2', 'UPS', 'NO INVOICE', 'THING'] }] });
    L.doc.held = false;
    if (sent.error || !sent.placed || sent.placed.length !== 1) fail('a send waited behind printing: ' + JSON.stringify(sent).slice(0, 200));
    // sends still wait for each other (the script lock is theirs)
    L.script.held = true;
    const sent2 = raw(be, { op: 'append', checkDupes: true, cv: 40, rows: [{ id: 'lockbox2', day, cells: ['LOCK BOX 2', '1Z0000000000LOCK02', '1', '2', 'UPS', 'NO INVOICE', 'THING'] }] });
    L.script.held = false;
    if (!sent2.error) fail('a send went on while another held the script lock');
    checkTwo('document lock', be, twoPhones(be, L, 'doc'));
  }
  // 2) a stand-alone script (no document lock): the script lock, as before; still never two at once
  {
    const be = G.loadBackend({ props: { ID_READY: '1' } }), L = lockWorld(be, false);
    if (JSON.parse(be.ctx.__api.doGet().s).printLock !== 'script') fail('doGet does not say printLock script');
    L.script.held = true;
    const many = raw(be, { op: 'printAddMany', name: 'DURING SEND', jobs: set('s', 2) });
    L.script.held = false;
    if (!many.error || !/busy/i.test(many.error) || be.cache.get('printQ')) fail('without a document lock the queue did not keep to the script lock: ' + JSON.stringify(many));
    checkTwo('script lock', be, twoPhones(be, L, 'script'));
  }
} catch (e) { fail('exception: ' + (e && e.stack || e)); }
G.report(NAME, ok, why);
