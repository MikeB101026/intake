# JOB SPEED: faster reads and a faster, sturdier app

Read `review/v40/RULES.md` first. The owner's main complaint is **reads take too long**; that comes first.

Your ids:
- BACKEND-7 + owner decision: fast mode (2x price) only when the worker is WAITING on the card (a read after Finish,
  or Read again); reads done ahead while shooting use normal speed. The app tells the backend which one (new optional
  request field; old phones keep today's behaviour).
- BACKEND-M1: one Claude error must not switch fast mode off for an hour; only the "account can't use fast mode" error.
- FEATURES-4, FEATURES-M5: one "Read again" must not make every later read of that box high effort / expensive.
- PERF-4: sort all of a box's photos in ONE backend request instead of one per photo (backend accepts a list; old
  single-photo requests keep working).
- PERF-M3: decode each photo once and reuse it for resize, crops and the copy sent to Claude.
- PERF-5: after a restart, resize photos a few at a time, not all at once.
- PERF-1, RELIAB-M3: opening the app does not load every stored photo blob; load photo data when shown or needed.
- PERF-M4: a screen update re-renders only the cards that changed.
- RELIAB-7: card edits save as you type (debounced ~700 ms, like the curNote field) and on pagehide.
- RELIAB-9: failed reads retry by themselves when signal returns (online / visibilitychange), a few tries each.
- PERF-7, RELIAB-12: the service worker serves the cached shell at once and refreshes it in the background; it never
  caches error responses or serves HTML for a missing icon/manifest.
- PERF-2, PERF-M2: Google Fonts never hold up the first screen (non-blocking load, system fallback).
- CLEAN-M3: a failed connection check is not taken for "very old backend".
- PERF-6: keep the 30-second sheet check (owner keeps it), but skip it while the page is hidden.

Measure before/after where you can (e.g. number of backend requests and decodes per 4-photo box in the test kit) and
put the numbers in your DONE file. Main code: index.html read/sort/encode pipeline, render, IndexedDB load, timers;
sw.js; backend/Code.gs read/sort/claude call functions.
