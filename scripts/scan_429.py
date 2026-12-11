#!/usr/bin/env python3
"""Find rate-limit (HTTP 429) events in a Harbor job of the Pi agent.

Usage: python3 -I scripts/scan_429.py <job-dir> <log.jsonl>
  Appends one JSONL line per 429 event to <log.jsonl>:
    {job, trial, task, source, attempt, delay_ms, message}
  Prints, one per line, the task ids (without the "org/" prefix) whose run was KILLED by rate limits:
  Pi's own retries ran out on a 429 (`auto_retry_end` with success false and a 429 final error),
  or Harbor recorded an exception mentioning 429. These are infrastructure failures; the run script
  re-runs them after a back-off. Tasks that met 429s but recovered are logged, not re-run.

Sources read (all written by Harbor / Pi, nothing else):
  <trial>/agent/pi.txt     Pi JSON event stream: auto_retry_start / auto_retry_end
  <trial>/result.json      task name, exception_info
  <trial>/agent/router/429.jsonl   (Best only) the plugin's after_provider_response 429 records
"""
import glob
import json
import os
import re
import sys

RATE = re.compile(r"\b429\b|rate[ -]?limit|too many requests", re.I)


def scan(job, log_path):
    killed = []
    with open(log_path, "a") as log:
        for trial in sorted(glob.glob(os.path.join(job, "*", "result.json"))):
            tdir = os.path.dirname(trial)
            r = json.load(open(trial))
            task = (r.get("task_name") or "").split("/")[-1]
            base = {"job": os.path.basename(job.rstrip("/")), "trial": os.path.basename(tdir), "task": task}
            dead = False
            pi_txt = os.path.join(tdir, "agent", "pi.txt")
            if os.path.exists(pi_txt):
                for line in open(pi_txt, errors="replace"):
                    if '"auto_retry' not in line:
                        continue
                    try:
                        ev = json.loads(line)
                    except ValueError:
                        continue
                    msg = str(ev.get("errorMessage") or ev.get("finalError") or "")
                    if ev.get("type") == "auto_retry_start" and RATE.search(msg):
                        log.write(json.dumps({**base, "source": "pi.auto_retry_start", "attempt": ev.get("attempt"),
                                              "delay_ms": ev.get("delayMs"), "message": msg[:300]}) + "\n")
                    if ev.get("type") == "auto_retry_end" and ev.get("success") is False and RATE.search(msg):
                        log.write(json.dumps({**base, "source": "pi.auto_retry_end", "message": msg[:300]}) + "\n")
                        dead = True
            plugin_log = os.path.join(tdir, "agent", "router", "429.jsonl")
            if os.path.exists(plugin_log):
                for line in open(plugin_log):
                    log.write(json.dumps({**base, "source": "plugin.after_provider_response",
                                          **json.loads(line)}) + "\n")
            exc = json.dumps(r.get("exception_info") or "")
            if RATE.search(exc):
                log.write(json.dumps({**base, "source": "harbor.exception_info", "message": exc[:300]}) + "\n")
                dead = True
            if dead:
                killed.append(task)
    return killed


if __name__ == "__main__":
    for t in scan(sys.argv[1], sys.argv[2]):
        print(t)
