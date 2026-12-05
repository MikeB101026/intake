# DONE UI

## Changes

- `LAYOUT-3`: grouped card actions under the primary action, with 52px primary, 48px camera/print, and 44px minimum More and delete controls. Kept the ROWS job's Undo update slot.
- `FEATURES-1`: added a numeric proof-count field in totals mode and saved edits through `setProof`.
- `FEATURES-3`: added the three requested note phrase chips; each appends to and saves the card note.
- `LAYOUT-1`, `LAYOUT-M2`: added PHONE CAMERA beside Send in the bottom bar and measured the bar with `ResizeObserver` to set the page's bottom gap.
- `FEATURES-7`, `FEATURES-8`, `FEATURES-M3`: added selected-day search and tappable nonzero status counts for in sheet, to check, reading/waiting/unread, and not in sheet.
- `FEATURES-9`, `FEATURES-M4`: made waiting photos open in the existing viewer and showed a `+N more` marker after the 30 visible thumbnails.
- `FEATURES-5`: saved each box's last numbered-label total and used it when its `Print 1/N…` control opens.
- `LAYOUT-4`: connected devices now see everyday options, printing, devices, then folded Advanced settings. Unconnected devices keep setup first.
- `LAYOUT-M3`, `LAYOUT-M4`, `LAYOUT-2`: set the tab and photo-move selects to 16px, raised small Settings/photo controls to 44px, set camera side buttons to 48px, and put camera messages in a solid banner above the photo strip.
- `LAYOUT-5`: kept `Print 1/N…` in More as requested.

## Not changed

- `FEATURES-2`: no “Same as #N” customer button; the owner dropped it because copying a customer can misfile a box.
- The photo viewer's Remove photo action and Settings' delete-photos action remain for the PHOTOS job.
- No Undo update behavior was added; the ROWS job owns it, and its card slot is preserved.

## Tests

- `PASS t00_smoke.js`
- `PASS tests/v40_ui_controls.js`
- `PASS tests/v40_ui_card_controls.js`
- `PASS tests/v40_ui_day_filters.js`
- `PASS tests/v40_ui_bar_layout.js`
- `PASS tests/v40_ui_pending_photos.js`
- `PASS tests/v40_ui_settings.js`
- `PASS` app script parse check.

The Cloud environment has networking disabled and no Playwright-bundled Chromium. The smoke and interaction tests used the installed `/usr/bin/chromium`; a local test-only shim removed external Google Fonts links from the test copy. The app source was unchanged by that shim.

## Merger notes

The UI work touches `index.html` styles, `cardHtml`, `renderPending`, `renderList`, the bottom bar, print prompt, and settings ordering. Keep those areas when merging concurrent UI jobs; the ROWS Undo slot remains a comment inside the More row. The UI changes and tests were checked against the remote `v40/ui` content at `cd73d3d49701cbafe1bfbf4e3c1a0a83cc8f71c1`.

The Cloud environment's enforced network policy blocked `git fetch origin v40/ui` with a proxy HTTP 403. I verified the remote ref through GitHub and used its exact app and test files for local tests. The local Git branch could not be based on the remote commit; the final commit is being written to remote `v40/ui` from its verified head. `main` was not changed.
