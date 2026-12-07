# Loop 1 batch 8

| Harness gap | Change |
| --- | --- |
| `invariant_blind` | The fake sheet records the cells a backend request actually changes, even across office edits. The invariant checks the caller's log, row identity, allowed columns, read-only requests and new duplicate codes. The simulated last-instant race must be tied to the intended row and reported in `ROWLOG`. `tests/lib_g6.js:30`, `tests/lib_g6.js:226`, `tests/lib_g6.js:287` |
| `both_codes_off` | The five older row-backend suites use the current harness. The supplied test observes `ids_()` running with codes on. `tests/v40_rows_backend_batch_duplicates.js:1`, `tests/v40_loop_both_codes_off.js` |
| `bridge_cleared_code` | Reading back an emptied row updates the model's code and links. A code cleared by `Code.gs` stays cleared on the next request. `tests/lib_g6.js:435` |
| `matrix_idle` | Only the current matrix round's photos are released after the hand edit. Each eligible card must save to its row. Blocked cards keep their photos. `tests/lib_matrix.js:25` |
| Imported, typed and legacy photos | The matrix now starts each of these cases with a stored photo waiting. An imported card with pending work follows the gate in SPEC-8 §3.4. A typed card claims an exact row before saving under §3.8. A legacy card retains its photo while its row is unconfirmed. `tests/v40_loop_matrix_pending_kinds.js` |
| Legacy fake sheets | The four fake backends check row and column changes in their own models. The new test makes a fake photo save spill links onto its neighbor and verifies that each invariant catches it. `tests/lib_sheet_audit.js:11`, `tests/v40_loop_fake_v10_invariant.js` |

All four supplied harness tests and the two added regressions failed on their intended assertions before the fixes. The invariant now catches all five writes planted inside `invariant_blind`. The batch 1 cut-off, row-shift and mixed-version tests run the invariant during their simulated edits with their existing assertions intact.

The six product coverage tests passed on the app and backend and failed with their specified changes in private copies.

| Test | What the plant proved |
| --- | --- |
| `upload_shift` | Reusing the pre-upload row put the photo links on the other phone's carton. |
| `again_code` | Overwriting a pre-codes retry's occupied code cell made the other phone's later save return `NO_ROW`. |
| `update_gate` | Skipping the phone's acceptance gate changed the office's retyped row. |
| `append_gone` | Leaving the removed-before-answer box Ready caused it to be sent again after restart. |
| `purge_imported_shot` | Treating every imported-card photo as purgeable deleted the shot that Drive had never received. |
| `readonly_ops` | Clearing codes in a sheet check lost the box's binding even after the office restored the row. |

The `invariant_blind` fresh-send plant now targets the shared code-clearing path introduced in batch 1. The `again_code` fixture uses `cv: 40` to request the `again` result, consistent with the same guard already added in batch 1. Both copied tests retain their assertions.

The four-worker suite passed all 298 tests. The testkit smoke and app and backend parse checks passed. [Run log](run-L1-B8.txt)
