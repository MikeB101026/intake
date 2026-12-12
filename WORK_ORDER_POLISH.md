# Work order: make the intake app professional, thumb-friendly, and cleaner code

Written by Claude for Astra (cloud), 11 Dec 2026. Owner's words: "make the app professional and improve upon its code" and
"I want it to be ergonomic and able to keep in mind of thumb placement to make it easier to take pictures."

## Where
Cloud only (not the owner's PC). Branch `v39/polish` of MikeB101026/intake, made from `v39/slips` or main (say which).
The live page is built by `python tools/make_v39_main.py OUT` (exact-once replacements on git 258f790's index.html).
Add a new list `POLISH` the same way, applied last; add its count in `tests/v39_main_build.js`. Do not edit 258f790's
index.html. Made-up names and numbers only in tests. Never push to main, never deploy.

## 0. The job in the owner's words (11-12 Dec 2026)
"Make a new professional layout that feels fluid and ergonomic. Look at my code and see if it is possible to further
improve the user interface. We love big buttons so the outer thumb can reach without too much fuss."
So: (a) design a NEW layout for the home screen, the box cards and the photo flow; (b) review the whole UI code and list
every further UI improvement you find, doing the safe ones and listing the rest in the report; (c) big buttons everywhere
in the thumb zone. Today the home screen has the camera button mid-screen, Settings and the date top-right (hard to
reach), and Copy rows next to Send (easy to mis-tap): fix all of these.

## 1. Thumb ergonomics (the owner's main ask)
The owner holds the phone in one hand and takes photos of boxes, labels and slips all day.
- Big buttons: main buttons at least 72 px tall and full width or half width; reachable by the OUTER thumb (the corner
  of the screen away from the palm) without shifting the grip. Move Settings and the day picker down into the bottom bar or a
  bottom sheet.
- The camera / take-photo button is big (at least 72 px) and sits in the bottom thumb zone, reachable by the right
  thumb on a 6.5-inch phone. Add a setting "Left-handed" that mirrors it to the left.
- The most-used actions (Take photo, Send, Next box) live in the bottom third of the screen, in a fixed bottom bar
  with safe-area padding. Rare or risky actions (Delete, Settings) go to the top or behind a confirm, never beside Send.
- Every tap target at least 48 px, with at least 8 px between neighbours; no tiny links.
- After a photo is taken, the next likely action is already under the thumb (retake / add another / done).
- No pinch or two-hand gestures needed anywhere in the photo flow.
- Keep the camera preview and the capture button reachable without scrolling.

## 2. Professional look, fluid feel
A new, calm, modern layout: bottom navigation bar, bottom sheets instead of top menus, cards with generous space,
short smooth transitions (under 200 ms, respect reduced-motion), instant feedback on every tap, no layout jumps.
Consistent spacing scale, one type scale, one colour palette with dark and light themes, clear empty / loading / error
states, plain wording, no raw error text shown to the user, visible focus and pressed states, smooth but short motion.

## 3. Code quality
Remove dead code and duplication, name things clearly, split long functions, add short comments only where the reason is
not obvious, no behaviour change except what this order asks.

## Rules
Everything else stays the same: sends, reads, labels, proof photos, bullets, tracking check. Run the existing tests
(`tests/v39_main_*.js`, at most 2 at once) plus a new `tests/v39_main_thumb.js` checking sizes and positions of the
photo button, bottom bar and tap targets at 390x844 and 360x740. Each new test must fail on the build without POLISH.

## Report (last message)
Plain list: what changed (each replacement), test results, which tests you proved fail without the change, anything
unsure. End with "done".
