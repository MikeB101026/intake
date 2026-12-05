// Run browser and backend regression tests one at a time; stop before the suite can exceed 25 minutes.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const dir = __dirname, files = fs.readdirSync(dir).filter(f => /^(t00_smoke|g\d+_.*|r_.*|v40_.*)\.js$/.test(f)).sort((a, b) => {
  const rank = f => f === 't00_smoke.js' ? 0 : f.startsWith('v40_') ? 1 : 2;
  return rank(a) - rank(b) || a.localeCompare(b);
});
const known = new Map([
  ['g1_atomic_attach.js', 'V38-1'],
  ['g1_bridge.js', 'V38-7'],
  ['g1_cam_reading_card.js', 'V38-1'],
  ['g1_finish_gallery.js', 'V38-1'],
  ['g1_finish_phone.js', 'V38-1'],
  ['g1_imported_read.js', 'V38-3'],
  ['g1_quickcam_loss.js', 'V38-7'],
  ['g1_quickcam_stall.js', 'RELIAB-5'],
  ['g1_shared_photos.js', 'V38-1'],
  ['g1_sort_flip.js', null], // a: SPEED merge race; keep active and require PASS
  ['g2_cam_on_sent.js', 'V38-3'],
  ['g2_imported.js', 'V38-3'],
  ['g2_lightbox.js', 'V38-3'],
  ['g2_over15.js', 'RELIAB-11'],
  ['g2_purge.js', 'V38-3'],
  ['g2_retry.js', 'RELIAB-3'],
  ['g2_retry_notice.js', 'RELIAB-3'],
  ['g2_tracking_edit.js', 'BACKEND-6'],
  ['g2_upload_race.js', 'BACKEND-6'],
  ['g3_earlier_day.js', 'V38-2'],
  ['g3_follow_day.js', 'V38-2'],
  ['g3_midnight_one_box.js', 'V38-2'],
  ['g3_overnight_boot.js', 'V38-2'],
  ['g3_overnight_open.js', 'V38-2'],
  ['g3_send_retry.js', 'RELIAB-9'],
  ['g4_adopt_edit.js', 'CLEAN-3'],
  ['g4_mark_earlier_day.js', 'V38-5'],
  ['g4_placeholder.js', 'BACKEND-1'],
  ['g4_row_shift.js', 'BACKEND-6'],
  ['g4_same_bol.js', 'BACKEND-1'],
  ['g4_sheet_fix_kept.js', 'CLEAN-3'],
  ['g4_stale_plan.js', 'BACKEND-1'],
  ['g4_update_blind.js', 'CLEAN-3'],
  ['g4_update_merge.js', null], // b: no merged finding ID; keep visible as a regression if it fails
  ['g4_vendor_lost.js', 'BACKEND-1'],
  ['g4_window_from.js', null], // c: the scanned-row boundary is not the MARC dayRows finding
  ['g5_card_photos.js', 'V38-3'],
  ['g5_hand_fix_note.js', 'RELIAB-7'],
  ['g5_hand_fix_photo.js', null], // a: PHOTOS/SPEED read-after-attach work; keep active and require PASS
  ['g5_note_send_failed.js', 'RELIAB-7'],
  ['g5_note_sent.js', 'RELIAB-7'],
  ['g5_send_after_read.js', null], // b: no merged finding ID; keep visible as a regression if it fails
  ['g5_stale_note.js', 'RELIAB-7'],
  ['g5_watch.js', 'V38-6'],
  ['g6_backend_photos.js', 'RELIAB-11'],
  ['g6_photos_all.js', 'RELIAB-11'],
  ['r_R10_merge.js', null], // a: SPEED note/read coalescing; keep active and require PASS
  ['r_R10_note_fields.js', 'CLEAN-3'],
  ['r_R11_late_stream.js', 'V38-7'],
  ['r_R12_sorted_stray.js', 'V38-1'],
  ['r_R14_both_fixed.js', 'CLEAN-3'],
  ['r_R15_nocheck.js', 'V38-5'],
  ['r_R17_import_slot.js', null], // b: imported-photo read scheduling has no merged finding ID
  ['r_R18_typed_line.js', null], // b: typed-line behavior has no merged finding ID
  ['r_R19_held.js', 'RELIAB-2'],
  ['r_R2_stale_links.js', 'BACKEND-6'],
  ['r_R21_slow_still.js', 'RELIAB-5'],
  ['r_R22_full_storage.js', 'V38-7'],
  ['r_R23_still_first.js', 'RELIAB-5'],
  ['r_R24_one_write.js', null], // a: backend photo-row lock; keep active and require PASS
  ['r_R25_legacy_purge.js', 'V38-3'],
  ['r_R26_app_resave.js', 'BACKEND-6'],
  ['r_R26_row_recheck.js', 'BACKEND-6'],
  ['r_R27_kept_watch.js', 'V38-6'],
  ['r_R28_bar.js', null], // c: cross-day bottom-bar behavior is not the V38-4 dayRows finding
  ['r_R29_notice.js', 'V38-2'],
  ['r_R3_lost_edit.js', 'CLEAN-3'],
  ['r_R30_no_photos_note.js', 'V38-3'],
  ['r_R31_sent_flags.js', 'RELIAB-7'],
  ['r_R4_left_open.js', 'V38-2'],
  ['r_R5_backoff.js', 'RELIAB-3'],
  ['r_R6_imported_note.js', null], // b: imported-card note behavior has no merged finding ID
  ['r_R7_no_dupes.js', 'BACKEND-5'],
  ['r_R9_purged_read.js', 'V38-3'],
]);
// Match a known failure only by its specific assertion text; a different failure stays a regression.
const expectedKnown = new Map(); // Add an entry only for a specific failure not covered by any v40 DONE finding.
const started = Date.now(), deadline = started + 25 * 60 * 1000 + 50 * 1000, rows = [];
for (const file of files) {
  if (Date.now() >= deadline) { rows.push({ file, status: 'FAIL', detail: 'not run: 25 minute suite deadline reached' }); continue; }
  const left = Math.max(1000, deadline - Date.now());
  const run = cp.spawnSync(process.execPath, [path.join(dir, file)], {
    cwd: dir, encoding: 'utf8', timeout: Math.min(90000, left),
    env: { ...process.env, REPO: process.env.REPO || path.resolve(dir, '..') }, maxBuffer: 4 * 1024 * 1024,
  });
  const output = `${run.stdout || ''}\n${run.stderr || ''}`;
  const reported = output.match(/^(PASS|FAIL)\s+[^\r\n]*/m);
  let status = 'FAIL', detail = '';
  if (run.error) detail = run.error.code === 'ETIMEDOUT' ? 'timed out' : `could not start test process (${run.error.code || run.error.message})`;
  else if (reported && reported[1] === 'PASS' && run.status === 0) status = 'PASS';
  else {
    const bug = known.get(file), expected = expectedKnown.get(file);
    if (known.has(file) && bug && output.includes(`KNOWN-BUG ${bug}`)) { status = 'KNOWN-BUG'; detail = bug; }
    else if (expected && expected.id === bug && output.includes(expected.text)) { status = 'KNOWN-BUG'; detail = bug; }
    else detail = reported ? reported[0].replace(/^FAIL\s+\S+\s*/, '').slice(0, 180) : output.trim().slice(-240).replace(/\s+/g, ' ');
  }
  rows.push({ file, status, detail });
}
const nameWidth = Math.max(4, ...rows.map(r => r.file.length));
console.log(`${'TEST'.padEnd(nameWidth)}  RESULT      DETAIL`);
console.log(`${'-'.repeat(nameWidth)}  ----------  ------`);
rows.forEach(r => console.log(`${r.file.padEnd(nameWidth)}  ${r.status.padEnd(10)}  ${r.detail}`));
const counts = Object.fromEntries(['PASS', 'FAIL', 'KNOWN-BUG'].map(k => [k, rows.filter(r => r.status === k).length]));
console.log(`\n${counts.PASS} PASS, ${counts.FAIL} FAIL, ${counts['KNOWN-BUG']} KNOWN-BUG (${((Date.now() - started) / 1000).toFixed(1)}s)`);
process.exit(counts.FAIL ? 1 : 0);
