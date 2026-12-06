// Invariant fuzzer "PAID READS AND LIVENESS": random operator sessions on the real app (Chromium) against the real
// backend/Code.gs — v11 with box codes on (the main case), v11 deployed without setup() (WAIT), the live v10 from git
// 258f790 (WAIT), and switches between them mid-run on one sheet — with only Anthropic faked, checked after every step
// against the harness's own model of what it did. See lib_fuzz_reads.js for how.
//
// Invariants (what is counted as "evaluated" below):
//   I1-identical   no two paid requests with the same inputs for one box (same kind, photos, note, effort) unless the
//                  operator tapped Read again between them, the app was reloaded, the first one failed, or the box's
//                  inputs changed and came back (a merge: unless a new read was asked for)
//   I2-unprompted  a paid request for a box only while the operator's actions leave it owed a read (a photo added, the
//                  box finished, DONE after + Camera shots, a note left or left alone 8 s, a photo flipped or removed,
//                  Read again, a retry the app is allowed after a failure) — never on a typing pause, a sheet check,
//                  'online', the app back on screen, DONE without a shot, a second tap
//   I2-full-read   a full read of every photo at normal effort only as the fallback of a read whose requests failed
//   I2-paid-on-unload   a page being reloaded sends no new paid request on its way out
//   I2-bound       paid requests per box stay under a number computed from those actions
//   I3-loop        left alone (17 minutes, sheet checks, 'online', back on screen) the app stops paying
//   I4-liveness    once the backend answers again no box stays Reading…/Waiting/Not read: each is read, or shows an
//                  error, and Read again on that error reads it; a read that failed for want of a connection is read
//                  again by itself (:offline-stays)
//   I5-stale / I5-edit-lost   at rest a card shows what a read of its photos and note AS THEY ARE NOW gives (its label's
//                  tracking, weight — "3,250" printed is 3250 — and customer; its contents); fields and notes typed by
//                  hand keep what was typed (no late answer or older read over them, no read lost; typed counts survive
//                  No (TOTAL) and Add (TOTAL))
//   I5-office-fix  a cell the office fixed by hand in the sheet is never written over without the operator's OK
//   I6-fast-not-waiting   waiting (fast, 2x price) speed only for a box the worker waits on (owner decision)
//   I7-read-while-shooting   no full read of a card while + Camera is open on it
//   I8-send-lost   a tap on Send is never lost
//   I9-two-rows, I0-photos, I0-pageerror, I0-sheet-write   one sheet row per box; every photo in the box it was given
//                  to; no exception; lib_g6's invariant on every Code.gs write
//   I10-photo-on-line   (owner's report, 6 Dec) at rest after a read, every inside photo of a box that is not a packing
//                  slip is on a contents line, or the card flags that photo and the box waits on a check — it is never
//                  sent silently. The fake AI's merge (and full-read) answers sometimes leave a photo out, name a photo
//                  number that does not exist, or put one photo on two lines; some photos are blurry (every read of
//                  them, the per-photo one too, finds no items)
// Added by the audit (round 8: box codes, WAIT, claims, the gate, purgeSafe, the row panel's buttons), all on ground truth
// the harness keeps (which row the backend's own append answer placed for which box, moved with the office's own row
// edits; Drive files' bytes → the photo they are; what the office changed and when the operator tapped Still this box):
//   I0-sheet-write  also on every write the live v10 answers (lib_g6's invariant only runs through v11's call)
//   I0-row-links    every photo link in the sheet is in its own box's row (or the office's copy of it); :removed = a photo
//                  removed on the card still linked in its row at the end
//   I0-purge        a photo the purge took off the phone is in Drive AND linked in its own box's (box) row
//   I5-gate         a row the office changed so it may be another package (a real tracking changed; for a box without
//                  one, any of A–G) takes no write (A–G or links) until "Still this box"
//   I4-liveness:photos-unsaved / :photos-silent   the finale also ends WAIT (v11 deployed, setup() run): 12 minutes later
//                  every box in the sheet has its photos linked in its own row (a real tracking whose row the office never
//                  touched: by itself), or its card says why not
//   I8-send-lost:finale   a Send tap at any time: at the end the box is (or was) in the sheet, or its card says why not
//   I5-edit-lost:sent-mid-edit   a box is not sent while a field of its card is being typed (recheck-4 #17)
// Operations added: officeRow (insert, typed, delete, clear, track, copy, retype — the office's whole-row hand edits),
// stateBtn (still, resend, attach, keep), purge (the boxes aged 8 days, the purge button tapped twice), editType (a card
// field typed with pauses), and the scenarios that combine them (see lib_fuzz_reads.js generate1).
//
// Env: FUZZ_SEEDS=7101,7102,7103  FUZZ_STEPS=n  FUZZ_BACKEND=v11|11off|v10|switch|all|alt (alt: by seed: v11, switch,
//      v10, 11off)  FUZZ_REPLAY=<file>  FUZZ_SKIP=I10-photo-on-line,I5-stale:weight,…  (known violations to look past:
//      an id, or one of its classes)  FUZZ_BUDGET_MS, FUZZ_SHRINK_MS, FUZZ_ALL=1 (every seed run, each failure shrunk),
//      FUZZ_TRACE=1|2, FUZZ_DUMP=1
const fs = require('fs'), path = require('path');
const F = require('./lib_fuzz_reads.js');
const NAME = 'v40_fuzz_reads', KEY = 'reads';
const T0 = Date.now();
const seeds = String(process.env.FUZZ_SEEDS || '7101,7102,7103').split(',').map(s => parseInt(s, 10)).filter(n => Number.isFinite(n));
const steps = parseInt(process.env.FUZZ_STEPS || '40', 10);
const backendMode = process.env.FUZZ_BACKEND || 'alt';
// the default run ends in under 60 s (run-all gives a test 90 s, 4 at a time on a busy PC): new runs stop at the budget,
// and a failure's shrinking gets what is left of 57 s
const budget = parseInt(process.env.FUZZ_BUDGET_MS || '40000', 10), shrinkMs = parseInt(process.env.FUZZ_SHRINK_MS || '25000', 10);
const foundDir = path.join(__dirname, 'fuzz-found');
const total = { ops: {}, skipped: {}, inv: {}, requests: {}, kinds: {}, backends: {}, paid: 0, runs: 0, steps: 0, v10Writes: 0, purged: 0, officeRows: 0 };
const add = (to, from) => { for (const k of Object.keys(from || {})) to[k] = (to[k] || 0) + from[k]; };
const fold = r => { for (const k of ['ops', 'skipped', 'inv', 'requests', 'kinds', 'backends']) add(total[k], r.stats[k]); total.paid += r.stats.paid; total.runs++; total.steps += r.done; for (const k of ['v10Writes', 'purged', 'officeRows']) total[k] += r.stats[k] || 0; };
const fmt = o => Object.keys(o).sort().map(k => `${k} ${o[k]}`).join(', ') || 'none';
function printStats() {
  console.log(`  runs ${total.runs}, steps ${total.steps}, paid requests ${total.paid} (${fmt(total.kinds)})`);
  console.log(`  steps per backend mode: ${fmt(total.backends)}`);
  console.log(`  operations run: ${fmt(total.ops)}`);
  console.log(`  operations skipped (not possible in that state): ${fmt(total.skipped)}`);
  console.log(`  invariants evaluated: ${fmt(total.inv)}`);
  console.log(`  backend requests: ${fmt(total.requests)}`);
  console.log(`  (audit) live-v10 writes judged: ${total.v10Writes}, photos purged and judged: ${total.purged}, office row edits: ${total.officeRows}`);
}
const ALT = ['v11', 'switch', 'v10', '11off'];
const plansFor = seed => {
  const b = backendMode === 'all' ? ALT.slice() : backendMode === 'both' ? ['v11', 'v10'] : backendMode === 'alt' ? [ALT[(((seed - 1) % 4) + 4) % 4]] : [backendMode];
  // seeds cycle through auto-send on/off; every 5th one has "Always read at high effort" on
  return b.map(backend => ({ seed, backend, autoSend: (seed >> 1) % 2 === 0, alwaysHigh: seed % 5 === 4, steps }));
};
const safe = s => String(s).replace(/[^A-Za-z0-9_.-]+/g, '_');
(async () => {
  const sess = await F.openSession();
  let code = 0;
  try {
    if (process.env.FUZZ_REPLAY) {
      const saved = JSON.parse(fs.readFileSync(process.env.FUZZ_REPLAY, 'utf8'));
      // (a file saved before round 8 has no fmt: its 'v11' was v11 with no box codes; it is replayed on the backend
      // FUZZ_BACKEND names, else on v11 with box codes on — the main case now)
      const backend = process.env.FUZZ_BACKEND && !['alt', 'all', 'both'].includes(process.env.FUZZ_BACKEND) ? process.env.FUZZ_BACKEND : saved.backend;
      const plan = { seed: saved.seed, backend, autoSend: saved.autoSend !== false, alwaysHigh: !!saved.alwaysHigh, ops: saved.ops };
      const r = await F.runPlan(sess, plan); fold(r);
      const was = saved.invariant ? ` (saved as ${saved.invariant}${saved.fmt ? '' : ', before round 8'})` : '';
      if (r.harness) { console.log(`ERROR ${NAME} replay ${path.basename(process.env.FUZZ_REPLAY)} harness: ${String(r.harness.message).split('\n')[0]}`); code = 2; }
      else if (r.violation) {
        console.log(`FAIL ${NAME} seed=${plan.seed} step=${r.violation.step} ${r.violation.inv} [replay of ${path.basename(process.env.FUZZ_REPLAY)}${was}, backend ${plan.backend} -> ${r.modes.join('>')}] ${r.violation.msg}`); code = 1;
        if (process.env.FUZZ_SHRINK) {                    // FUZZ_SHRINK=1: shrink the replayed list too and save it as this seed's minimal case
          const v = r.violation, ops = plan.ops.slice(0, r.done + 1);
          const s = await F.shrink(sess, Object.assign({}, plan, { ops }), v.inv, { budgetMs: shrinkMs, inFinale: /^finale/.test(v.op) });
          const inv = (s.violation || v).inv, file = path.join(foundDir, `${KEY}-seed${plan.seed}-${safe(inv)}.json`);
          fs.mkdirSync(foundDir, { recursive: true });
          fs.writeFileSync(file, JSON.stringify({ key: KEY, fmt: 2, seed: plan.seed, backend: plan.backend, autoSend: plan.autoSend, alwaysHigh: plan.alwaysHigh, invariant: inv, message: (s.violation || v).msg, skip: process.env.FUZZ_SKIP || '', shrunk: true, shrinkTries: s.tries, from: path.basename(process.env.FUZZ_REPLAY), ops: s.ops }, null, 1));
          console.log(`  shrunk ${ops.length} -> ${s.ops.length} operations in ${s.tries} replays${s.timedOut ? ' (time ran out: maybe not minimal)' : ''}; saved to ${file}`);
          console.log(`  minimal: ${JSON.stringify(s.ops)}`);
        }
      }
      else console.log(`PASS ${NAME} replay of ${path.basename(process.env.FUZZ_REPLAY)}${was}: ${plan.ops.length} operations on backend ${plan.backend} -> ${r.modes.join('>')}, no invariant broken`);
      printStats();
      return;
    }
    let ran = 0; const failures = [];
    outer: for (const seed of seeds) for (const plan of plansFor(seed)) {
      if (ran && Date.now() - T0 > budget) { console.log(`  (time budget reached: ${ran} runs done)`); break outer; }
      const r = await F.runPlan(sess, plan); fold(r); ran++;
      if (process.env.FUZZ_DUMP) console.log(`  seed ${seed} ${plan.backend}${plan.autoSend ? '' : ' no-auto-send'}: ` + r.ops.map(o => o.op + (o.box != null ? o.box : '') + (o.mode ? ':' + o.mode : '') + (o.m ? ':' + o.m : '') + (o.to ? ':' + o.to : '') + (o.look ? ':' + o.look : '') + (o.ms ? ':' + o.ms / 1000 : '')).join(' '));
      if (r.harness) { console.log(`ERROR ${NAME} seed=${seed} step=${r.done} harness: ${String(r.harness.message).split('\n')[0]} [backend ${plan.backend}]`); if (process.env.FUZZ_DEBUG) console.log(r.harness.stack); code = 2; break outer; }
      if (!r.violation) continue;
      const v = r.violation, ops = r.ops.slice(0, r.done + 1), inFinale = /^finale/.test(v.op);
      console.log(`FAIL ${NAME} seed=${seed} step=${v.step} ${v.inv} [backend ${plan.backend} -> ${r.modes.join('>')}, auto-send ${plan.autoSend ? 'on' : 'off'}${plan.alwaysHigh ? ', always high' : ''}, at ${v.op}] ${v.msg}`);
      code = 1; failures.push({ seed, backend: plan.backend, inv: v.inv });
      fs.mkdirSync(foundDir, { recursive: true });
      const file = path.join(foundDir, `${KEY}-seed${seed}${backendMode === 'all' || backendMode === 'both' ? '-' + plan.backend : ''}-${safe(v.inv)}.json`);
      const save = (list, extra) => fs.writeFileSync(file, JSON.stringify(Object.assign({ key: KEY, fmt: 2, seed, backend: plan.backend, autoSend: plan.autoSend, alwaysHigh: plan.alwaysHigh, invariant: v.inv, message: v.msg, skip: process.env.FUZZ_SKIP || '' }, extra, { ops: list }), null, 1));
      save(ops, { shrunk: false });
      const left = process.env.FUZZ_SHRINK_MS ? shrinkMs : Math.max(3000, Math.min(shrinkMs, 57000 - (Date.now() - T0)));
      const s = await F.shrink(sess, Object.assign({}, plan, { ops }), v.inv, { budgetMs: left, inFinale });
      save(s.ops, { shrunk: true, shrinkTries: s.tries, message: (s.violation || v).msg, invariant: (s.violation || v).inv });
      console.log(`  shrunk ${ops.length} -> ${s.ops.length} operations in ${s.tries} replays${s.timedOut ? ' (time ran out: maybe not minimal)' : ''}; saved to ${file}`);
      console.log(`  minimal: ${JSON.stringify(s.ops)}`);
      if (s.violation) console.log(`  it breaks: ${s.violation.inv} — ${s.violation.msg}`);
      if (!process.env.FUZZ_ALL) break outer;           // FUZZ_ALL=1: every seed is run, each failure shrunk and saved
    }
    printStats();
    if (failures.length > 1) console.log(`  failing seeds: ${failures.map(f => `${f.seed}/${f.backend} ${f.inv}`).join('; ')}`);
    if (!code) console.log(`PASS ${NAME} ${total.runs} runs (seeds ${seeds.slice(0, total.runs).join(',')}; backend ${backendMode}), ${total.steps} steps, ${total.paid} paid requests checked, ${((Date.now() - T0) / 1000).toFixed(1)} s${process.env.FUZZ_SKIP ? ' (skipped: ' + process.env.FUZZ_SKIP + ')' : ''}`);
  } catch (e) { console.log(`ERROR ${NAME} ${String(e && e.stack || e)}`); code = 2; }
  finally { await sess.close().catch(() => {}); }
  process.exit(code);
})();
