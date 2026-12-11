#!/usr/bin/env python3
"""Check a routed-pi decisions.jsonl against the plugin's commitments.

Usage: python3 -I tests/check_trace.py <decisions.jsonl> [--heldout]
  --heldout  also fail if any test-only switch was set (held-out Best runs must use none).
Exit 0 = all checks pass; prints one line per check.
"""
import json
import sys

POLICY_TIERS = None


def main(path, heldout):
    recs = [json.loads(l) for l in open(path) if l.strip()]
    ok = True

    def check(cond, msg):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + msg)
        ok = ok and cond

    check(bool(recs) and recs[0].get("event") == "plugin_loaded", "first record is plugin_loaded")
    loaded = recs[0] if recs else {}
    print(f"     plugin {loaded.get('plugin_version')} · policy {loaded.get('policy_version')} · engine {loaded.get('engine')} · mode {loaded.get('mode')} · test_switches {loaded.get('test_switches')}")
    if heldout:
        ts = loaded.get("test_switches") or {}
        check(all(v is None for v in ts.values()), "held-out: every test-only switch is off")

    calls = [r for r in recs if r.get("event") == "decision"]
    check(len(calls) > 0, f"{len(calls)} decision records (one per LLM call)")
    check(all(r.get("usage") is not None for r in calls), "every decision record has the provider-reported usage")
    check([r["call"] for r in calls] == list(range(1, len(calls) + 1)), "calls numbered 1..n with no gaps")

    switches = [r for r in calls if r.get("switch")]
    print(f"     switches: {len(switches)} at calls {[r['call'] for r in switches]}")
    by_call = {r["call"]: r for r in calls}
    for r in switches:
        prev = by_call.get(r["call"] - 1)
        if prev is not None:
            check(prev.get("stop_reason") not in ("error", "aborted"),
                  f"call {r['call']}: switch only after a successful turn (previous stop_reason={prev.get('stop_reason')})")
        if r.get("gate") != "start_tier":
            est = r.get("estimate") or {}
            usd = est.get("usd") or {}
            check("stay" in usd and "switch" in usd, f"call {r['call']}: switch has stay and switch estimates")
        check(r.get("effort_set") is not None, f"call {r['call']}: effort set explicitly after the switch ({r.get('effort_set')})")
        if r.get("effort_sent") is not None:
            sent = r["effort_sent"]
            sent = sent.get("effort") if isinstance(sent, dict) else sent
            check(str(sent) == str(r.get("effort_effective") or r.get("effort_set")),
                  f"call {r['call']}: effort sent ({sent}) == effort set ({r.get('effort_effective') or r.get('effort_set')})")
        else:
            tr = r.get("effort_transport") or {}
            if tr.get("supportsReasoningEffort") is False and not tr.get("thinkingFormat"):
                print(f"NOTE call {r['call']}: effort set to {r.get('effort_set')} but Pi transmits no effort for this model "
                      f"(compat.supportsReasoningEffort=false); the provider uses its default")
            else:
                check(False, f"call {r['call']}: payload carried no effort field although the model's compat says it should")
        if r.get("payload_model") and r.get("model_served"):
            check(r["model_served"].endswith(str(r["payload_model"])), f"call {r['call']}: payload model {r['payload_model']} reached the provider ({r['model_served']})")

    decided = [r for r in calls if r.get("gate") not in ("start_tier", "no_decision", "routing_off")]
    check(all(r.get("estimate") for r in decided), f"every routed decision ({len(decided)}) logs a stay/switch estimate")
    after_fail = [r for r in calls if r.get("gate") == "no_switch.after_failed_turn"]
    print(f"     decisions kept by 'no switch after a failed turn': {len(after_fail)}")
    # budget gate (policy 1.2.0+): every decision record carries the budget state
    if str(recs[0].get("policy_version", "0")) >= "1.2.0":
        keys = {"spent_usd", "ceiling_usd", "reached", "gate"}
        check(all(keys <= set((r.get("budget") or {}).keys()) for r in calls), "every decision record logs the budget state (spent, ceiling, reached, gate)")
        fired = [r["call"] for r in calls if (r.get("budget") or {}).get("gate")]
        print(f"     budget gate fired at calls {fired[:10]}{'…' if len(fired) > 10 else ''}" if fired else "     budget gate did not fire")
        for r in calls:
            if (r.get("budget") or {}).get("gate") == "budget.ceiling_reached":
                check(not r.get("switch"), f"call {r['call']}: no step-up after the ceiling")
    print("ALL CHECKS PASS" if ok else "SOME CHECKS FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    sys.exit(main(args[0], "--heldout" in sys.argv))
