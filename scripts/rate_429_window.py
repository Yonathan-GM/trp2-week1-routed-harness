#!/usr/bin/env python3
"""429 rate of a config's calls inside a time window (to test whether a parallel run raises it).

Usage: python3 -I scripts/rate_429_window.py <runs/CONFIG> <start-ISO> <end-ISO>
Counts assistant messages (each is one provider response) in every trial session under <runs/CONFIG>
by their timestamp, and how many of them were 429 errors.
"""
import glob, json, os, sys
from datetime import datetime


def ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp() * 1000


def main(root, start, end):
    a, b = ts(start), ts(end)
    n = n429 = 0
    for sess in glob.glob(os.path.join(root, "*", "*", "agent", "pi", "sessions", "*.jsonl")):
        for line in open(sess, errors="replace"):
            try:
                m = json.loads(line).get("message")
            except ValueError:
                continue
            if not isinstance(m, dict) or m.get("role") != "assistant" or not isinstance(m.get("timestamp"), (int, float)):
                continue
            if a <= m["timestamp"] < b:
                n += 1
                if m.get("stopReason") == "error" and "429" in str(m.get("errorMessage")):
                    n429 += 1
    mins = (b - a) / 60000
    print(json.dumps({"window": [start, end], "minutes": round(mins, 1), "responses": n, "errors_429": n429,
                      "rate_429": round(n429 / n, 3) if n else None, "responses_per_min": round(n / mins, 2) if mins else None}))


if __name__ == "__main__":
    main(*sys.argv[1:4])
