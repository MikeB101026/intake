# Loop 1 batch 5

| Finding | Change |
| --- | --- |
| `attach_purge` | Attach resets link proof for a recovered row and sends the full photo set, including the known Drive files that were cleared from the phone. `index.html:2386`, `index.html:2404` |
| `resend_removed` | Removing or moving a photo drops its Drive ID from the box's saved and local ID records. Link acknowledgments arriving during the removal cannot put the ID back. `index.html:2768`, `index.html:4062` |
| `free_slot` | The save fills a vacated link slot from the box's known Drive files. The card counts the files outside its row using the exact linked IDs. `index.html:2684`, `index.html:3583` |
| `photo_lost_removed` | Upload and removal use the same stable name. When the upload answer was lost, the backend resolves the name inside the photo folder and drops only the matching links on the coded row. The write still resolves and gates the row under lock after the Drive operations. `index.html:2679`, `index.html:4062`, `backend/Code.gs:708` |
| `full_move` | The viewer stores the source card, destination card, and photo in one transaction. On quota failure the source stays visible and the viewer reports the error. `index.html:627`, `index.html:4077` |
| Stale link proof during purge | The confirmation resolves the current stamped rows and checks their links in batches. A missing, ambiguous, or unconfirmed row leaves the photo on the phone. `index.html:4334`, `index.html:4349` |

The five copied tests and the added `v40_loop_purge_stale_links` all reproduced their stated failures before the patch and passed after it. The purge confirmation fixture now supplies a real stamped row and a live link, matching the new safety check. The Drive retry source assertion checks that both upload and removal use the shared per-photo filename.

Additional probes confirmed that a storage failure leaves the original card and all three sheet links intact, that a failed row lookup keeps both photos, and that an unsaved shot on another phone's card survives purge and saves when the connection returns.

The four-worker run passed 277 tests and timed out in the legacy-late browser test. The isolated rerun required by the work order passed, verifying all 278 tests. The testkit smoke and app and backend parse checks passed. [Run log](run-L1-B5.txt)
