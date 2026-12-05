# JOB ROWS: no doubled, lost or wrong sheet rows (app + backend)

Read `review/v40/RULES.md` first.

Your ids (plan.json group "Stop doubled or wrong sheet rows"):
- BACKEND-2: the repeat check must look at every row of every log, not just the newest 3,000 (keep it fast: read only
  the tracking column, cache per request).
- BACKEND-1: two boxes with the same tracking number in one append must not both be written.
- BACKEND-3, BACKEND-M4, CLEAN-M1, CLEAN-M2: auto-send must not get stuck on a box already in the other person's log.
- V38-5, V38-M1: a phone must never claim another person's row as its own.
- RELIAB-M1 + owner decision: "Send all anyway" becomes **Skip**: set the repeat box(es) aside (as automatic sends
  already do) and keep sending the rest. Rename the button "Skip".
- RELIAB-2: Cancel, and marking the last repeat as sent, restart auto-send.
- CLEAN-3, FEATURES-M2, CLEAN-M4: "Update sheet row" must never overwrite edits made by hand in the sheet since the box
  was sent (compare with the row as sent; on a conflict show both and let the worker choose).
- FEATURES-M1: one card's "Update sheet row" updates only that box.
- FEATURES-6: "Undo update": after an update, the card keeps the previous cells and offers "Undo update" in its More
  row for 10 minutes (it writes the previous cells back, with the same hand-edit protection).
- V38-6, V38-M5: no watch-list customer is auto-sent while the watch list failed to load.
- V38-M3: the watch list follows rows inserted above it.
- BACKEND-6: photo links can never land on a row whose box changed during upload.

Main code: index.html send / plan / update / autoSend / watch-list code; backend/Code.gs append, dupes, update,
watch functions. The UI job is restyling card buttons at the same time: keep your button changes to labels and
data-act handlers, not layout.
