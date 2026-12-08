#!/usr/bin/env python3
"""R4 driver (notes/pi-test-plan.md): usage and caching over one RPC session.

Sequence: prompt "Reply OK" on M1, the same again on M1, set_model M2, "Reply OK",
then get_session_stats. That is 3 LLM calls. Runs Pi through scripts/pi-shell.sh
(--mode rpc), so the key is passed by name only and never handled here.

Usage: scripts/rpc_r4.py <M1> <M2> <out_dir>
"""
import json
import os
import subprocess
import sys

m1, m2, out_dir = sys.argv[1], sys.argv[2], sys.argv[3]
repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.makedirs(out_dir, exist_ok=True)

env = dict(os.environ, PROBE_RUN_ID="R4", PROBE_MAX_REQUESTS="4")
cmd = [
    os.path.join(repo, "scripts", "pi-shell.sh"),
    "--mode", "rpc",
    "--provider", "openrouter", "--model", m1,
    "--thinking", "off",
    "-e", "/opt/pi/extensions/switch-probe.ts",
]
events = open(os.path.join(out_dir, "events.jsonl"), "w")
stderr = open(os.path.join(out_dir, "stderr.txt"), "w")
proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=stderr, env=env)


def send(obj):
    proc.stdin.write((json.dumps(obj) + "\n").encode())
    proc.stdin.flush()


def read_until(pred):
    while True:
        line = proc.stdout.readline()
        if not line:
            raise SystemExit("pi exited early; see stderr.txt")
        events.write(line.decode(errors="replace"))
        events.flush()
        try:
            rec = json.loads(line)
        except json.JSONDecodeError:
            continue
        if rec.get("type") == "message_end" and rec.get("message", {}).get("stopReason") == "error":
            msg = json.dumps(rec["message"].get("errorMessage", ""))
            if "429" in msg or "rate" in msg.lower():
                raise SystemExit(f"STOP: rate limited: {msg}")
        if pred(rec):
            return rec


def prompt(i, text):
    send({"id": f"p{i}", "type": "prompt", "message": text})
    resp = read_until(lambda r: r.get("type") == "response" and r.get("id") == f"p{i}")
    if not resp.get("success") or resp.get("data", {}).get("disposition") == "handled":
        raise SystemExit(f"prompt {i} not started: {resp}")
    read_until(lambda r: r.get("type") == "agent_settled")


try:
    prompt(1, "Reply with exactly OK.")
    prompt(2, "Reply with exactly OK.")
    send({"id": "sm", "type": "set_model", "provider": "openrouter", "modelId": m2})
    r = read_until(lambda r: r.get("type") == "response" and r.get("id") == "sm")
    print("set_model success:", r.get("success"), r.get("error", ""))
    if not r.get("success"):
        raise SystemExit("set_model failed")
    prompt(3, "Reply with exactly OK.")
    send({"id": "st", "type": "get_session_stats"})
    stats = read_until(lambda r: r.get("type") == "response" and r.get("id") == "st")
    with open(os.path.join(out_dir, "session_stats.json"), "w") as f:
        json.dump(stats.get("data"), f, indent=2)
    print(json.dumps(stats.get("data", {}).get("tokens"), indent=2))
finally:
    proc.stdin.close()
    try:
        proc.wait(timeout=30)
    except subprocess.TimeoutExpired:
        proc.kill()
