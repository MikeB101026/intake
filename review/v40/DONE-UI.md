# UI job completion

## IDs

- **LAYOUT-3 — Done.** Kept the WIP card hierarchy: full-width primary action, paired camera/print actions, More row, then confirmed danger-style Delete box. Raised the primary action to 52px; the remaining card actions meet the 44px minimum.
- **LAYOUT-5 — Done.** Kept `Print 1/N…` in More, as the owner requested.
- **LAYOUT-1 — Done.** Kept the tape-colour PHONE CAMERA control beside Send in the fixed bottom bar; QUICK CAM and PHOTOS remain at the top.
- **LAYOUT-M2 — Done.** Kept the measured bottom-bar height in the page bottom gap so the last card clears the bar as it grows or wraps.
- **FEATURES-8 / FEATURES-M3 — Done.** Kept the non-zero, tappable in-sheet, to-check, reading, and not-in-sheet day chips with status colours. Filters apply to cards from the selected day.
- **FEATURES-7 — Done.** Kept local search for customer, tracking number (including its last digits), and shipper on the selected day.
- **FEATURES-9 — Done.** Kept waiting photos as viewer buttons; the existing viewer hides box-only tools for unassigned photos.
- **FEATURES-M4 — Done.** Kept the `+N more` marker after the latest 30 waiting-photo thumbnails; the displayed count still reflects the full waiting list.
- **FEATURES-5 — Done.** Kept the per-box remembered numbered-label total and prefill when `Print 1/N…` opens.
- **LAYOUT-4 — Done.** Kept connected Settings ordered as everyday switches, printing, devices, then folded Advanced. The unconnected setup retains its setup-first order.
- **LAYOUT-M3 — Done.** Kept 16px text on the device-tab and photo-move selectors to prevent iPhone input zoom.
- **LAYOUT-M4 — Done.** Settings and photo-viewer buttons have 44px minimum targets.
- **LAYOUT-2 — Done.** Kept camera NEXT BOX and DONE at 48px minimum and camera messages in a solid banner above the photo strip.
- **FEATURES-1 — Done.** Kept the numeric proof-count input between the 44px decrement/increment controls, shown only when totals are enabled. Committing a typed value now blurs the field before the card refreshes, so the line and count stay in sync.
- **FEATURES-3 — Done.** Kept the three one-tap note phrases, appended through the existing note change path.
- **FEATURES-2 — Not implemented by design.** The owner explicitly dropped the “Same as #N” customer button.
- **FEATURES-6 — Left for ROWS.** The ROWS job owns Undo update; the More row keeps its designated insertion point.

The existing WIP work covered the listed controls; this pass preserved it and corrected the primary action height and typed-count refresh behavior.

## Tests

- Added `tests/v40_ui_card_interactions.js`: **PASS**. Checks the primary target size and typed-count update/refresh path.
- `tests/v40_ui_controls.js`: **PASS**.
- Required `tests-v38/t00_smoke.js`: **NOT RUN TO COMPLETION**. It starts but Playwright cannot launch its bundled Chromium in this sandbox (`spawn EPERM`).
- Required app script parse command: **PASS**.

## Merger notes

This UI job touched `index.html` in the card CSS and the proof-count change handler. Those sections may also be touched by other jobs; retain the 52px `.card-primary` target and the blur-before-`setProof` behavior when merging. New checks are in `tests/v40_ui_card_interactions.js`.

The requested local commit could not be created. Git needs to write `.git/worktrees/v40-ui/index.lock` under `C:\Users\wildr\SideProjects\700-islands-intake`, which is outside this workspace's allowed write roots; Git returned `Permission denied`. The completed changes remain uncommitted in this worktree.
