# JOB UI: card layout, new buttons, main screen and Settings (index.html only)

Read `review/v40/RULES.md` first. The owner's other main complaint is **small card buttons**. The agreed look is the
layout preview (described below); keep the app's existing colours, fonts and CSS tokens.

Open card (cardHtml and its CSS), LAYOUT-3:
- Main action first, full width, at least 52px tall: "Send to sheet" / "Looks good" / "Update sheet row" (whichever
  applies today).
- Next row, two equal buttons at least 48px: "+ Camera" and "Print label".
- A "More" row (small label "MORE", buttons at least 44px): Read again, No (TOTAL) / Add (TOTAL), Print 1/N…
  (LAYOUT-5: keep it here). The ROWS job adds "Undo update" to this row; leave a clear spot for it.
- "Delete box" alone on the right at the end, danger style, confirmation as today.
- FEATURES-1: on each photo-proof contents line, the count is a number field you can tap and type (inputmode numeric)
  between − and + (both 44px); typing updates the line's (N TOTAL) like the buttons do.
- FEATURES-3: under "Note for Claude", one-tap phrase chips that append to the note: "Damaged box",
  "Count by colour", "Opened by customs" (a short const list so more can be added).
- Owner decision: NO "Same as #N" customer button (FEATURES-2 dropped).

Main screen:
- LAYOUT-1: the bottom bar gets a PHONE CAMERA button (tape colour) to the right of Send, same height, so the next box
  never needs scrolling up. Keep QUICK CAM and PHOTOS at the top.
- LAYOUT-M2: the bottom padding of the page matches the bar's real height, so the last card is never hidden.
- FEATURES-8, FEATURES-M3: under the day title, count chips: "N in sheet", "N to check", "N reading", "N not in sheet"
  (only non-zero ones; colours as the card status badges).
- FEATURES-7: a search box under the chips that filters the day's cards by customer or the last digits of tracking.
- FEATURES-9: tapping a waiting (unsorted) photo opens it full size in the photo viewer.
- FEATURES-M4: the waiting-photo count and thumbnails agree past 30.
- FEATURES-5: the print pop-up remembers the last label count used for numbered labels per box.

Settings, LAYOUT-4: when this device is already connected, everyday switches come first (sort/read on DONE, auto-send,
totals, full-quality photos), then Printing (auto-print, labels per box), then Devices, then an "Advanced" section that
starts folded: backend address, access code, Save and test, high effort. When NOT connected, keep today's order.

Small fixes: LAYOUT-M3 (16px text on the tab and move-photo drop-downs so iPhone doesn't zoom), LAYOUT-M4 (Settings and
photo-viewer buttons at least 44px), LAYOUT-2 (camera NEXT BOX / DONE at least 48px tall; camera errors in a solid
banner above the photo strip instead of over the picture).

The PHOTOS job changes the photo viewer's Remove button and the Settings delete button; leave those two alone.
