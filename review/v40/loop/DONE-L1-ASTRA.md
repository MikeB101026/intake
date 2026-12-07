# v40 loop 1 · DONE FIX

- Batch 1 carries forward the box-code backend and the v10-style answers for older apps. The independent review adds safeguards to interrupted sends and rows with residual photo links. [Batch 1](DONE-L1-B1.md)
- Batch 2 review fixed three regressions in lost-send confirmation, resending a CHECK card with local edits, and reporting a failed local save. The accepted row values govern writes and operator edits stay with the box. [Batch 2 review](DONE-L1-B2-REVIEW.md)
- Batch 3 fixed typed-card and WAIT reconciliation, sync during capture, cross-day duplicate codes, return to the original log, and retained office contents. The app keeps camera tiles within 320 px when an offline phone uses fallback fonts. The purge confirmation test waits for its storage operation to finish. [Batch 3](DONE-L1-B3.md)
- Batch 4 fixed older and WAIT-era box bindings, Attach to a coded row, and rollback recovery. A stale row selection waits for confirmation. [Batch 4](DONE-L1-B4.md)
- Batch 5 fixed photo movement, removal, reattachment and filling link slots. Purge requires current link proof on the stamped row and keeps the photo when proof is missing. The timed-out test passed in its isolated rerun. [Batch 5](DONE-L1-B5.md)
- Batch 6 carries forward the merged reading and contents work. An inside photo without a line is flagged and the box waits for a check. [Batch 6](DONE-L1-B6.md)
- Batch 7 fixed earlier-day alerts, check filtering, repeat and Attach layout, refusal visibility, delete confirmation, and duplicate taps. A field edit alone on a gone row with saved photos stays on that row's day. [Batch 7](DONE-L1-B7.md)
- Batch 8 closed the six product coverage gaps and strengthened the backend, bridge, legacy mock and hand-edit matrix checks. Each product guard caught its planted bug. [Batch 8](DONE-L1-B8.md)
- Independent review from `00a302c` has eight passing regressions. Seven fixes were needed after batch 8, and the batch 2 review already covered the CHECK-card resend. Append skips rows with residual photo formulas and pauses ambiguous partial writes. [Independent review](DONE-L1-REVIEW.md)
- The Dec 6 card camera request adds **Phone camera** beside **+ Camera**. It opens `#nativeCam`, applies the selected card's usual sorting, reading, linking and lost-shot handling, and keeps a separate in-progress box intact. Cancel leaves the card and sheet as they were. `tests/v40_ui_card_phone_camera.js` covers both card types, the existing camera routing, loading, cancellation, loss and the 320 px layout.

The final four-worker run passed all 307 tests with `CHROMIUM_PATH=/usr/bin/chromium`. The testkit smoke and app and backend parse checks passed. [Final run log](run-L1-CARD-PHONE-CAMERA.txt)
