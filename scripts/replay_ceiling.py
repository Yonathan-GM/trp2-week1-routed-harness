#!/usr/bin/env python3
"""Post-freeze replay: which refused step-ups would an "actual spend" ceiling rule have allowed?

Usage: python3 -I scripts/replay_ceiling.py [trace]   (default: traces/Best__copier-org__copier-2646.jsonl)

Reads only the committed decision records and policy/routing-policy.json. Changes nothing, makes no
model calls. The rule replayed here was chosen AFTER seeing this trace (FAILURES F-h2).

Frozen rule (router.ts step 8): refuse a step-up if
    projected = spent + (switch + steady_on_ultra × min(payback_horizon, turns_left − 1)) > ceiling.
Alternative rule: refuse a step-up only if ACTUAL spend so far ≥ FRACTION × ceiling (default 0.8).

Only the FIRST refusal the alternative rule would have allowed is a clean counterfactual: after a
step-up the trajectory changes, so later records no longer describe what would have happened. For
that first one, the extra spend is projected from the plugin's own logged estimate
(projected − spent: the switch call + the payback horizon on ultra), and the number of ultra calls
until spend would reach the gate (the ceiling) is estimated from the same per-call cost.
Nothing here says whether the task would have been solved.
"""
import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRACTION = float(os.environ.get("FRACTION", "0.8"))


def main(path):
    pol = json.load(open(os.path.join(REPO, "policy", "routing-policy.json")))
    ceiling = pol["budget"]["cost_ceiling_per_task_usd"]
    horizon = pol["estimator"]["payback_horizon_calls"]
    recs = [r for r in map(json.loads, open(path)) if r.get("event") == "decision"]
    refused = [r for r in recs if r.get("gate") == "no_switch.cost_ceiling"]
    print(f"trace: {os.path.relpath(path, REPO)}")
    print(f"ceiling ${ceiling}; alternative rule: refuse a step-up only if actual spend >= {FRACTION:.0%} of it (${FRACTION * ceiling:.3f})\n")
    print("| call | engine rule | actual spend $ | frozen projection $ | frozen rule | alternative rule |")
    print("|---|---|---|---|---|---|")
    allowed = []
    for r in refused:
        spent = r["budget"]["spent_usd"]
        ok = spent < FRACTION * ceiling
        if ok:
            allowed.append(r)
        print(f"| {r['call']} | {r.get('engine_rule')} | {spent:.4f} | {r['projected_task_usd']:.4f} | refused | {'allowed' if ok else 'refused'} |")
    print(f"\nrefused by the frozen rule: {len(refused)}; the alternative rule would allow {len(allowed)} of them.")
    if allowed:
        r = allowed[0]
        spent, proj = r["budget"]["spent_usd"], r["projected_task_usd"]
        sw = r["estimate"]["usd"]["switch"]
        per_call = (proj - spent - sw) / horizon
        to_gate = (ceiling - spent - sw) / per_call if per_call > 0 else None
        print(f"\nfirst allowed step-up: call {r['call']} (actual spend ${spent:.4f}).")
        print(f"  projected extra spend over the switch call + {horizon} ultra calls: ${proj - spent:.4f} "
              f"(switch ${sw:.4f} + ~${per_call:.4f}/call), i.e. task total ~${proj:.4f}")
        if to_gate is not None:
            print(f"  at that rate the budget gate (spend >= ${ceiling}) would fire after ~{to_gate:.0f} ultra calls "
                  f"and step back down; the task had {len(recs) - recs.index(r)} calls left in the logged run.")
        print("  Later allowed rows are not counterfactuals: the trajectory would already differ.")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO, "traces", "Best__copier-org__copier-2646.jsonl"))
