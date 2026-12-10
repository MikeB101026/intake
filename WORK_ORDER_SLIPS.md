# Work order: packing slips and invoices (labels that are slips, several slips or invoices in a box)

Written by Claude (Opus 5.5) for Astra 6 (gpt-6-luna), 10 Dec 2026. Owner's words: "THERE ARE TIMES WHERE THE LABEL IS
THE PACKING SLIP AND INFO NEEDS TO BE PULLED OFF OF THEM, SOMETIMES MULTIPLE PACKING SLIPS OR INVOICES TOO. WE WILL NEED
THIS FOR THE LIVE, BUT MAKE SURE TO TEST IT FIRST." Owner's choices (multiple choice):
- Pull off: items and quantities, the customer name, invoice included, order / PO numbers.
- Several slips or invoices: tell them apart automatically — different order numbers = separate orders (all lines
  added); same order number = pages or copies of one order (never counted twice); a slip and an invoice for the same
  order = one order (counted once).
- Make every case work and test each.

## Where

You run in Codex Cloud on branch `v39/slips` of MikeB101026/intake (owner: cloud agents only, not his PC or laptop). Paths below are the owner's PC; in the cloud use the repo root. Install what the tests need (playwright + its Chromium, as `tests/` expects) if the environment lacks it. Commit your work on the branch.

- Worktree `C:\Users\wildr\SideProjects\v39-fast` (branch v39-fast). The live page is built by
  `python tools/make_v39_main.py OUT`: exact-once text replacements (lists FAST, READ, WARM, PROOF, BULLETS, ANDROID)
  on git 258f790's index.html. Add a new list `SLIPS` the same way (applied after the others), and give it its count
  in `tests/v39_main_build.js` like the others. Do not edit 258f790's index.html itself.
- The prompts are in 258f790's index.html: `RULES` (CONTENTS RULES section), `mainPrompt` (the full read, the fallback
  path), `LABEL_PROMPT`, `ITEM_PROMPT`, `MERGE_PROMPT`; the combining code is `readAhead()`, the full-read path is the
  function around `mainPrompt(` (about line 1354), card chips use `b.badges`.
- Tests: `tests/v39_main_*.js` with `tests/lib_loop_oldphones.js` (find how its fake backend answers the `claude` op
  and script answers per prompt). Run node with `NODE_PATH=C:\Users\wildr\SideProjects\intake-testkit\node_modules`,
  at most 2 tests at once (this PC is short on memory). Do not commit (the worktree's git folder is outside your
  sandbox); list your changes in the report. Never push or deploy. No real photos or customer data exist for you
  here: use made-up names and numbers in tests.

## What to change

1. **Each inside photo's read (ITEM_PROMPT)** also returns, for a packing slip, invoice or receipt, a `doc` object:
   `{"kind":"slip"|"invoice"|"slip_invoice", "order":"<order / PO / invoice number as printed, or ''>",
   "page":"<'1 OF 2' when printed, else ''>", "ship_to":"<ship-to / customer name in CAPS, or ''>",
   "priced":true|false}`; `doc` is null for anything else. Keep `slip` and `invoice` as they are (old answers without
   `doc` must still work).
2. **The label read (LABEL_PROMPT)**: when the label paperwork is also a slip or invoice, also return
   `paperwork_order` (its order / PO number, or '') and keep `paperwork_items`.
3. **Combining (MERGE_PROMPT + readAhead)**: pass every document's kind, order, page and lines (the label paperwork
   too, as a document with its order) and replace "that separate slip wins" with these rules:
   - documents are grouped by order number (compare ignoring spaces, dashes and leading # / zeros);
   - different orders: every order's lines are in the contents, in document order;
   - the same order seen more than once (pages, copies, a slip plus its invoice, the label paperwork plus a separate
     slip): each product line once; pages of one order add up their different lines; for a line on two copies take
     the larger quantity, never the sum;
   - a document with no order number: if its lines match another document's lines it is a copy of it; otherwise it
     is its own order;
   - item photos attach to their slip line and never add to its quantity; an item on no document gets its own line
     with the flag "NOT ON SLIP — <ITEM>";
   - when unsure whether two documents are the same order, keep both orders' lines and add the flag
     "2 SLIPS — SAME ORDER? CHECK COUNTS".
   When there is only one inside photo and it is a slip, and there is also label paperwork, the combine step must
   still run (today's one-photo shortcut skips it).
4. **The full read (mainPrompt + the CONTENTS RULES text in RULES)**: the same rules in words, so a box read the
   old way gives the same contents.
5. **Customer**: when the label read gives no customer (empty, or a "cut off / not shown" answer), use the ship-to
   name from a slip or invoice and add the flag "CUSTOMER FROM PACKING SLIP — CHECK". Never replace a customer the
   label gives. If two documents name different ship-to names, add the flag "SLIPS NAME DIFFERENT CUSTOMERS".
6. **Invoice included**: true when any document is priced (as now); the operator's "NO INVOICE" note still wins.
7. **Order / PO chips**: each distinct order number becomes a badge "ORDER <number>" on the card (b.badges), never
   written to the sheet. At most 6; then "+N MORE ORDERS".
8. Keep everything else the same: the tracking check, read-ahead timing, the photo proof lines (each contents line's
   photos), the bullets format, sends, labels.

## Tests (new file `tests/v39_main_slips.js`, scripted Claude answers)

Each case checks the card's Contents lines and quantities, its proof photos, invoice, customer, flags and badges:
1. label paperwork is the slip (no inside photos) → its lines, ORDER badge.
2. label paperwork slip + a separate slip photo of the SAME order → lines once (not doubled).
3. label paperwork slip + a separate slip of a DIFFERENT order → both orders' lines.
4. two slips, different orders, plus item photos → all lines, photos attached, no extra quantity.
5. a 2-page slip of one order (page 1 OF 2, 2 OF 2) → lines of both pages, none twice.
6. a slip and a priced invoice for the same order → lines once, INVOICE INCLUDED.
7. two copies of the same slip, no order number printed → lines once.
8. label with no customer + slip with ship-to → customer from slip + flag; label with a customer → unchanged.
9. one inside photo that is a slip + label paperwork of another order → combine runs, both orders.
10. an old-style item answer without `doc` → same contents as today.
11. the full-read path (read-ahead failed) gets the new rules text (check the prompt sent).
Also run v39_main_build, v39_main_read_ahead, v39_main_read_ahead_edges, v39_main_proof_sync, v39_main_bullets.
Each new case must fail on the build without SLIPS (say which ones you checked that way).

## Report (your last message)

Plain list: what changed (each replacement), test results, which cases you proved fail without the change, anything
unsure. End with "done".
