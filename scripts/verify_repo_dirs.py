#!/usr/bin/env python3
"""Verify the repo dir PiInRepo resolved for every trial of a job (no model calls needed).

Usage: python3 -I scripts/verify_repo_dirs.py <job-dir>
  Produce the job with:  INSTALL_ONLY=1 scripts/run_config.sh B HELDOUT-ids.txt <out-root>
For each trial: <trial>/agent/repo-dir.json must exist, and its git HEAD must equal the task's
base_commit (tests/config.json in Harbor's task cache, ~/.cache/harbor/tasks/packages/<org>/<id>/*/).
Prints one line per task; exits 1 if any task fails.
"""
import glob
import json
import os
import sys


def base_commit(task_name):
    org, tid = task_name.split("/", 1)
    for cfg in glob.glob(os.path.expanduser(f"~/.cache/harbor/tasks/packages/{org}/{tid}/*/tests/config.json")):
        return json.load(open(cfg)).get("base_commit")
    return None


def main(job):
    bad = 0
    trials = sorted(glob.glob(os.path.join(job, "*", "result.json")))
    for res in trials:
        tdir = os.path.dirname(res)
        task = json.load(open(res)).get("task_name", "?")
        rd = os.path.join(tdir, "agent", "repo-dir.json")
        if not os.path.exists(rd):
            print(f"FAIL {task}: no repo-dir.json (resolution failed; see {tdir}/trial.log)"); bad += 1; continue
        info = json.load(open(rd))
        want = base_commit(task)
        good = want is not None and info.get("head") == want
        print(f"{'PASS' if good else 'FAIL'} {task}: {info['repo_dir']} ({info['source']}) HEAD {info.get('head', '?')[:12]} vs base_commit {str(want)[:12]}")
        bad += 0 if good else 1
    print(f"{len(trials) - bad}/{len(trials)} tasks verified")
    return 1 if bad or not trials else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
