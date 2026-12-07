# Loop 1 independent review fixes

Reviewed all eight findings from the pinned `v40/review` commit `00a302c7ca478f5da7aab10c68ec2f7457fe4aea`. Seven failed on `v40/loop` after batch 8. The eighth, `check_gone_with_edit`, failed on the pinned review snapshot and already passed on `v40/loop` with the batch 2 review fix. [Review findings](https://github.com/MikeB101026/intake/blob/00a302c7ca478f5da7aab10c68ec2f7457fe4aea/review/v40/loop/REVIEW-L1.md)

| Regression | Result |
| --- | --- |
| `append_link_cleanup_row_shift` | Append skips rows that still hold photo formulas. A row insert during inspection leaves the neighboring delivery's fields, code and links intact. The new delivery uses a clean row. `backend/Code.gs:520` |
| `cut_typed_twin` | Interrupted append recovery checks the day and compares the nearby rows with what existed before the write. An existing typed twin supplies no proof that the append wrote anything. `backend/Code.gs:1095`, `backend/Code.gs:1131` |
| `cut_row_moved_before_retry` | A confirmed partial write is remembered. If its recovered row is empty or changed on retry, the v40 response pauses the box for a check. A code written during recovery is checked against both the cells and the day. `backend/Code.gs:1155` |
| `check_gone_with_edit` | The batch 2 review fix restores the original delivery for a resend while keeping the operator's weight correction. The copied test also verifies both original photo links on the new row. `index.html:2835` |
| `lost_send_copied_retyped_row` | A duplicated code keeps the original send snapshot. When one copy remains, the app checks that row against the original snapshot before saving photos or printing a label. `index.html:2995`, `index.html:3045` |
| `sent_note_reverted_during_read` | A read for a discarded note leaves the prior completed result in place. A current note that still needs a read is queued. `index.html:1843` |
| `typed_contents_new_photo_unflagged` | The card keeps typed quantities and identifies the new photo when it has no displayed proof. The box waits for the operator's check. `index.html:1970` |
| `note_reverted_double_merge` | The queue drops the redundant note edit once the retained result covers that note. A photo read or explicit Read again request still runs. `index.html:1763`, `index.html:1814` |

The eight copied regression assertions all pass. The interrupted-write test uses the batch 8 invariant through the deliberately failed request. The four older stale-link tests cover the revised placement rule and still check that the new delivery receives only its own photos. They also verify that the emptied rows retain their links, with and without box codes.

Independent probes passed for an office insert during formula inspection, a pre-existing same-day typed twin, and a previous-day twin moved onto the target during a recovered code write. The last case records `MOVED` and leaves both rows unstamped. A browser probe also confirmed that a deliberate careful read still runs once when the operator clears the note during the original merge.

The four-worker suite passed all 306 tests with /usr/bin/chromium. The testkit smoke and app and backend parse checks also passed. [Run log](run-L1-REVIEW.txt)
