# Owner decisions for v40 (Michael, 4 Dec 2026)

Feedback from the floor
- Biggest slow-downs: small card buttons, and waiting for reads ("read takes too long" is the main read problem).

Decisions
- "Send all anyway" → turn it into **Skip**: set the repeat box aside and keep sending the rest.
- v38 branch → **port the good parts** and its tests; skip what conflicts with the MARC-tab work.
- Fast mode (2x price) → **only when the worker is waiting** on the card; normal speed for reads done ahead while shooting.
- Boxes with more than 15 photos → **upload every photo to Drive** and link them all.
- Old photos on the phone → cleared **by hand** in Settings, with a "Tap again" confirmation. No automatic clearing.
- Card changes wanted: **bigger buttons + More row**, **type a count**, **note phrase buttons**.
- Card change NOT wanted: "Same as #N" customer button.

Still open (defaults if not answered): sheet check every 30 s vs 2 min when idle (keep 30 s), the shared limit on link
requests (keep), Print 1/N… stays on the card's More row.

## Dec 5 2026 (after the ROWS/TESTS review)
- UI job: redo it locally (the cloud result's index.html was cut to 100 lines on its way to GitHub; PR #1 closed, branch kept).
- printPeek (BACKEND-M2): keep it safe. Without the access code a print check still works but cannot mark the printer
  online; with the code, it can. Nothing the laptop's printer program does today may break.
- Auto-send after 3 failures in a row: pause until the app is reopened (do not save auto-send = off). Hold the failing
  box with its error shown on its card so clean boxes behind it still go out.

## Dec 7 2026
- Box-code column BK on the live log → **yes** ("Yes, you can make a bk column", 8:10 AM ET). It is made by `setup()`
  during the live install, not by hand: MAIN LOG (MBS) and MARC end at column BJ (62 columns) today, so setup() adds
  BK to each, titles it "APP BOX ID - do not edit", hides it and protects it with a warning only.
- The bug loop is stopped (8:04 AM ET, "Stop now"): the owner tests the test app as it is and decides live from that.
  The 9 kinds the fuzzers flagged this morning are saved unsorted in SideProjects\fuzz-run\tests\fuzz-found.
