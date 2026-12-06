// Invariant fuzzer EXACTLY-ONCE SEND. It finds bugs by RUNNING the app: the real index.html in Chromium against the real
// backend/Code.gs — v11 with box codes on, v11 deployed without setup() (WAIT), the live v10 from git 258f790 (WAIT), and
// switches between them in the middle of a run on the same sheet — over a fake sheet, driven by a seeded random
// sequence of what operators, the office, other phones (one of them still on app v39), the network, the backend's
// deployer and the clock do (the operations: see lib_fuzz_send.js) — and after every step an oracle the harness keeps
// itself (which boxes it shot, what was typed last, which backend ran each request and what it really wrote, what the
// sheet really holds; never the app's state, never the box codes in BK) checks the invariants:
//   I1  every finished clean box is in the sheet exactly once, under its own day, with the operator's last typed values:
//       I1_missing (not there after healing, three more minutes and, if auto-send was rightly paused, the app reopened;
//       or its card says "✓ Row" and no row holds it), I1_own_row_unknown (there, but its card says it is not),
//       I1_wrong_values (its card says "✓ Row" over other values than those typed last), I1_wrong_day; a box the app
//       rightly holds for the operator (a try below box codes with no real number whose answer never came; a repeat;
//       a moved log; a refused send) is not missing, but must be told (I5). I1_v39_false_sent: the v39 phone shows a
//       box "✓ Row" that no row holds.
//   I2  no box is written twice unless the operator chose "Send as a new row" (or the office copied its row):
//       I2_twice (…_moved / _shrunk: the office moved rows while the answer was missing / had shortened the log before;
//       …_tab / _tab_unheard / _tab_old_cards: the device was moved to another log after the try / just before it /
//       earlier; …_wait: a try was made below box codes; …_v39: the v39 phone's box), and no tracking the logs already
//       hold is written (the backend's own rule): I2_repeat_written
//   I3  nothing is written outside the phone's own log (I3_wrong_tab); a photo save, Update, or box code (claim, again)
//       lands only on a row that holds that box — by its contents, or the row the operator said is it (I3_wrong_row);
//       lib_g6's harness invariant on every Code.gs write (only the answered row, placed rows and separators change):
//       I3_harness
//   I4  a box being typed on (a field, or "+" taps a moment apart) is not sent (I4_half_typed), and a send or Update
//       carries what was typed last (I4_stale_send)
//   I5  what does not go by itself is said on the screen: I5_untold (…_repeat: held as a repeat; …_moved: held because
//       the device changed logs; …_wait: a try below box codes held; …_pause: auto-send paused; …_other_day: boxes of an
//       earlier day the bar does not point at); auto-send takes a clean box within two sheet checks of calm (I5_slow),
//       never stays in "Sending…" with nothing in flight (I5_stuck), never asks the backend in a loop (I5_loop; _v39:
//       the v39 phone); the honest answer to what a card asks (Keep row N, Attach / This is its row on the row that
//       holds the box, Still this box) gets the box out of that state, and the box's own row is offered (I5_dead_end);
//       a question or notice the app shows says nothing false about the box (I5_wrong_text: "its tracking has no
//       number" for a real number; "an older version of the app sent it" for a box this app sent); what the operator
//       must tap can be reached on the screen (I5_bar_covers: the repeat bar covers the list — the operator then taps
//       Skip and goes on)
//   I6  nothing is sent while the box needs checking, is still being shot, or is for a watch-list name nobody tapped
//       Send on (I6_sent_unchecked)
//   I7  a second copy of the app never runs beside the first (I7_two_copies); I0: no exception of the app
// I1 and I5 are judged after healing; the others at the request that breaks them and after every step.
//
// Env: FUZZ_SEEDS=1,2,3  FUZZ_STEPS=n  FUZZ_BACKEND=v11|v11off|v10|all (all: by seed, see below)  FUZZ_REPLAY=<file>
//      FUZZ_REPLAY_BACKEND=v11|v11off|v10 (replay a saved list on another backend than it was found on)
//      FUZZ_SKIP=I5_untold_repeat,I2_twice_wait,...  (muted: counted and printed, but the run goes on — to look past a
//        bug already known; a name also mutes its longer variants: I2_twice mutes I2_twice_tab)  (FUZZ_WAIVE: the same)
//      FUZZ_ONLY=I2_twice,...  (the opposite: only these stop the run; a replay stops on its file's own invariant family)
//      FUZZ_SURVEY=1 (no stop at a violation: every seed runs to its end and each kind of violation is listed once)
//      FUZZ_SHRINK_SECS=n (time for shrinking; default: what is left of 55 s)  FUZZ_VERBOSE=1|2 (operations; the screen)
//      FUZZ_CACHE=keep|drop (the backend's resend cache; default: kept on seeds that are 0 mod 3, else Google dropped it)
// FUZZ_BACKEND=all picks each seed's starting backend: seed mod 4 = 0,1 → v11 (box codes), 2 → v10, 3 → v11off.
// A violation prints "FAIL v40_fuzz_send seed=<n> step=<i> <invariant> ...", shrinks the operation list by delta
// debugging (each candidate replayed from scratch) and saves it to tests/fuzz-found/send-seed<n>-<invariant>.json.
// Exit 1: a violation; 2: the harness itself failed.
//
// LIMITS (what it cannot generate or check):
//   - Photos come in through the phone-camera input only (no QUICK CAM, gallery or + Camera on a card), one or two per
//     box, read by a fake Claude that always answers the same for a photo: nothing about reads (cost, re-reads, wrong
//     readings) and little about photo saves is judged here (only that each save lands on its box's own row).
//   - The clock is the harness's: a timer fires only when everything the previous one started has finished. Two things
//     that do not wait for each other inside one moment (a storage write still open when a tap lands) are not raced;
//     a hand edit never lands between the backend's code read and its write (the backend's MOVED read-back is not
//     reached: lib_g6's beforeWrite hook is not used).
//   - A request is dropped, lost, refused or held as a whole; a held one is let go by an operation. A request the
//     backend runs after its page is gone AND after the new page's retry is not generated (the backend's resend cache
//     is what covers that); two phones never write in the same instant (the backend's lock is not contended).
//   - Phones: this one under test (v40), one more phone on app v39 on the same log (it shoots its own clean boxes with
//     a real or vendor tracking and sends them by itself; nobody edits or taps on it), and other phones/the office
//     writing straight into the sheet. This phone is never itself put back to app v39. Two logs with a few dozen rows:
//     nothing about the 500/3,000-row look-backs.
//   - A deploy switches the backend between requests, never inside one. setup() is the real one (it refuses a filled
//     BK); ID_READY is never taken off again (a v11 redeployed after setup has codes on).
//   - Storage failures (phone full, IndexedDB dropping), the service worker, the print queue, linking / unlinking a
//     device through the app, and the app's saved state from v39 are not generated.
//   - The office keeps each box's code in its contents cell (or types a whole other delivery over the row); after the
//     office moved, cut, copied or typed over rows, a box is held to "never twice / never written on another box's row
//     / its card's question can be answered" — whether its card then shows exactly its row is the rows fuzzer's.
//   - "Said on the screen" reads the notice, the repeat bar, the link bar and the card of the day on screen; a box of
//     another day is judged by the sheet alone. The operator who answers a card is honest and reads the sheet.
'use strict';
const fs = require('fs'), path = require('path');
const F = require('./lib_fuzz_send.js');
const started = Date.now();
const env = process.env, list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
const family = inv => String(inv).split('_').slice(0, 2).join('_');      // I2_twice_tab → I2_twice
const MODES = { v11: 1, v11off: 1, v10: 1 };
const modeOf = seed => ['v11', 'v11', 'v10', 'v11off'][seed % 4];
(async () => {
  const replay = env.FUZZ_REPLAY ? JSON.parse(fs.readFileSync(env.FUZZ_REPLAY, 'utf8')) : null;
  const seeds = replay ? [replay.seed] : (list(env.FUZZ_SEEDS).length ? list(env.FUZZ_SEEDS).map(Number) : [44, 2, 3]);   // (one seed per backend: v11 with codes, v10, v11 without setup)
  const steps = +env.FUZZ_STEPS || 45, mode = env.FUZZ_BACKEND || 'all', survey = !!env.FUZZ_SURVEY;
  if (mode !== 'all' && !MODES[mode]) throw new Error('FUZZ_BACKEND must be v11, v11off, v10 or all');
  const skip = [...list(env.FUZZ_SKIP), ...list(env.FUZZ_WAIVE)];
  const only = list(env.FUZZ_ONLY).length ? list(env.FUZZ_ONLY) : replay && replay.invariant && !skip.length ? [family(replay.invariant)] : [];
  const matches = (inv, names) => names.some(x => inv === x || inv.startsWith(x + '_'));
  const mute = survey ? () => true : only.length ? inv => !matches(inv, only) : inv => matches(inv, skip);
  const cacheKeep = seed => env.FUZZ_CACHE === 'keep' ? true : env.FUZZ_CACHE === 'drop' ? false : seed % 3 === 0;
  const ran = {}, skipped = {}, evals = {}, waived = {}, first = {}, add = (to, from) => { for (const k of Object.keys(from)) to[k] = (to[k] || 0) + from[k]; };
  let lab, fail = null, total = 0;
  try {
    lab = await F.openLab();
    for (const seed of seeds) {
      const rb = replay && (env.FUZZ_REPLAY_BACKEND || replay.backend);
      const cfg = replay ? { seed, backend: MODES[rb] ? rb : 'v11', cacheKeep: !!replay.cacheKeep, ops: replay.ops, mute }
        : { seed, backend: mode === 'all' ? modeOf(seed) : mode, cacheKeep: cacheKeep(seed), steps, mute };
      const r = await F.run(lab, cfg);
      add(ran, r.ran); add(skipped, r.skipped); add(evals, r.evals); total += r.ops.length;
      for (const w of r.waived) { waived[w.inv] = (waived[w.inv] || 0) + 1; first[w.inv] = first[w.inv] || { seed, backend: cfg.backend, step: w.step, msg: w.msg, seeds: new Set() }; first[w.inv].seeds.add(seed); }
      console.log(`  seed=${seed} backend=${cfg.backend}${cfg.cacheKeep ? ' (resend cache kept)' : ''} steps=${r.ops.length} ${(r.ms / 1000).toFixed(1)}s trace=${r.trace}${r.deploys.length ? ' deploys=' + r.deploys.map(d => d.step + ':' + d.to).join(',') : ''}${r.waived.length ? ' muted=' + r.waived.length : ''}`);
      if (!survey) for (const w of r.waived.filter((x, i, a) => a.findIndex(y => y.inv === x.inv) === i).slice(0, 6)) console.log(`    muted step=${w.step} ${w.inv} ${w.msg}`);
      if (r.error) { console.log(`FAIL ${F.NAME} seed=${seed} HARNESS ${String((r.error && r.error.stack) || r.error).split('\n').slice(0, 12).join(' | ')}`); process.exitCode = 2; fail = fail || { harness: true }; break; }
      if (r.violation) { fail = { seed, cfg, r }; break; }
    }
    const show = o => Object.keys(o).sort().map(k => `${k}=${o[k]}`).join(' ');
    console.log(`  operations run: ${show(ran)}`);
    console.log(`  operations whose moment was not there: ${show(skipped) || 'none'}`);
    console.log(`  invariants evaluated: ${F.INV.map(k => `${k}=${evals[k] || 0}`).join(' ')}`);
    if (Object.keys(waived).length) console.log(`  muted violations: ${show(waived)}`);
    if (survey) for (const k of Object.keys(first).sort()) console.log(`  SURVEY ${k}: seeds ${[...first[k].seeds].join(',')} · first: seed=${first[k].seed} (${first[k].backend}) step=${first[k].step} ${first[k].msg}`);
    if (fail && !fail.harness) {
      const { seed, cfg, r } = fail, v = r.violation;
      console.log(`FAIL ${F.NAME} seed=${seed} step=${v.step} ${v.inv} ${v.msg}`);
      // shrink: first drop what came after the failing step, then delta debugging
      let ops = r.ops.slice(0, Math.min(r.ops.length, v.step + 1)), note = replay ? 'a replay' : '';
      const until = Date.now() + (env.FUZZ_SHRINK_SECS ? +env.FUZZ_SHRINK_SECS * 1000 : Math.max(0, 55000 - (Date.now() - started)));
      if (!replay && Date.now() < until) {
        const again = await F.run(lab, Object.assign({}, cfg, { ops }));
        if (again.violation && family(again.violation.inv) === family(v.inv)) { const s = await F.shrink(lab, cfg, ops, v.inv, until); ops = s.ops; note = `${s.tests} replays${s.done ? '' : ', time ran out'}${s.violation && s.violation.inv !== v.inv ? `; the minimal list breaks it as ${s.violation.inv}: ${s.violation.msg}` : ''}`; }
        else { ops = r.ops; note = 'the replay did not break the same invariant: not shrunk (re-run the seed)'; }
      } else if (!replay) note = 'no time left to shrink (FUZZ_SHRINK_SECS)';
      if (!replay) {
        const dir = path.join(__dirname, 'fuzz-found'), file = path.join(dir, `${F.KEY}-seed${seed}-${v.inv}.json`);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify({ key: F.KEY, seed, backend: cfg.backend, cacheKeep: !!cfg.cacheKeep, invariant: v.inv, detail: v.msg, step: v.step, shrink: note, ops }, null, 1));
        console.log(`  minimal operation list (${ops.length} of ${r.ops.length}; ${note || 'not shrunk'}) saved to ${file}`);
      } else console.log(`  operation list replayed (${ops.length}):`);
      for (const o of ops) console.log('    ' + JSON.stringify(o));
      process.exitCode = 1;
    } else if (!fail && survey && Object.keys(first).length) { console.log(`SURVEY ${F.NAME} ${Object.keys(first).length} kinds of violation in ${seeds.length} seeds, ${total} steps, ${((Date.now() - started) / 1000).toFixed(1)}s`); process.exitCode = 1; }
    else if (!fail) { console.log(`PASS ${F.NAME} ${seeds.length} seed${seeds.length === 1 ? '' : 's'}, ${total} steps, ${((Date.now() - started) / 1000).toFixed(1)}s${skip.length ? ' (muted: ' + skip.join(',') + ')' : ''}`); process.exitCode = 0; }
  } catch (e) {
    console.log(`FAIL ${F.NAME} HARNESS ${String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')}`); process.exitCode = 2;
  } finally { if (lab) await lab.close().catch(() => {}); }
})();
