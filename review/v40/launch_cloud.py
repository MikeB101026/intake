"""Submit the five v40 build jobs to Codex Cloud (environment "intake"), one task per job branch; prints each task URL."""
import subprocess, sys

CODEX = r"C:\Users\wildr\AppData\Roaming\npm\codex.cmd"
JOBS = sys.argv[1:] or ["ROWS", "PHOTOS", "SPEED", "UI", "TESTS"]

for job in JOBS:
    prompt = (f"You are the {job} builder for app v40 of this repo. Read review/v40/RULES.md, then review/v40/CLOUD.md "
              f"(it overrides RULES.md for the cloud), then review/v40/JOB-{job}.md, and do that job completely on this "
              f"branch, continuing from the WIP commit. Work until every id is done or you can say why not, with tests. "
              f"Write review/v40/DONE-{job}.md as the rules say and commit everything on this branch.")
    r = subprocess.run([CODEX, "cloud", "exec", "--env", "intake", "--branch", f"v40/{job.lower()}", prompt],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    print(job, "rc", r.returncode, (r.stdout + r.stderr).strip()[-400:], flush=True)
