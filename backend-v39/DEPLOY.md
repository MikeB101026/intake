# Deploying backend-v39 (fast labels, 9 Dec 2026)

`backend-v39/Code.gs` is the live backend v10 (Apps Script Version 13, git 258f790) with fast labels (Version 18) and
the faster sends below: a box's labels go
with its Send and the laptop's print helper never waits for a send. It still reports `"v":10`; each `/exec` address
also shows `"labels":1`. This guide contains no access codes or other secret values.

## All three deployments, one version

The project has three web app deployments (SOURCES.md). They share one script cache (the label queue `printQ` and its
marks) and one script lock, so they must run the same version. One left on Version 13 next to this one:

- cuts the queue to its newest 100 labels on its next "Print label" (this version lets up to 400 wait): the older
  waiting labels are lost;
- hands out again labels this version marked taken or printed but has not cleared from the queue yet: they print twice;
- if the print helper uses it (#1 or #3 may be the helper's address), still makes the helper wait for each send's
  sheet write: labels are not faster.

## Go live

1. `script.google.com` → **700 Islands Intake backend** → `Code.gs`: replace its contents with `backend-v39/Code.gs`, save.
2. **Deploy → Manage deployments**: edit the first deployment → **New version** → Deploy. Note the version number.
3. Right away, edit each of the other two deployments → select that same version number (not **New version**) → Deploy.
4. Open each of the three `/exec` addresses. Each must show `"v":10` and `"labels":1`; one without `"labels":1` still
   needs step 3. Only then rely on fast labels.
5. Publish the app (`tools/make_v39_main.py`). The app also works with Version 13 (it then prints each box after its
   Send, as before), and Version 13's phones work with this backend.

## Faster sends (9 Dec 2026, same Code.gs, still `"v":10`)

Same answers and the same rows as Version 18; only less is read while a send holds the script lock.

- **Repeat check by Sheets' search** (Script property `SHEET_FIND`). **Off until you turn it on** (unset = off): the
  search was checked against a fake Sheets in tests, not against Google's own search, so the backend first checks it on
  the real sheet. After the deploy: editor → select `checkFinder` → **Run**. It makes a scratch spreadsheet (then puts it
  in the trash; the logs are only read), checks that Sheets' search finds every kind of tracking cell (hidden rows and
  columns, a filtered row, numbers in a rounded or comma format, a date, two-line cells), and that on every log it finds
  exactly the rows a whole read finds, also with 30 trackings in one search (a big send) and with a line break between
  digit groups. It sets `SHEET_FIND` = `off` first, then `on` only if all of that passed (else it stays `off`, and the
  log says why, without names or numbers). To go back at
  any time: set `SHEET_FIND` to `off` (or delete it); nothing else changes.
- **dayRows**: its photo links are read only for the rows it hands out (same answer). Keeping its answer a few seconds
  (Script property `DAY_CACHE`, seconds, at most 30) is **OFF by default: leave `DAY_CACHE` unset**. App v39's
  "Update sheet row" asks dayRows right before its update and writes the cells it didn't change back from that answer,
  so a kept answer could put an old value back over a hand edit, and older phone copies can't be changed. Only turn it
  on after adding a way for that pre-update dayRows to always read the sheet fresh (not built). dayRows never holds the
  script lock, so leaving it off costs sends nothing.
- **Step times**: editor → select `listSteps` → **Run**: the last 150 requests (printer requests left out), times in UTC,
  each step's milliseconds (`lock` = waiting for another send, `end`, `repeat`, `labels`, `write` …), `x.find` (on / off /
  whole / fell) and `x.hit` (a kept dayRows answer). No names, numbers, codes or error texts.

- **warm** (the camera's rules pre-load) also loads the rules for fast mode, which the reads use; a fast warm that fails
  never switches fast mode off. Its answer is unchanged.

The app (`tools/make_v39_main.py`) adds two things that need no backend change: a label whose medium read ahead comes
back unsure is read again at high at once while the box is still shot (Finish takes it), and while the app is open and
on screen it does a plain GET of the backend address when nothing else went there for 4 minutes (keeps Apps Script
warm). Either backend version works with it.

## Undo (backend Version 13, app cb25b9c)

1. First let the queue empty: the laptop's print helper running, wait until it has printed everything waiting (a
   minute after the last label came out). Version 13 keeps only the newest 100 labels and ignores this version's
   taken / printed marks (see above).
2. **Deploy → Manage deployments**: edit each of the three deployments → Version 13 → Deploy, one right after another.
3. Open each of the three `/exec` addresses: each must show `"v":10` and no `"labels"`.
4. Put the app back (cb25b9c).

## New day's date at size 45 (10 Dec 2026, Version 20)

The date row a send writes at the start of a new day has its date (column B) at font size 45 (sepRow_). Live on all three
deployments as Version 20 at 12:24 PM 10 Dec 2026. Undo: each deployment back to Version 19 (same code without that one line).

