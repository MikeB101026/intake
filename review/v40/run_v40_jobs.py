"""Build v40 with five Astra 6 (Codex, gpt-6-luna) jobs in parallel, each in its own git worktree beside this repo."""
import pathlib, subprocess, sys, time

REPO = pathlib.Path(__file__).resolve().parents[2]
SIDE = REPO.parent
KIT = SIDE / "intake-testkit"
CODEX = r"C:\Users\wildr\AppData\Roaming\npm\codex.cmd"
JOBS = ["ROWS", "PHOTOS", "SPEED", "UI", "TESTS"]


def main():
    jobs = sys.argv[1:] or JOBS
    procs = {}
    for job in jobs:
        wt = SIDE / f"v40-{job.lower()}"
        if not wt.exists():
            subprocess.run(["git", "-C", str(REPO), "worktree", "add", "-q", "-b", f"v40/{job.lower()}", str(wt), "main"], check=True)
        prompt = (f"You are the {job} builder for app v40. Read review/v40/RULES.md, then review/v40/JOB-{job}.md, "
                  f"and do that job completely in this folder ({wt}). An earlier run's partial work is the commit "
                  f"'WIP {job}' on this branch: keep what is right and finish the rest. Work until every id is done "
                  f"or you can say why not, with tests. Finish with review/v40/DONE-{job}.md as the rules say, then "
                  f"commit everything on this branch (do not push).")
        log = open(REPO / "review" / "v40" / f"{job}.log", "w", encoding="utf-8")
        procs[job] = (subprocess.Popen(
            [CODEX, "exec", "-m", "gpt-6-luna", "-c", "model_reasoning_effort=high", "-C", str(wt),
             "-s", "workspace-write", "--add-dir", str(KIT), "-o", str(REPO / "review" / "v40" / f"{job}.last.txt"), prompt],
            stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL), log, time.time())
        print(f"started {job} in {wt}", flush=True)
    for job, (p, log, t0) in procs.items():
        rc = p.wait()
        log.close()
        print(f"{job} done rc={rc} in {(time.time() - t0) / 60:.0f} min", flush=True)


if __name__ == "__main__":
    main()
