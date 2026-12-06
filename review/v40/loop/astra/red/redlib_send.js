// Helpers for the red_send_* tests (not a test itself): lib_ids (the app against the real Code.gs) plus
//  - open10(): the app against the live v10 backend (git 258f790), also when REPO is a plain copy with no git
//    (V10_SRC: a file holding that Code.gs; else git in REPO, else git in this folder's repo);
//  - upgrade(T): from now on every request is answered by backend v11 with box codes on the SAME sheet and Drive
//    (the owner deploys v11 and runs setup() while the phone holds boxes sent in WAIT mode);
//  - small readers of the page (the bar, the plan bar, a box's send fields).
'use strict';
const fs = require('fs'), cp = require('child_process'), path = require('path');
const I = require('./lib_ids.js'), { G, L, G6 } = I;
const { start } = require('./h.js');
function v10src() {
  if (process.env.V10_SRC) return fs.readFileSync(process.env.V10_SRC, 'utf8');
  for (const dir of [process.env.REPO, path.resolve(__dirname, '..')].filter(Boolean)) {
    try { return cp.execFileSync('git', ['-C', dir, 'show', '258f790:backend/Code.gs'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) {}
  }
  throw new Error('the v10 backend (git 258f790:backend/Code.gs) could not be read: set V10_SRC to a file holding it');
}
// The app on the live v10 backend (WAIT mode), its log's day separator at row `sep` (rows go below it). → T as lib_ids.open.
async function open10({ day = G.today(), sep = 99, props = {} } = {}) {
  const be = G6.loadBackend({ src: v10src(), props: Object.assign({ NEXT_ROW: String(sep + 1), LAST_SEP: JSON.stringify({ row: sep, day }) }, props) });
  G6.sepRow(be.sh, sep, day);
  const ctl = {};
  const t = await start({ backend: G6.harnessBackend(be, ctl) });
  await L.waitFor(t, 'PACE.ready || PACE.off', 15000); await G.idle(t);
  await G.setLs(t, { autoSend: '0' });
  return { t, be, sh: be.sh, ctl, v: 10, day };
}
// Backend v11 with box codes deployed over the same sheet and Drive; the app learns it by its own ping (no reload).
async function upgrade(T) {
  const end = Math.max(99, ...T.sh.findRows(x => x.some(v => v !== ''))) + 1;
  const be11 = G6.loadBackend({ props: { ID_READY: '1', NEXT_ROW: String(end), LAST_SEP: JSON.stringify({ row: 99, day: T.day }) } });
  be11.ctx.SpreadsheetApp.openById = () => T.be.ss; be11.ctx.DriveApp = T.be.ctx.DriveApp;
  be11.invariant = false;                             // (its own check reads its own empty sheet, not the shared one)
  T.be11 = be11; T.v = 11;
  T.ctl.hook = async (op, body) => (op === 'claude' || op === 'warm' ? undefined : be11.call(body));
  await T.t.ev('waitPing(true), 1');
  await L.waitFor(T.t, 'idMode()', 10000);
  await G.idle(T.t, 60000);
}
const bar = t => t.ev(`document.querySelector('#sendBtn').textContent + ' [' + document.querySelector('#sendBtn').dataset.mode + ']'`);
const plan = t => t.ev(`document.querySelector('#plan').hidden ? '' : document.querySelector('#plan').textContent`);
// One Send of one box by a tap on its card's Send (planSend, as the tap calls it), everything settled after.
async function send1(T, id) { await T.t.ev(`planSend([S.boxes.get(${JSON.stringify(id)})]).then(() => 1)`); await G.idle(T.t, 60000); }
// The same, with the row written and the answer lost on its way back.
async function sendLost(T, id) { T.ctl.lose = Object.assign(T.ctl.lose || {}, { append: 1 }); await send1(T, id); }
const pageErrors = t => G.pageErrors(t);
module.exports = { I, G, L, G6, v10src, open10, upgrade, bar, plan, send1, sendLost, pageErrors };
