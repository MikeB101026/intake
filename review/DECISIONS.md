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
