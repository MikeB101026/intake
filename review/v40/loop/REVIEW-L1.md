# v40 loop 1 independent review

Reviewed `v40/review` at `65bb1c7857b913096c9b84b434783299da38f27b`. The review covered batch 1 (`c6ed022`, `3b29244`), batch 2 (`45777c7`), batch 6 (`d7c638d`, `756d74d`) and the merge (`fadf2c6`). The browser probes ran the app with Chromium and the repository's fake camera, sheet, Drive and Claude responses. The backend probes ran `Code.gs` against the same sheet and Drive harness.

## Batch 1 · Append and retry

### High · Stale-link cleanup can overwrite the neighboring delivery

The office clears the last delivery's A–G cells, leaving its link in AV. The next append selects that free row. The office inserts a row above the preceding live delivery between the formula read and the clear. That delivery shifts into the saved row number. The append reports success with the new delivery on row 101, where it erased the neighboring delivery's cells, code and photo link. The neighbor must keep all three.

`appendRows_` clears formulas at saved row numbers and then writes A–H and BK at those same numbers (`backend/Code.gs:1034`–`1044`). Read-back compares the new customer, tracking and code at the destination, so it accepts the overwrite (`backend/Code.gs:1051`–`1055`). [Red test](../../../tests/red_review_append_link_cleanup_row_shift.js)

### High · A failed append claims a typed delivery from the previous day

A new vendor-name delivery has the same A–G cells as a delivery the office typed yesterday. The first append fails before any cells are written. The retry stamps yesterday's row with today's box code and leaves today's delivery without a row. The retry must append today's delivery separately and leave yesterday's row unstamped.

The append error handler calls `pendCut_` without proof that the cells reached the sheet (`backend/Code.gs:1045`–`1048`). `pendCut_` treats the unique nearby A–G match as a completed write and records its row, regardless of its day (`backend/Code.gs:1123`–`1135`). `againIds_` trusts that mark and stamps the typed row (`backend/Code.gs:1190`–`1206`). [Red test](../../../tests/red_review_cut_typed_twin.js)

### High · Moving a partially written row makes the retry append a duplicate

Values reach the sheet and the box-code write fails. The office inserts a row before the delivery after the error returns. The first copy is now on row 101 without a code. The phone retries and writes the same delivery to row 102. The existing delivery must stay on one row. The phone can pause for a check if its row cannot be confirmed.

`pendCut_` saves the row number where it found the written cells (`backend/Code.gs:1131`–`1135`). On retry, `againIds_` treats an empty cached row number as proof that nothing was written, even after recovery found the cells there (`backend/Code.gs:1188`–`1192`). [Red test](../../../tests/red_review_cut_row_moved_before_retry.js)

## Batch 2 · Bound-card checks

### High · Editing a CHECK card makes its resend use the other delivery's fields

The office retypes a bound row for another delivery. The card goes to CHECK and displays that row's fields. The operator corrects the weight on the card, then the office deletes the row. On GONE → Send as a new row, the app writes the other delivery's customer, tracking and contents with the corrected weight. It should restore the original delivery's fields and keep the weight correction.

`bindRow` copies the displayed sheet fields into `row` and `sentCells` before setting CHECK (`index.html:2947`–`2960`). One weight correction then makes `isDirty` true. `backToAccepted` skips restoring the entire row and resets only `sentCells`, leaving the other delivery's fields in the resend payload (`index.html:2775`–`2787`, `index.html:3783`–`3790`). [Red test](../../../tests/red_review_check_gone_with_edit.js)

### High · Resolving a copied code links the lost send's photos to a retyped row

An append writes its row and code, and the phone loses the answer. The office retypes the row with a different tracking number, copies the whole row, then deletes one copy after a sheet check. The next check marks the remaining row OK and links two photos from the original delivery to it. The original send's tracking should still govern the gate, so the card goes to CHECK and the remaining row receives no photos.

On the first sight of the copied code, `markDup` takes the first copy's cells as `sentCells`, sets `sheetRow` and deletes `sendTry` (`index.html:2968`–`2970`). When one copy remains, `bindRow` takes the non-fresh path and gates the row against its own cells (`index.html:2933`, `index.html:2941`–`2945`, `index.html:2958`–`2960`). The sheet check then runs `retryLinks` (`index.html:2920`–`2922`). [Red test](../../../tests/red_review_lost_send_copied_retyped_row.js)

## Batch 6 · Reads and photos

### Medium · A discarded note changes the count on a sent card

A sent card shows one lamp. The operator adds a note saying there are two lamps, then clears it while the label read is waiting. The card keeps the blank note but takes the temporary note's two-lamp count when the read finishes. The discarded note's result should leave the original count intact.

`readAhead` builds the merge from the read's original note (`index.html:2073`–`2078`, `index.html:2092`–`2097`). `noteRead` ignores the cleared note because it matches the last completed read (`index.html:3850`–`3858`). `readBox` applies the in-flight contents and only requests a follow-up for an unsent box (`index.html:1928`, `index.html:1949`–`1957`). [Red test](../../../tests/red_review_sent_note_reverted_during_read.js)

### Medium · A new inside photo stays loose and the box auto-sends

The operator types a floor mat into Contents before adding its photo with + Camera. The new photo's own reading names the mat and the merge omits it. The card still shows the typed line, but photo 3 appears on no line and has no warning. The app auto-sends the box. The photo needs proof on its line or a warning that holds the box for a check.

`loosePhotos` builds a replacement line and an added-item flag (`index.html:2123`–`2136`). Hand-entered Contents suppress the new proof, the exact typed line suppresses `NOT IN CONTENTS`, and the flag filter suppresses the added-item flag (`index.html:1928`–`1943`). [Red test](../../../tests/red_review_typed_contents_new_photo_unflagged.js)

### Low · A reverted note pays for the same merge twice

While the finished box's first merge waits, the operator types a note and clears it. The app sends two merge requests with identical prompts, images and effort. The original request can finish the read by itself.

The first note edit queues another read in `S.again` (`index.html:1762`–`1769`, `index.html:3850`–`3858`). Clearing the note leaves that queued job in place. `pump` starts it whenever `more` exists, even after the completed read used the restored note (`index.html:1795`–`1803`). [Red test](../../../tests/red_review_note_reverted_double_merge.js)

## Verification

Each new red test failed on its intended assertion in all three runs. The slowest run took 9.93 s. Every browser test used `CHROMIUM_PATH=/usr/bin/chromium`.

The testkit smoke passed and both the app script and `Code.gs` parsed. The original suite finished with 249 passes and five failures. The two old-app tests passed individually after the round-7 fixture was available. The rollback test passed when its historical app read used the exact v39 blob at `3f893b5`. The WAIT claim, lost Update and three box-code matrix tests also passed individually.

Two existing suite failures reproduced in isolation. `v40_ui_bar_layout.js` measured 341 px of page width at a 320 px viewport. `v40_photos_purge_confirm.js` saw the saved photo removed from the photo store while the card still listed its ID at the test's immediate post-click assertion.
