#!/usr/bin/env python3
"""Find rate-limit (HTTP 429) events in a Harbor job of the Pi agent.

Usage: python3 -I scripts/scan_429.py <job-dir> <log.jsonl> [status.jsonl]
  Appends one JSONL line per 429 event to <log.jsonl>:
    {job, trial, task, source, attempt, delay_ms, message}
  Prints, one per line, the task ids (without the "org/" prefix) whose trial ENDED because of rate
  limits ("rate_limited"):
    - Pi's own retries ran out on a 429 (`auto_retry_end` with success false), or
    - the session's LAST assistant message is stopReason "error" with a 429 message, or
    - Harbor recorded an exception mentioning 429.
  (A 25%-of-turns rule for trials that hit the turn cap was used briefly on 2026-12-11 and dropped the
  same day: the cap now counts working turns only, harbor_ext/turn_cap.ts, FAILURES F-h1.)
  These are infrastructure failures, not model failures: the run script re-runs them later at -n 1.
  Tasks that met 429s but recovered are logged, not re-run.
  Also printed (re-run once the same way): "infra_failed" trials, which failed before their first
  model call (no assistant message and a Harbor exception: install / network error). Rule 2026-12-11,
  A, B and Best alike; never counted as pass or fail.
  If status.jsonl is given, appends one line per trial: {job, trial, task, status, reward, n_429},
  status "rate_limited" or "completed", plus turns / turns_429 / working_turns (from the session) /
  rate_limited_reason, and turn_counter (<trial>/agent/turn-counter.json from turn_cap.ts, if any). scripts/collect_results.py reads it.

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


def scan(job, log_path, status_path=None):
    killed = []
    with open(log_path, "a") as log:
        for trial in sorted(glob.glob(os.path.join(job, "*", "result.json"))):
            tdir = os.path.dirname(trial)
            r = json.load(open(trial))
            task = (r.get("task_name") or "").split("/")[-1]
            base = {"job": os.path.basename(job.rstrip("/")), "trial": os.path.basename(tdir), "task": task}
            dead = False
            reason = None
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
            last = None
            turns = turns_429 = working = 0
            for sess in glob.glob(os.path.join(tdir, "agent", "pi", "sessions", "*.jsonl")):
                for line in open(sess, errors="replace"):
                    try:
                        m = json.loads(line).get("message")
                    except ValueError:
                        continue
                    if isinstance(m, dict) and m.get("role") == "assistant":
                        last = m
                        turns += 1
                        if m.get("stopReason") not in ("error", "aborted"):
                            working += 1
                        if m.get("stopReason") == "error" and RATE.search(str(m.get("errorMessage") or "")):
                            turns_429 += 1
            if dead:
                reason = "pi_retries_exhausted"
            if last and last.get("stopReason") == "error" and RATE.search(str(last.get("errorMessage") or "")):
                log.write(json.dumps({**base, "source": "pi.session_last_message",
                                      "message": str(last.get("errorMessage"))[:300]}) + "\n")
                dead = True
                reason = reason or "last_message_429"
            tc_path = os.path.join(tdir, "agent", "turn-counter.json")
            turn_counter = json.load(open(tc_path)) if os.path.exists(tc_path) else None
            plugin_log = os.path.join(tdir, "agent", "router", "429.jsonl")
            if os.path.exists(plugin_log):
                for line in open(plugin_log):
                    log.write(json.dumps({**base, "source": "plugin.after_provider_response",
                                          **json.loads(line)}) + "\n")
            exc = json.dumps(r.get("exception_info") or "")
            if RATE.search(exc):
                log.write(json.dumps({**base, "source": "harbor.exception_info", "message": exc[:300]}) + "\n")
                dead = True
                reason = reason or "harbor_exception_429"
            infra = (not dead) and turns == 0 and bool(r.get("exception_info"))
            if infra:
                reason = "infra_failed_before_first_model_call:" + str((r.get("exception_info") or {}).get("exception_type"))
            if dead or infra:
                killed.append(task)
            if status_path:
                log.flush()
                n429 = sum(1 for l in open(log_path) if json.loads(l).get("trial") == base["trial"]
                           and json.loads(l).get("job") == base["job"])
                reward = ((r.get("verifier_result") or {}).get("rewards") or {}).get("reward")
                with open(status_path, "a") as st:
                    st.write(json.dumps({**base, "status": "rate_limited" if dead else "infra_failed" if infra else "completed",
                                         "reward": reward, "n_429": n429, "turns": turns,
                                         "turns_429": turns_429, "working_turns": working,
                                         "rate_limited_reason": reason, "turn_counter": turn_counter}) + "\n")
    return killed


if __name__ == "__main__":
    for t in scan(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None):
        print(t)
