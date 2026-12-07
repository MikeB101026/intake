# Loop 1 batch 7

| Finding | Change |
| --- | --- |
| `other-day-needs-check` | The bar counts blocked boxes on other days and opens the day shown. Send and Update for the day on screen keep priority. `index.html:3690` |
| `check-filter-stays` and `check-tap-shows` | The bar uses a temporary checking filter and scrolls the first card into view. The filter ends as soon as the day's checks are resolved. The operator's own filter and search are restored. `index.html:3649`, `index.html:3869` |
| `repeat-bar-layout` | Send has its own flex rule. The repeat panel can scroll within a capped height, and each confirmation gets a full-width wrapping button. `index.html:159` |
| `refusal-unseen` | Claim and repeat refusals appear in a notice just above the action bar, where the worker can read them while viewing the card. `index.html:51`, `index.html:3366` |
| `delete-card-confirm` | Delete card shows the confirmation in that card's warning panel and brings the question into view. `index.html:3472`, `index.html:3950` |
| `double-tap` | Attach, Keep and Not this box run one at a time on each card, including the read and confirmation started by an Attach hint. `index.html:3878` |
| `attach-list-320` | Attach buttons wrap long tracking values inside the card. `index.html:86` |

Eight supplied cases failed for the reported reasons before the patch. All eight and the 17 focused existing tests passed after it. `r_R28_bar` now verifies that the bar on yesterday's screen offers the older day with a check. It taps through to that day and still checks the exact on-day message.

The repeat panel and Attach refusal also passed independent checks at 320 × 568.

The first full run caught a regression in `v40_rows_changed_elsewhere`. A field edit on a gone row with photos already saved stays on that row's day because there is no Update destination. A gone row with photos still waiting continues to appear in the earlier-day prompt. The existing regression test keeps its original assertions.

The final four-worker run passed all 286 tests. The testkit smoke and app script parse passed. [Run log](run-L1-B7.txt)
