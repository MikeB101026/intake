# Where the 700 Islands Intake code lives (checked 4 Dec 2026)

| Part | Where | Notes |
|---|---|---|
| Phone app (v39) | GitHub `MikeB101026/intake`, branch `main`: `index.html`, `sw.js`, `manifest.webmanifest` | Served at https://mikeb101026.github.io/intake/ (GitHub Pages from `main`). Live page = `main` byte for byte. |
| Backend | Apps Script project "700 Islands Intake backend" (Drive id `1GITQ--bZhoRojnQcV6ztmsOaFt3kUCcNsTcdotk1Q7OToR0B7OGIDcdW`) | Copied here as `backend/Code.gs` + `backend/appsscript.json`. Head = deployed Version 13 (3 Dec 2026, 11:48 AM). |
| Printer program (`print_agent`) | Only on the laptop DESKTOP-LVB6U2E | Not on GitHub, not in Drive. |
| Unmerged work | Branch `origin/claude/no-lost-photos-v38` (26 Nov 2026) | 13 commits of v38 fixes, its own backend v10, `backend/DEPLOY.md`, ~100 tests in `tests/`. Forked from v37; never merged into `main`. |

## The three backend deployments (all on Version 13)

| # in Manage deployments | Address starts | Used by |
|---|---|---|
| 1 | `AKfycbx-449xhPAO…` | Not in any app version on GitHub. Possibly the printer program or a phone with a typed-in address. |
| 2 | `AKfycbzc4O3X7wfmCO…` | **The phone app's built-in address** (`DEFAULT_BACKEND` in `index.html`, since 26 Oct 2026). |
| 3 | `AKfycbyeRTWaHKF3…` | Not in any app version on GitHub. Same guess as #1. |

A phone uses a different address only if one was typed in the app's Settings → Backend address.

Other Apps Script projects in the account (not part of the app): "Camera test (old, not used)", an empty "Untitled project",
"Recorded Macros" (2022 sheet macros), "Historical Data".

## Test ground (set up 4-5 Dec 2026)
- Test app: https://mikeb101026.github.io/intake-test/ (repo MikeB101026/intake-test, built with `tools/make_test_build.py`;
  own phone storage, own offline cache, red TEST bar).
- Test backend: Apps Script "700 Islands Intake backend TEST" in Drive folder "700 Islands Intake TEST"; web app
  `AKfycbxN2JLG…/exec` (doGet answers `"app":"700 Islands Intake backend TEST"`). Writes only to the TEST LOG sheet
  (a copy of the live log) and the TEST Photos folder. Its access code is a separate test code Michael chose.
