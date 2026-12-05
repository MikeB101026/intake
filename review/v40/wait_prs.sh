#!/usr/bin/env bash
# Waits (up to 6 h) until each v40 job branch has a pull request from Codex Cloud (into or from v40/<job>); prints them as they arrive.
seen=""
for i in $(seq 1 360); do
  n=0
  for j in rows photos speed ui tests; do
    pr=$(gh pr list -R MikeB101026/intake --state all --json number,title,headRefName,baseRefName \
      -q "[.[] | select(.baseRefName == \"v40/$j\" or .headRefName == \"v40/$j\")] | .[0] | select(.) | \"#\(.number) \(.headRefName) -> \(.baseRefName) \(.title)\"" 2>/dev/null)
    if [ -n "$pr" ]; then n=$((n+1)); case "$seen" in *"[$j]"*) ;; *) seen="$seen[$j]"; echo "$(date +%H:%M) $j: $pr";; esac; fi
  done
  [ "$n" -ge 5 ] && { echo "ALL 5 PRs IN"; exit 0; }
  sleep 60
done
echo "timed out with $n of 5"
