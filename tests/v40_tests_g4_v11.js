// lib_g4's fake backend answers as v10 (the live one) unless asked for v11. The suite runs every G4/G5 test on v10; this
// runs the ones whose photo saves or updates differ between the versions again on v11 (backend/Code.gs here: photos
// added beside AV–BJ's links with {saved}, update checked against expectCells), so both stay covered.
const cp = require('child_process'), path = require('path');
const NAME = 'v40_tests_g4_v11';
const TESTS = ['g4_row_shift.js', 'r_R1_rehome.js', 'r_R30_no_photos_note.js', 'g5_hand_fix_photo.js', 'g4_update_blind.js'];
const bad = [];
for (const f of TESTS) {
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, f)], { cwd: __dirname, encoding: 'utf8', timeout: 80000, env: Object.assign({}, process.env, { BACKEND_V: '11' }) });
  const out = `${r.stdout || ''}\n${r.stderr || ''}`, m = out.match(/^(PASS|FAIL)[^\r\n]*/m);
  if (r.status !== 0 || !m || m[1] !== 'PASS') bad.push(`${f}: ${m ? m[0].slice(0, 200) : (r.error ? r.error.code : out.trim().slice(-200))}`);
}
console.log(bad.length ? `FAIL ${NAME} on v11: ${bad.join(' | ')}` : `PASS ${NAME}`);
process.exit(bad.length ? 1 : 0);
