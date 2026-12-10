"""Turn backend/Code.gs into the TEST backend's code, so it can never write to the live log or the live photo folder.

The TEST Apps Script project ("700 Islands Intake backend TEST") keeps the TEST sheet and TEST photo folder ids in its
own DEFAULTS. This tool takes those two ids from the TEST project's CURRENT code (copied out of its editor into a file),
so no id is stored in this repo, and makes exactly the changes the TEST copy has always had:
  - a "*** TEST COPY ***" line at the top
  - DEFAULTS.SHEET_ID and DEFAULTS.PHOTO_FOLDER_ID = the TEST ones
  - doGet answers app "700 Islands Intake backend TEST"
Every replacement must match exactly once, and the result must not contain the live ids, or nothing is written.

Usage: python tools/make_test_backend.py CURRENT_TEST_CODE OUT_FILE
"""
import pathlib, re, sys

SRC = pathlib.Path(__file__).resolve().parent.parent / "backend" / "Code.gs"
HEADER = " * *** TEST COPY *** writes only to the TEST LOG sheet and the TEST Photos folder (700 Islands Intake TEST in Drive).\n *\n"


def one(pattern, text, what):
    found = re.findall(pattern, text, flags=re.M)
    if len(found) != 1:
        sys.exit(f"stop: {what} found {len(found)} times, expected once")
    return found[0]


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    cur = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8").replace("\r\n", "\n")
    src = SRC.read_text(encoding="utf-8").replace("\r\n", "\n")
    if "TEST COPY" not in cur or "700 Islands Intake backend TEST" not in cur:
        sys.exit("stop: the current code given is not the TEST project's code")
    test_sheet = one(r"^\s*SHEET_ID: '([^']+)'", cur, "the TEST SHEET_ID")
    test_folder = one(r"^\s*PHOTO_FOLDER_ID: '([^']+)'", cur, "the TEST PHOTO_FOLDER_ID")
    live_sheet = one(r"^\s*SHEET_ID: '([^']+)'", src, "SHEET_ID in backend/Code.gs")
    live_folder = one(r"^\s*PHOTO_FOLDER_ID: '([^']+)'", src, "PHOTO_FOLDER_ID in backend/Code.gs")
    if test_sheet == live_sheet or test_folder == live_folder:
        sys.exit("stop: the TEST ids are the live ones")
    out = src
    if not out.startswith("/**\n"):
        sys.exit("stop: backend/Code.gs does not start with its header comment")
    out = "/**\n" + HEADER + out[len("/**\n"):]
    one(r"^(\s*SHEET_ID: ')[^']+(',)", out, "the SHEET_ID line")
    out = re.sub(r"^(\s*SHEET_ID: ')[^']+(',)", lambda m: m.group(1) + test_sheet + m.group(2) + "   // TEST LOG copy, never the live log", out, flags=re.M)
    one(r"^(\s*PHOTO_FOLDER_ID: ')[^']+(',)", out, "the PHOTO_FOLDER_ID line")
    out = re.sub(r"^(\s*PHOTO_FOLDER_ID: ')[^']+(',)", lambda m: m.group(1) + test_folder + m.group(2), out, flags=re.M)
    one(r"app: '700 Islands Intake backend'", out, "doGet's app name")
    out = out.replace("app: '700 Islands Intake backend'", "app: '700 Islands Intake backend TEST'")
    if live_sheet in out or live_folder in out:
        sys.exit("stop: a live id is still in the result")
    pathlib.Path(sys.argv[2]).write_text(out, encoding="utf-8", newline="\n")
    print(f"TEST backend written to {sys.argv[2]} ({len(out)} chars)")


if __name__ == "__main__":
    main()
