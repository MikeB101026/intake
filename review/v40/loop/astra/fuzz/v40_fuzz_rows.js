// ROW OWNERSHIP invariant fuzzer (key: rows), round 8 (box codes). The REAL app in Chromium against the REAL
// backend/Code.gs — v11 with box codes on, v11 deployed without setup() (WAIT), the live v10 (git 258f790, WAIT) — and
// switches between them mid-run (setup(), a rollback to v10, the upgrade back). A seeded random sequence of what this
// phone, another phone and the office do with one log tab, and after every step these invariants against an oracle only
// the harness has (tests/lib_fuzz_rows.js: a hidden owner tag on every row that follows the BOX RECORD — A–G — wherever
// the office puts it; photos told by their bytes; every made-up cell value noted with the box or row it was given to;
// the rows the operator was shown when he tapped). The oracle never asks the app HOW it binds a card to a row.
//   write-own / write-foreign   every backend write to A–H, AV–BJ or the box code (BK) lands on a row the request's box
//                               owns; never on another phone's row, a row typed by hand, an emptied or copied row, an
//                               earlier day's row; a box code is never put on, taken off or written over on another box's
//                               row; a send never writes over a filled row (a copy, a typed row: whoever owns it). "The
//                               row the operator was shown" is the RECORD it held when the button showed, not whatever
//                               that row holds when he taps
//   write-confirmed-other       (medium) the same, but the operator accepted a question naming that row with what it holds
//                               now, after a button (the hint) had named it as this box: misled, not overruled
//   race-unsaid                 a write the office knocked astray inside the backend's lock (spec risk 7.1) is said: MOVED
//   write-stray                 no request writes cells it has no business with
//   code-invariant              lib_g6's harness invariant on every Code.gs write
//   cells-taken                 a card that says all is well never shows another row's cells as its own (…-imported)
//   two-rows                    no box has two rows, unless the operator chose "Send as a new row"
//   two-cards, own-row-second-card, deleted-card-back, cards-pile-up    no row has two cards (nor a pile of stale ones)
//   links-lost, links-foreign   a photo link in a row is never lost; a box's row never links another box's photos
//   hand-edit-overwritten       Update writes over a cell typed by hand only where the operator changed the card
//   box-lost, photo-lost        a box, and every photo shot on this phone (any card), stays on the phone — on the screen AND
//                               in its storage (IndexedDB, read directly) — until its card is deleted or the photo removed
//   purge-unsafe                (high) the purge ("Delete photos of boxes already in the sheet", 8 days later; every run
//                               ends with one) erases a photo only when Drive has it linked, by its bytes, in a row its box
//                               or card owns
//   removed-relinked, removed-linked   (low) a photo the operator removed never gets a link again, and leaves its row
//   lost-own-row, false-check   a card never says its row is not in the sheet, or that it was changed, while nobody touched it
//   live-bound, live-photos, bind   (checkpoints, codes on) nobody touched a row: its box (or the card a photo was shot
//                               on) is bound to it and its photos are linked there; a card that says "row N" is row N's own
//   wait-told                   (every step, below codes) a box in the sheet whose photos no row of it links, or whose typed
//                               change its row lacks (told from what the harness shot / typed and the sheet, never the
//                               app's flags), says on its card or the bar that they wait
//   live-mode                   (checkpoints) the app's mode (codes / WAIT) follows the backend's after the sheet checks
//   edit-lost                   (checkpoints, codes on) a correction typed on a card that its untouched, bound row lacks is
//                               still on the card (Changed), never silently replaced by the row's value
//   hang, page-error, read-loop the app settles, throws nothing, and never reads in a loop (40 in one step, or more than
//                               12 + 10 per photo added or removed over the run)
// Env:
//   FUZZ_SEEDS      comma list (default 1,2,3)          FUZZ_STEPS    operations per sequence (default 60; then a
//                                                       checkpoint, then the purge a week later)
//   FUZZ_BACKEND    v11 | v11off | v10 | mix (default: seed 1, 4, … v11; 2, 5, … v11off; 3, 6, … v10) | all (each seed on each)
//   FUZZ_REPLAY     a saved file: replay its operation list exactly (FUZZ_TRACE=1 prints the sheet and the cards after every
//                   step). A file saved before round 8 (tests/fuzz-found-3126e3b) is read too (its box ids made valid box
//                   codes); FUZZ_BACKEND then picks the backend (all: each of the three).
//   FUZZ_ALL=1      every seed, every distinct invariant broken is shrunk and saved (default: stop at the first failing
//                   sequence and shrink its most serious violation)
//   FUZZ_ONLY / FUZZ_SKIP   comma lists of invariants to stop at only / not to stop at (skipped ones are counted)
//   FUZZ_BASE       another copy of the repo: only an invariant that copy does NOT break (at any step) with the same operations counts, also
//                   while shrinking (to judge a change, or a planted bug, against the code before it)
//   FUZZ_TWINS=1    also make rows that are the same in every cell      FUZZ_AUTOSEND   1 | 0 (default: by the seed)
//   FUZZ_BUDGET_MS  the whole run, shrinking included (default 54000)   FUZZ_SHRINK_RUNS  replays a shrink may use (default 5)
//   FUZZ_NOSHRINK=1, FUZZ_VERBOSE=1 (every operation)                   FUZZ_V10_FILE   the live v10 Code.gs as a file
// On a violation: "FAIL v40_fuzz_rows seed=<n> step=<i> <invariant> …", the list is shrunk (delta debugging, each try a
// replay from scratch) and saved to tests/fuzz-found/rows-seed<n>-<invariant>.json. No violation: "PASS v40_fuzz_rows …".
//   NODE_PATH=…\intake-testkit\node_modules REPO=$PWD node tests/v40_fuzz_rows.js
'use strict';
const fs = require('fs'), path = require('path');
const F = require('./lib_fuzz_rows.js');
const env = process.env, started = Date.now();
const BUDGET = +env.FUZZ_BUDGET_MS || 54000, left = () => BUDGET - (Date.now() - started);
const SEEDS = (env.FUZZ_SEEDS || '1,2,3').split(',').map(s => parseInt(s, 10)).filter(n => n >= 0);
const STEPS = +env.FUZZ_STEPS || 60;
const BK = String(env.FUZZ_BACKEND || 'mix').toLowerCase();
const modesFor = seed => (F.MODES.includes(BK) ? [BK] : BK === 'all' ? F.MODES.slice() : [F.MODES[(Math.max(1, seed) - 1) % 3]]);
const list = v => new Set(String(v || '').split(',').map(s => s.trim()).filter(Boolean));
const SKIP = list(env.FUZZ_SKIP), ONLY = list(env.FUZZ_ONLY);
if (ONLY.size) for (const k of Object.keys(F.SEVERITY)) if (!ONLY.has(k)) SKIP.add(k);
const ALL = env.FUZZ_ALL === '1', VERBOSE = env.FUZZ_VERBOSE === '1', NOSHRINK = env.FUZZ_NOSHRINK === '1', TRACE = env.FUZZ_TRACE === '1';
const SHRINK_RUNS = +env.FUZZ_SHRINK_RUNS || 5;
const FOUND = path.join(__dirname, 'fuzz-found'), BASE = env.FUZZ_BASE || '';
const short = o => JSON.stringify(o).replace(/"photos":\[[^\]]*\]/, m => (m.length > 60 ? '"photos":[…]' : m));
const add = (into, from) => { for (const k of Object.keys(from || {})) into[k] = (into[k] || 0) + from[k]; };
const tally = o => Object.keys(o).sort().map(k => `${k} ${o[k]}`).join(', ') || 'none';
const cfgOf = (seed, mode) => ({ seed, mode, autoSend: env.FUZZ_AUTOSEND ? env.FUZZ_AUTOSEND === '1' : seed % 3 !== 0, twins: env.FUZZ_TWINS === '1' });
const rank = inv => ({ high: 0, medium: 1, low: 2 })[F.SEVERITY[inv]] ?? 1;

(async () => {
  const total = { ops: {}, noop: {}, inv: {}, accepted: {}, stories: {}, skip: {}, claude: 0, runs: 0, steps: 0, modes: {} }, fails = [];
  let code = 0;
  try {
    if (env.FUZZ_REPLAY) {
      const saved = JSON.parse(fs.readFileSync(env.FUZZ_REPLAY, 'utf8'));
      const old = !saved.cfg || !saved.cfg.mode, ad = old ? F.adaptOld(saved) : { cfg: saved.cfg, ops: saved.ops };
      if (!ad) { console.log(`FAIL ${F.NAME} replay ${path.basename(env.FUZZ_REPLAY)}: an operation of that list no longer exists`); code = 2; return; }
      const modes = F.MODES.includes(BK) ? [BK] : BK === 'all' ? F.MODES.slice() : [ad.cfg.mode];
      for (const mode of modes) {
        const cfg = Object.assign({}, ad.cfg, { mode, trace: TRACE });
        const r = await F.runSeq(cfg, ad.ops, { stop: () => false, skip: SKIP });
        console.log(`replay ${path.basename(env.FUZZ_REPLAY)}${old ? ' (saved before round 8: box ids made valid codes)' : ''}: ${ad.ops.length} operations, backend ${mode}${r.stats.mode !== mode ? ' → ' + r.stats.mode : ''}`);
        console.log(`  operations run: ${tally(r.stats.ops)}${Object.keys(r.stats.noop).length ? ' | not applicable: ' + tally(r.stats.noop) : ''}`);
        console.log(`  invariants evaluated: ${tally(r.stats.inv)}${Object.keys(r.stats.accepted).length ? ' | accepted by the spec: ' + tally(r.stats.accepted) : ''}`);
        const want = r.violations.filter(x => !saved.invariant || x.inv === saved.invariant), other = r.violations.filter(x => saved.invariant && x.inv !== saved.invariant);
        for (const v of want.slice(0, 1)) { console.log(`FAIL ${F.NAME} seed=${cfg.seed} step=${v.step} ${v.inv} [${mode}] ${v.msg}`); code = 1; }
        if (!want.length) console.log(`  ${saved.invariant || 'any invariant'}: not broken on ${mode}`);
        for (const v of other) console.log(`  (also: step ${v.step} ${v.inv}: ${v.msg})`);
      }
      if (!code) console.log(`PASS ${F.NAME} replay: ${saved.invariant || 'any invariant'} not broken`);
      return;
    }
    outer: for (const seed of SEEDS) for (const mode of modesFor(seed)) {
      if (left() < 14000) { console.log(`(FUZZ_BUDGET_MS: stopped before seed ${seed} ${mode})`); break outer; }
      const cfg = cfgOf(seed, mode), seen = new Set();
      const r = await F.runSeq(Object.assign({ trace: TRACE }, cfg), null, { steps: STEPS, skip: SKIP, stop: () => false });
      total.runs++; total.steps += r.ops.length; total.claude += r.stats.claude; total.modes[mode + (r.stats.mode !== mode ? '→' + r.stats.mode : '')] = (total.modes[mode + (r.stats.mode !== mode ? '→' + r.stats.mode : '')] || 0) + 1;
      add(total.ops, r.stats.ops); add(total.noop, r.stats.noop); add(total.inv, r.stats.inv); add(total.accepted, r.stats.accepted); add(total.stories, r.stats.stories); add(total.skip, r.stats.skip);
      if (VERBOSE) r.ops.forEach((o, i) => console.log(`  ${String(i).padStart(3)} ${short(o)}`));
      let firsts = r.violations.filter(x => !seen.has(x.inv) && seen.add(x.inv));   // the first time each invariant broke
      if (BASE && firsts.length) {                        // the same operations on the other copy: what it breaks too, by that step, is not counted
        const b = await F.runSeq(Object.assign({}, cfg, { repo: BASE }), r.ops, { skip: SKIP, stop: () => false });
        firsts = firsts.filter(x => !b.violations.some(y => y.inv === x.inv));   // (at any step: the same known bug a little later is still the same bug)
      }
      console.log(`seed=${seed} ${mode}${r.stats.mode !== mode ? '→' + r.stats.mode : ''} autoSend=${cfg.autoSend ? 1 : 0}: ${r.ops.length} steps, ${firsts.length ? firsts.map(x => `${x.inv}@${x.step}`).join(' ') : 'ok'}`);
      for (const x of firsts) fails.push({ cfg, ops: r.ops.slice(0, Math.min(r.ops.length, x.step + 1)), v: x });
      if (fails.length && !ALL) break outer;
    }
    console.log(`operations run: ${tally(total.ops)}`);
    if (Object.keys(total.noop).length) console.log(`not applicable when their turn came: ${tally(total.noop)}`);
    console.log(`stories started: ${tally(total.stories)}`);
    console.log(`invariants evaluated: ${tally(total.inv)}`);
    if (Object.keys(total.accepted).length) console.log(`accepted by the spec or the operator's word: ${tally(total.accepted)}`);
    if (Object.keys(total.skip).length) console.log(`own boxes not judged at box-code checkpoints (live-bound), why: ${tally(total.skip)}`);
    console.log(`${total.runs} sequences (${tally(total.modes)}), ${total.steps} steps, ${total.claude} fake reads, ${((Date.now() - started) / 1000).toFixed(1)} s`);
    if (!fails.length) { console.log(`PASS ${F.NAME} ${total.runs} sequences (seeds ${SEEDS.join(',')}; backend ${BK}; ${STEPS} steps each), no invariant broken${SKIP.size ? ' (skipped: ' + [...SKIP].join(',') + ')' : ''}`); return; }
    code = 1;
    if (!ALL) fails.sort((a, b) => rank(a.v.inv) - rank(b.v.inv) || a.v.step - b.v.step);   // the most serious first
    for (const f of fails) console.log(`FAIL ${F.NAME} seed=${f.cfg.seed} step=${f.v.step} ${f.v.inv} [${f.cfg.mode}, ${F.SEVERITY[f.v.inv] || '?'}] ${f.v.msg}`);
    if (NOSHRINK) return;
    fs.mkdirSync(FOUND, { recursive: true });
    // A failure is first replayed from scratch (only one that comes again counts), then shrunk (a fixed number of replays,
    // so the result is the same each run, unless the time runs out). Without FUZZ_ALL only the most serious one is: the
    // others are named above (FUZZ_ONLY=<invariant> FUZZ_SEEDS=<n> shrinks one).
    const todo = ALL ? fails : fails.slice(0, 1);
    for (let i = 0; i < todo.length; i++) {
      const f = todo[i], { cfg, v } = f, each = Math.max(0, (left() - 3000) / (todo.length - i));
      let ops = f.ops, note = '', last = v;
      if (each > 5000) {
        const again = await F.runSeq(cfg, ops, { stop: x => x.inv === v.inv });
        if (!again.violations.some(x => x.inv === v.inv)) note = 'NOT REPRODUCED by a replay of the same operations (not deterministic): not shrunk';
        else { const s = await F.shrink(cfg, ops, v.inv, { budgetMs: each - 2500, maxRuns: SHRINK_RUNS, log: VERBOSE ? console.log : () => {}, base: BASE || null }); ops = s.ops; last = s.last || v; note = `shrunk from ${f.ops.length} to ${ops.length} operations in ${s.runs} replays${s.done ? '' : ' (stopped early: maybe not minimal)'}`; }
      } else note = 'not shrunk (no time left in FUZZ_BUDGET_MS)';
      const file = path.join(FOUND, `${F.KEY}-seed${cfg.seed}-${v.inv}.json`);
      fs.writeFileSync(file, JSON.stringify({ test: F.NAME, cfg, invariant: v.inv, severity: F.SEVERITY[v.inv] || '', message: last.msg, foundAtStep: v.step, note, ops }, null, 1));
      console.log(`${v.inv} (seed ${cfg.seed}, ${cfg.mode}): ${note}`);
      console.log(`  minimal operations (${ops.length}), saved to ${file}:`);
      ops.forEach((o, j) => console.log(`    ${j + 1}. ${short(o)}`));
      console.log(`  → ${last.msg}`);
    }
  } catch (e) {
    console.log(`FAIL ${F.NAME} harness error: ${String((e && e.stack) || e).split('\n').slice(0, 6).join(' | ')}`);
    code = 2;
  } finally {
    await F.closeBrowser();
    process.exit(code);
  }
})();
