# Review brief: 700 Islands Intake (read this first)

READ-ONLY JOB. Do not edit, create, move or delete any file in the repo, do not run git commands that change
anything, do not deploy, and do not call any network address (no backend calls, no Anthropic calls).

## What the app is
A phone web app used on the warehouse floor to log incoming packages into a Google Sheet.
- The worker shoots photos of each box (shipping label + contents). The backend sends them to Claude
  (Haiku 5.5 sorts label vs inside photos; Opus 5.5 in fast mode reads label and contents), the app shows a card
  per box, and "Send" writes the row(s) into the sheet. Duplicate tracking numbers are refused across every log.
- "Print label" queues a label job; a printer program on a laptop (not in this repo, not available) prints it on a
  Dymo-style D520 printer through OpenOffice. Labels carry MBS (Michael's main log) or MRK (Marc's log).
- Devices link with a 6-digit pairing number; each device gets its own access code (hashed in Script properties).

## Users
- Michael (owner), Android, logs into tab MAIN LOG (MBS).
- Marc, iPhone Safari, logs into tab MARC (MRK). Recent iPhone audit found 7 open problems:
  photos on iOS < 17.2, the "ALREADY LOGGED" stop blocking later auto-sends, storage lost after the phone sleeps,
  a Safari photo bug after page reload, QUICK CAM giving black/grainy shots on iPhone, keeping the screen awake,
  typing on the card fields.

## The code
- `index.html` (~2,360 lines, all HTML/CSS/JS in one file), `sw.js` (service worker, cache name intake-v39),
  `manifest.webmanifest`. Served by GitHub Pages from `main`: https://mikeb101026.github.io/intake/ (version v39).
- `backend/Code.gs` (~725 lines): Google Apps Script web app (backend v10, deployed as Apps Script Version 13).
  Uses SpreadsheetApp, DriveApp, PropertiesService, UrlFetchApp (Anthropic Messages API, prompt caching).
- Unmerged branch `claude/no-lost-photos-v38` (26 Nov 2026), checked out read-only at
  `C:\Users\wildr\SideProjects\700-islands-intake-v38`: 13 commits of v38 photo/duplicate/row-safety fixes forked
  from v37, its own backend v10 (different from the live v10), `backend/DEPLOY.md` and ~100 tests in `tests/`.
  It was never merged, so live v39 lacks it.

## Constraints for any proposal
- Stays a single static page on GitHub Pages + one Apps Script backend (no new servers, no build step unless the
  benefit is large and you say so).
- Apps Script limits matter: ~6 min per call, UrlFetch and Sheets call quotas, 30 simultaneous executions,
  Script properties size limits. Every Sheets/Drive/Properties call is slow (tens to hundreds of ms).
- Claude API cost matters (fast mode costs 2x). Phone data and battery matter.
- Nothing may lose a box, a photo, or write a row twice. Rows in the sheet can be edited by hand at any time.

## What to return
Your final message must be ONLY a JSON object (no prose around it):
{"area": "<your area>", "summary": "<3-6 sentences>", "findings": [
  {"id": "<AREA>-<n>", "title": "...", "category": "bug|performance|efficiency|cleanup|security|ux|feature|reliability",
   "severity": "high|medium|low", "files": ["index.html:123-140", ...],
   "evidence": "<what the code does now, quoting short snippets>",
   "proposal": "<concrete change>", "benefit": "<what gets better, with numbers when you can estimate them>",
   "effort": "S|M|L", "risk": "<what could break>"}]}
Be specific: every finding must point at real lines. Go through the code thoroughly; up to 30 findings, but
each must be solid, not vague.
