// Helpers for the v39_fast_* tests (not a test itself): backend-v39/Code.gs with the faster sends (9 DEC 2026) next to the
// live one it replaces (git 14eb498:backend-v39/Code.gs = Apps Script Version 18: v10 + fast labels), on the lib_g6 fakes.
//  - NEW / OLD: the two sources. mk(src, props): a backend on its own sheet (MAIN + MARC), script lock with a real holder.
//  - device(be, id, log): a linked device with a fixed id (the same token on every backend of a comparison).
//  - sheetText(be): every cell of every tab (to compare two sheets); stripAns(o): an answer without the label jobs' random
//    ids and times; queueText(be): the label queue without them; marks(be): the lbl: / sent: marks.
'use strict';
const G = require('./lib_g6.js'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const REPO = process.env.REPO || path.resolve(__dirname, '..');
const NEW = fs.readFileSync(path.join(REPO, 'backend-v39', 'Code.gs'), 'utf8');
const OLD = G.gitShow('14eb498:backend-v39/Code.gs');
const MAIN = 'MAIN LOG (MBS)';
function mk(src, props = {}) {
  const be = G.loadBackend({ src, props: Object.assign({ LOGS: 'MARC' }, props) });
  const L = { held: false };
  be.ctx.LockService = { getScriptLock: () => ({
    tryLock() { if (L.held) return false; L.held = true; return true; },
    waitLock() { if (L.held) throw new Error('Lock timeout: another process was holding the lock for too long.'); L.held = true; },
    releaseLock() { L.held = false; }, hasLock() { return L.held; } }), getDocumentLock: () => null };
  be.L = L;
  return be;
}
function device(be, id, log, name = 'Phone') {
  const secret = crypto.createHash('sha256').update(id).digest('hex');
  be.props.set('DEV_' + id, JSON.stringify({ h: crypto.createHash('sha256').update(secret, 'utf8').digest('hex'), name, at: 'now', log }));
  return { id, token: 'dev_' + id + '_' + secret };
}
const sheetText = be => [...be.ss.sheets.values()].map(sh => sh.name + '\n' + [...sh.rows.keys()].sort((a, b) => a - b)
  .map(r => r + ':' + JSON.stringify([...sh.rows.get(r)].sort((a, b) => a[0] - b[0]).map(([c, v]) => [c, v instanceof Date ? +v : v]))).join('\n')).join('\n#\n');
const stripAns = o => JSON.parse(JSON.stringify(o));
const queueText = be => JSON.stringify(JSON.parse(be.cache.get('printQ') || '[]').map(j => [j.name, j.piece, j.copies, j.tag]));
const marks = be => JSON.stringify([...be.cache.store.keys()].filter(k => /^(lbl|sent):/.test(k)).sort().map(k => [k, be.cache.get(k)]));
function rng(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
module.exports = { G, NEW, OLD, MAIN, mk, device, sheetText, stripAns, queueText, marks, rng };
