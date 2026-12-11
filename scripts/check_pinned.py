#!/usr/bin/env python3
"""Check that a configuration-A or -B trial ran exactly as pinned, with the router off.

Usage: python3 -I scripts/check_pinned.py <trial-dir> <provider/model-id> [expected-thinking=medium]

Checks (from files Harbor and Pi wrote):
  - no routed-pi output (<trial>/agent/router absent) and no "routed-pi" in pi.txt: no extension
  - the agent class was PiInRepo (config.json)
  - every assistant message was answered by the pinned model; no model change after the start
  - the session's thinking level stayed at the expected default (Pi records thinking_level_change entries)
  - Pi's session cwd equals the repo dir resolved by PiInRepo (<trial>/agent/repo-dir.json)
Note: Pi 1.8.0 transmits no reasoning effort to NVIDIA (Observation 6), so "default effort" can only be
checked as Pi's thinking level; the request itself carries no effort field.
"""
import glob
import json
import os
import sys


def main(trial, expected, thinking="medium"):
    ok = True

    def check(cond, msg):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + msg)
        ok = ok and cond

    check(not os.path.exists(os.path.join(trial, "agent", "router")), "no router output (plugin not loaded)")
    pi_txt = os.path.join(trial, "agent", "pi.txt")
    check(os.path.exists(pi_txt) and "routed-pi" not in open(pi_txt, errors="replace").read(), "pi.txt has no trace of routed-pi")
    cfg = json.load(open(os.path.join(trial, "config.json")))
    agent = json.dumps(cfg.get("agent", cfg))
    check("pi_in_repo:PiInRepo" in agent, "agent class is harbor_ext.pi_in_repo:PiInRepo")

    sessions = sorted(glob.glob(os.path.join(trial, "agent", "pi", "sessions", "*.jsonl")))
    check(len(sessions) == 1, f"one Pi session file ({len(sessions)})")
    models, thinking_levels, model_changes, cwd = set(), [], [], None
    for path in sessions:
        for line in open(path):
            r = json.loads(line)
            if r.get("type") == "session":
                cwd = r.get("cwd")
            elif r.get("type") == "model_change":
                model_changes.append(f"{r.get('provider')}/{r.get('modelId') or r.get('model')}")
            elif r.get("type") == "thinking_level_change":
                thinking_levels.append(r.get("thinkingLevel") or r.get("level"))
            m = r.get("message")
            if isinstance(m, dict) and m.get("role") == "assistant":
                models.add(f"{m.get('provider')}/{m.get('model')}")
    check(models == {expected}, f"every call answered by {expected} (saw {sorted(models)})")
    check(len(model_changes) <= 1, f"no model change after the start (model_change entries: {model_changes})")
    check(all(t == thinking for t in thinking_levels) and thinking_levels, f"thinking level stayed '{thinking}' (entries: {thinking_levels})")
    repo = json.load(open(os.path.join(trial, "agent", "repo-dir.json")))
    check(cwd == repo["repo_dir"], f"Pi session cwd {cwd!r} == resolved repo dir {repo['repo_dir']!r} ({repo['source']})")
    print("ALL CHECKS PASS" if ok else "SOME CHECKS FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
