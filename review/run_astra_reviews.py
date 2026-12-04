"""Run the six read-only Astra 6 (Codex, gpt-6-luna) reviews in parallel; each writes review/astra/<AREA>.json."""
import pathlib, subprocess, sys, time

REPO = pathlib.Path(__file__).resolve().parent.parent
OUT = REPO / "review" / "astra"
CODEX = r"C:\Users\wildr\AppData\Roaming\npm\codex.cmd"

JOBS = {
    "PERF": "Phone app speed and efficiency in index.html and sw.js: start-up time, rendering and DOM work, "
            "photo capture/resize/compression and upload size, memory, localStorage/IndexedDB use, timers and "
            "polling, number of backend round trips per box, service-worker caching. Estimate the gain of each change.",
    "CLEAN": "Code cleanup of index.html and sw.js: dead or unreachable code, duplicated logic, compatibility code "
             "for old app/backend versions that can now go (live backend is v10, app v39), oversized functions, "
             "unclear names, inconsistent error handling, and whether/how to split the single file without a build "
             "step. Propose a safe cleanup order.",
    "RELIAB": "Bugs and reliability in index.html and sw.js, with iPhone Safari first: give a concrete fix for each "
              "of the 7 known iPhone problems in the brief, then any other way a box or photo can be lost, sent "
              "twice, stuck, or shown wrong (offline, sleep, reload, two devices, races, storage full).",
    "BACKEND": "backend/Code.gs: Apps Script efficiency (batching Sheets/Drive/Properties calls, LockService, "
               "CacheService, quotas, execution time), correctness of append/dupes/update/dayRows/photos/print queue, "
               "security of tokens and pairing, and Claude API cost (model choice, prompt caching, max_tokens, fast "
               "mode). Cross-check every action against how index.html calls it.",
    "LAYOUT": "Screen and button layout in index.html for a worker on a warehouse floor using one hand: map every "
              "screen (camera, box list, card, settings, linking, printing) and every button on it, then propose "
              "where buttons should sit (thumb reach, size, grouping, order, colour, what is hidden in menus vs "
              "always visible), fewer taps per box, clearer states and errors, readable cards. Describe each change "
              "exactly (which element, from where to where) and include a small ASCII sketch for the main screens.",
    "FEATURES": "New buttons and functions in the spirit of the existing one-tap fixes such as the card's "
                "\"No (TOTAL)\" button (index.html around lines 1918-1925), \"Print 1/N\", \"Read again\", \"Looks "
                "good\": find the edits a worker still has to type or repeat by hand (quantities, names, notes, "
                "re-reads, re-prints, corrections after Send, search, end-of-day checks, undo) and propose new "
                "one-tap buttons or settings for them. For each: where it goes, what it does to the card and the "
                "sheet row, and which existing code it builds on. Also list anything half-built or hidden in the "
                "code that could be finished.",
    "V38": "Compare the unmerged branch at C:\\Users\\wildr\\SideProjects\\700-islands-intake-v38 with main (this "
           "repo). For each v38 fix: is the problem still present in live v39, does it conflict with the v39 MARC-tab "
           "work or the live backend v10, and how should it be brought in (port, rewrite, or drop)? Also say whether "
           "its tests/ can be made to run against main and what they would need.",
}

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    only = sys.argv[1:] or list(JOBS)
    procs = {}
    for area in only:
        prompt = (f"Read review/REVIEW-BRIEF.md first and follow it exactly. Your area is {area}: {JOBS[area]} "
                  f"Use \"{area}\" as the area name and id prefix.")
        log = open(OUT / f"{area}.log", "w", encoding="utf-8")
        procs[area] = (subprocess.Popen(
            [CODEX, "exec", "-m", "gpt-6-luna", "-c", "model_reasoning_effort=high", "-C", str(REPO), "-s", "read-only",
             "-o", str(OUT / f"{area}.json"), prompt],
            stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL), log, time.time())
        print(f"started {area}", flush=True)
    for area, (p, log, t0) in procs.items():
        rc = p.wait()
        log.close()
        print(f"{area} done rc={rc} in {(time.time() - t0) / 60:.1f} min", flush=True)

if __name__ == "__main__":
    main()
