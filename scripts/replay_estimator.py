#!/usr/bin/env python3
"""Post-freeze replay: re-estimate every logged held-out switch with a cache-aware rule.

Usage: python3 -I scripts/replay_estimator.py [traces/*.jsonl]   (default: traces/Best__*.jsonl)

Reads only committed files: the Best decision records in traces/ and the prices in
policy/routing-policy.json. It changes nothing and makes no model calls.

The frozen estimator (plugin/routed-pi/estimator.ts) prices a switch as a cold start on the target
model: switch = P·input·cache_write_mult + E·output.

The rule replayed here was DESIGNED AFTER SEEING THESE TRACES (KNOWN_GAPS G15), so agreement on these
16 switches is not an out-of-sample test. The rule:
  - the target model is "warm" if one of its own answered calls ended within its cache_lifetime_s
    before this call started;
  - if warm, cached part = min(P, target's last prompt tokens × target's cache_coverage), and
    switch = cached·cache_read + (P − cached)·input + E·output;
  - otherwise the frozen formula.
P (prefix tokens) and E (expected output) are taken from the logged estimate, unchanged.

Actual = the list-price cost of the call the switch decided (usd_list_price.total). When that call
ended in a 429 (no usage), the next answered call on the same model is used, and it is marked.
"""
import glob
import json
import os
import sys
from datetime import datetime

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def main(paths):
    prices = json.load(open(os.path.join(REPO, "policy", "routing-policy.json")))["prices"]["models"]
    rows = []
    for path in paths:
        task = os.path.basename(path).split("__", 1)[1].rsplit(".", 1)[0]
        recs = [r for r in map(json.loads, open(path)) if r.get("event") == "decision"]
        last = {}  # model -> (end_time, prompt_tokens) of its last answered call
        for i, r in enumerate(recs):
            m = r.get("model_served")
            u = r.get("usage") or {}
            end = ts(r["t"])
            start = end - (r.get("latency_s") or 0)
            if r.get("switch") and r.get("estimate"):
                e, p = r["estimate"], prices[m]
                P, E = e["P"], e["expected_output"]
                old = e["usd"]["switch"]
                prev = last.get(m)
                warm = prev is not None and start - prev[0] < p["cache_lifetime_s"]
                if warm:
                    cached = min(P, prev[1] * p["cache_coverage"])
                    new = (cached * p["cache_read"] + (P - cached) * p["input"] + E * p["output"]) / 1e6
                else:
                    new = old
                actual, note = (r.get("usd_list_price") or {}).get("total") or 0, ""
                if not actual:
                    for nxt in recs[i + 1:]:
                        if nxt.get("model_served") == m and (nxt.get("usd_list_price") or {}).get("total"):
                            actual, note = nxt["usd_list_price"]["total"], f"429; actual from retry (call {nxt['call']})"
                            break
                rows.append({
                    "task": task, "call": r["call"], "gate": r.get("gate"), "to": m.split("/")[-1],
                    "target_warm": warm, "idle_s": round(start - prev[0], 1) if prev else None,
                    "cacheRead_reported": u.get("cacheRead"),
                    "old_usd": old, "new_usd": new, "actual_usd": actual,
                    "old_ratio": old / actual if actual else None, "new_ratio": new / actual if actual else None,
                    "note": note,
                })
            if r.get("stop_reason") not in ("error", "aborted") and (u.get("input") or u.get("cacheRead")):
                last[m] = (end, (u.get("input") or 0) + (u.get("cacheRead") or 0) + (u.get("cacheWrite") or 0))

    print("| task | call | rule | to | target warm (idle s) | cacheRead reported | old estimate $ | cache-aware $ | actual $ | old / actual | new / actual | note |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|")
    f = lambda x, n=6: "–" if x is None else f"{x:.{n}f}"
    for x in rows:
        w = f"yes ({x['idle_s']})" if x["target_warm"] else ("no" if x["idle_s"] is None else f"no ({x['idle_s']})")
        print(f"| {x['task'][:28]} | {x['call']} | {x['gate']} | {x['to'][:22]} | {w} | {x['cacheRead_reported']} | {f(x['old_usd'])} | "
              f"{f(x['new_usd'])} | {f(x['actual_usd'])} | {f(x['old_ratio'],2)} | {f(x['new_ratio'],2)} | {x['note']} |")
    for label, sel in (("target warm", [x for x in rows if x["target_warm"]]), ("target cold", [x for x in rows if not x["target_warm"]])):
        o = [x["old_ratio"] for x in sel if x["old_ratio"]]
        n = [x["new_ratio"] for x in sel if x["new_ratio"]]
        if o:
            med = lambda xs: sorted(xs)[len(xs) // 2] if len(xs) % 2 else sum(sorted(xs)[len(xs) // 2 - 1:len(xs) // 2 + 1]) / 2
            print(f"\n{label}: {len(sel)} switches; old/actual {min(o):.2f}–{max(o):.2f} (median {med(o):.2f}); "
                  f"cache-aware/actual {min(n):.2f}–{max(n):.2f} (median {med(n):.2f})")


if __name__ == "__main__":
    main(sys.argv[1:] or sorted(glob.glob(os.path.join(REPO, "traces", "Best__*.jsonl"))))
