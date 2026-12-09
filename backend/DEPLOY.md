# Deploying backend v11

Deploy `backend/Code.gs` as one Apps Script version, then point all three existing web app deployments at that same version. This guide contains no access codes or other secret values.

## Before you deploy: the watch list

The code's built-in watch-list place (`WATCH_RANGE` B9070:B9110, `WATCH_START` 9070) is years out of date: on 7 Dec
2026 the watch list sat at B10075 on the live MAIN LOG (MBS), and boxes ran past row 9,400. With only the built-in place,
every send to MAIN LOG fails with "Not enough empty rows above the watch list block (row 9070)" (this happened on the
TEST copy, 7 Dec). Before deploying, open **Project Settings → Script properties** and check that `WATCH_RANGE` and
`WATCH_START` point at the real watch list block (the names in column B at the bottom of MAIN LOG (MBS)). Or, better,
name the block in the sheet: select the watch list cells in column B → **Data → Named ranges** → `WATCH_LIST`. A named
range moves with the rows the office inserts; v11 uses it first, and creates it from `WATCH_RANGE` when that property
is set.

## Deploy

1. Open `script.google.com` → **My projects** → **700 Islands Intake backend**. Open **Deploy → Manage deployments** and confirm the project lists the three existing web app deployments. Use those deployments; do not create a fourth address.
2. Open `Code.gs`, replace its contents with this repository's `backend/Code.gs`, and save.
3. In **Deploy → Manage deployments**, edit the first deployment, choose **New version**, and deploy. Record the version number Apps Script assigns.
4. Edit each of the other two deployments and select that exact version number. Do not choose **New version** again. The three deployments must show the same version number and their existing `/exec` addresses remain unchanged.

## Check all three addresses

Open each existing `/exec` address in a browser. Each must return JSON containing `"ok":true` and `"v":11`. Compare all three; a single old version means that deployment still needs editing. Deploy the backend before the v40 app so existing v39 phones keep their legacy photo-upload behavior while the new app turns on exact Drive-ID confirmation after its ping refreshes the cached version. Then open the app's Settings and save the existing connection. It should report backend v11.

## Turn on box codes (once, after the deploy)

Box codes tell the app which sheet row is each box's own (a hidden column, BK by default, headed "APP BOX ID - do not edit"). Until they are on, v40 phones only send: photos and Updates wait on the phone.

1. In the script editor, select `setup` in the function menu and click **Run**. Open **Execution log**. It must end with `Box codes: ready (MAIN LOG (MBS), MARC)`. If it says `NOT turned on`, it lists the first filled cells of column BK: that column must be empty below row 1 on every log tab (move whatever is there, then run `setup` again).
2. Open each of the three `/exec` addresses again. Each must now show `"ids":1` as well as `"v":11`.
3. Only then install app v40 on the phones. Phones still on v39 keep working; their new rows get box codes too.

Do not edit, sort or clear column BK by hand. Copying a whole row copies its code: the app then asks which of the two rows is the box's.

## Holds (no extra step)

"Hold box" on a card makes the box's row solid red (A to BJ) with the reason in a note on its customer cell; "Release hold" puts the row's own colors back. It needs no new column and no setup: it works once box codes are on (`"hold":1` shows beside `"ids":1` at each `/exec` address). The red is `#ff0000`; to use a lighter red, add the Script property `HOLD_COLOR` (for example `#ff6666`; a value that isn't `#rrggbb` or `#rgb` is ignored). Holds made before a change of `HOLD_COLOR` still release correctly. The app keeps one `HOLD_…` Script property per box on hold, plus `HOLDS_DONE`: leave them alone.

## Speed update (9 Dec 2026, no extra step)

The backend still reports `"v":11`. Each `/exec` address now also shows `"many":1` (the app can send a box's labels in one request, `printAddMany`) and `"printLock"`. A stand-alone script (opened from **My projects**, not from the sheet's **Extensions → Apps Script**) shows `"printLock":"script"`: Apps Script gives it no document lock, so labels still share the script lock with sends, as before (sends now hold it for less time). A script bound to the sheet shows `"printLock":"document"`: labels then have their own lock and no longer wait behind sends; there, during the minutes when one deployment still runs the old version, a label sent through it and one sent through an updated address could change the queue at the same moment, so update all three before printing resumes.

Keep a local record of the Apps Script version number and which three deployments were updated. Do not copy access codes into the record.

## Roll back

In **Deploy → Manage deployments**, edit each of the same three deployments and select the prior known-good version from its Version menu. Deploy each edit, then open all three existing `/exec` addresses and confirm they report the prior version. Keep all three on the same version during rollback. v40 phones then only send (photos and Updates wait on the phone) until v11 is back; the box codes in column BK stay where they are and are used again after the re-upgrade.
