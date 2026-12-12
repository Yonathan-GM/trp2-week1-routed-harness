#!/usr/bin/env python3
"""Collect A / B / Best results on the held-out ids into one table (RESULTS.md material).

Usage:
  python3 -I scripts/collect_results.py [--root runs] [--ids runs/heldout-ids.txt]
         [--configs A,B,Best] [--unsolvable sigma67__ytmusicapi-909_interface]
         [--out-json results.json] [--out-md results.md] [--traces-dir traces]

Reads only files Harbor, Pi, our harness and the plugin wrote (nothing is estimated here except the
list-price cost, which uses policy/routing-policy.json "prices", sourced in notes/prices.md):
  <root>/<cfg>/<cfg>-<stamp>-r<round>-a<attempt>/<trial>/result.json     reward, phase times, exception
  <trial>/agent/pi/sessions/*.jsonl        per-call usage, model, stopReason, latency (measure_trial.py)
  <trial>/agent/turn-counter.json          working / 429 / total turns (harbor_ext/turn_cap.ts)
  <trial>/agent/router/receipt.json        Best: switches, judge + sub-task overhead
  <trial>/agent/router/decisions.jsonl     Best: plugin_loaded (test switches must all be off)
  <root>/<cfg>/trial_status.jsonl          completed / rate_limited / infra_failed (scan_429.py)

A "completed" attempt with no verifier reward (stopped by us, shutdown) is reported as "interrupted".

Counting rule (user, 2026-12-11; KNOWN_GAPS G6): a task's COUNTED attempt is its first attempt that
ended normally (status "completed"). If no attempt did, the task is reported with the last attempt's
status (rate_limited / infra_failed / interrupted) and counted as neither pass nor fail. Every
attempt is listed in the appendix.

Exit code 2 if a held-out Best trace has a non-null test switch, or an id/config has no attempt at all
(both would break Results integrity).
"""
import argparse
import glob
import importlib.util
import json
import os
import statistics
import sys
import tempfile
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
_spec = importlib.util.spec_from_file_location("measure_trial", os.path.join(HERE, "measure_trial.py"))
measure_trial = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(measure_trial)
ts = measure_trial.ts
_spec2 = importlib.util.spec_from_file_location("scan_429", os.path.join(HERE, "scan_429.py"))
scan_429 = importlib.util.module_from_spec(_spec2)
_spec2.loader.exec_module(scan_429)


def load_jsonl(path):
    if not os.path.exists(path):
        return []
    out = []
    for line in open(path, errors="replace"):
        line = line.strip()
        if line:
            try:
                out.append(json.loads(line))
            except ValueError:
                pass
    return out


def session_messages(trial):
    for path in sorted(glob.glob(os.path.join(trial, "agent", "pi", "sessions", "*.jsonl"))):
        for rec in load_jsonl(path):
            yield rec


def priced_usage(trial, prices):
    """List-price cost of every assistant call in the session, by the model that answered it."""
    split = Counter()
    unpriced = Counter()
    model_changes = 0
    for rec in session_messages(trial):
        if rec.get("type") == "model_change":
            model_changes += 1
        m = rec.get("message")
        if not isinstance(m, dict) or m.get("role") != "assistant":
            continue
        u = m.get("usage") or {}
        key = f'{m.get("provider")}/{m.get("model")}'
        p = prices.get(key)
        if not p:
            unpriced[key] += 1
            continue
        split["uncached_in_usd"] += ((u.get("input") or 0) + (u.get("cacheWrite") or 0) * p.get("cache_write_mult", 1.0)) * p["input"] / 1e6
        split["cached_in_usd"] += (u.get("cacheRead") or 0) * p["cache_read"] / 1e6
        split["output_usd"] += (u.get("output") or 0) * p["output"] / 1e6
    return dict(split), dict(unpriced), model_changes


def call_latencies(trial, answered_only=False):
    """Per-call latency. answered_only drops calls that ended with stopReason error (429s and other
    failed attempts): they return in ~1-2 s with no tokens and would pull the median down."""
    lat = []
    for rec in session_messages(trial):
        m = rec.get("message")
        if isinstance(m, dict) and m.get("role") == "assistant" and m.get("timestamp") and rec.get("timestamp"):
            if answered_only and m.get("stopReason") == "error":
                continue
            lat.append(ts(rec["timestamp"]).timestamp() - m["timestamp"] / 1000)
    return lat


def turn_counts(trial):
    tc_path = os.path.join(trial, "agent", "turn-counter.json")
    if os.path.exists(tc_path):
        c = json.load(open(tc_path))
        return {"turns": c.get("total_turns"), "working_turns": c.get("working_turns"),
                "turns_429": c.get("error_429_turns"), "stopped_by": c.get("stopped_by"), "turn_source": "turn-counter.json"}
    turns = t429 = working = 0
    for rec in session_messages(trial):
        m = rec.get("message")
        if isinstance(m, dict) and m.get("role") == "assistant":
            turns += 1
            sr = m.get("stopReason")
            if sr == "error" and "429" in str(m.get("errorMessage") or ""):
                t429 += 1
            if sr not in ("error", "aborted"):
                working += 1
    return {"turns": turns, "working_turns": working, "turns_429": t429, "stopped_by": None, "turn_source": "session"}


def plugin_info(trial):
    rdir = os.path.join(trial, "agent", "router")
    if not os.path.isdir(rdir):
        return None
    info = {"loaded": False}
    for rec in load_jsonl(os.path.join(rdir, "decisions.jsonl")):
        if rec.get("event") == "plugin_loaded":
            info.update(loaded=True, plugin_version=rec.get("plugin_version"), policy_version=rec.get("policy_version"),
                        engine=rec.get("engine"), test_switches=rec.get("test_switches"),
                        git_commit=(rec.get("build_info") or {}).get("git_commit"))
            break
    rpath = os.path.join(rdir, "receipt.json")
    if os.path.exists(rpath):
        r = json.load(open(rpath))
        info.update(switches=r.get("switches"), overhead_usd=((r.get("routing_overhead") or {}).get("usd") or 0) + ((r.get("subtasks") or {}).get("usd") or 0),
                    subtask_attempts=(r.get("subtasks") or {}).get("attempts"),
                    est_if_pinned_to_A_usd=r.get("estimated_cost_if_pinned_to_A_usd"),
                    budget_gate=r.get("budget_gate"))
    return info


def attempt_record(cfg, job_dir, trial, status_by_trial, prices):
    r = json.load(open(os.path.join(trial, "result.json")))
    name = os.path.basename(trial.rstrip("/"))
    task = (r.get("task_name") or "").split("/")[-1]
    st = status_by_trial.get((os.path.basename(job_dir), name), {})
    m = measure_trial.summarise(trial)
    cost, unpriced, model_changes = priced_usage(trial, prices)
    pl = plugin_info(trial)
    status_value = st.get("status") or ("unknown_no_status_line" if r.get("exception_info") is None else "unknown_with_exception")
    reason = st.get("rate_limited_reason")
    if status_value == "completed" and m.get("reward") is None:
        # ended without a verifier result (stopped by us, shutdown, cancelled): same rule as rate_limited
        status_value, reason = "interrupted", "no verifier result" + (f" ({(r.get('exception_info') or {}).get('exception_type')})" if r.get("exception_info") else "")
    rec = {
        "config": cfg, "task": task, "job": os.path.basename(job_dir), "trial": name,
        "started_at": r.get("started_at"),
        "status": status_value,
        "status_reason": reason,
        "exception": (r.get("exception_info") or {}).get("exception_type"),
        "reward": m.get("reward"), "wall_s": m.get("wall_s"), "agent_execution_s": m.get("agent_execution_s"),
        "llm_calls": m.get("llm_calls"), "models": m.get("models"),
        "tokens_uncached_in": m.get("tokens_uncached_in"), "tokens_cache_read": m.get("tokens_cache_read"),
        "tokens_cache_write": m.get("tokens_cache_write"), "tokens_out": m.get("tokens_out"),
        "cache_hit_rate": m.get("cache_hit_rate"), "median_call_latency_s": m.get("median_call_latency_s"),
        **turn_counts(trial),
        "cost_split_usd": {k: round(v, 6) for k, v in cost.items()}, "unpriced_calls": unpriced,
        "cost_usd": round(sum(cost.values()), 6),
        "switches": (pl or {}).get("switches") if pl and pl.get("switches") is not None else max(model_changes - 1, 0),
        "plugin": pl,
        "_latencies": call_latencies(trial),
        "_latencies_answered": call_latencies(trial, answered_only=True),
        "_trial_dir": trial,
    }
    if pl and pl.get("overhead_usd"):
        rec["cost_usd_incl_overhead"] = round(rec["cost_usd"] + pl["overhead_usd"], 6)
    return rec


def collect(root, cfg, prices):
    base = os.path.join(root, cfg)
    if not os.path.isdir(base) and glob.glob(os.path.join(root, f"{cfg}-*")):
        base = root  # evidence folders that hold the jobs directly (runs/A-retry3)
    status = {}
    for s in load_jsonl(os.path.join(base, "trial_status.jsonl")):
        status[(s.get("job"), s.get("trial"))] = s
    attempts = []
    for job in sorted(glob.glob(os.path.join(base, f"{cfg}-*"))):
        if not os.path.isdir(job):
            continue
        if not any(k[0] == os.path.basename(job) for k in status):
            # older job without status lines: classify it now with the run script's own rule
            with tempfile.TemporaryDirectory() as td:
                scan_429.scan(job, os.path.join(td, "429.jsonl"), os.path.join(td, "status.jsonl"))
                for s in load_jsonl(os.path.join(td, "status.jsonl")):
                    status[(s.get("job"), s.get("trial"))] = {**s, "status_source": "scan_429 at collect time"}
        for res in sorted(glob.glob(os.path.join(job, "*", "result.json"))):
            attempts.append(attempt_record(cfg, job, os.path.dirname(res), status, prices))
    attempts.sort(key=lambda a: a.get("started_at") or "")
    return attempts


def pick(attempts_for_task):
    for a in attempts_for_task:
        if a["status"] == "completed":
            return a, "counted"
    return (attempts_for_task[-1], "not_counted") if attempts_for_task else (None, "missing")


def totals(rows):
    """rows: counted rows (status completed). Sums and per-passed figures."""
    n = len(rows)
    passed = [r for r in rows if (r.get("reward") or 0) >= 1.0]
    split = Counter()
    for r in rows:
        for k, v in (r.get("cost_split_usd") or {}).items():
            split[k] += v
    overhead = sum(((r.get("plugin") or {}).get("overhead_usd") or 0) for r in rows)
    cost = sum(split.values()) + overhead
    cr = sum(r.get("tokens_cache_read") or 0 for r in rows)
    prompt = cr + sum((r.get("tokens_uncached_in") or 0) + (r.get("tokens_cache_write") or 0) for r in rows)
    lat = [x for r in rows for x in r.get("_latencies", [])]
    lat_ok = [x for r in rows for x in r.get("_latencies_answered", [])]
    walls = [r["wall_s"] for r in rows if r.get("wall_s") is not None]
    np = len(passed)
    return {
        "tasks_counted": n, "passed": np,
        "cost_usd": round(cost, 6), "overhead_usd": round(overhead, 6),
        "cost_per_passed_usd": round(cost / np, 6) if np else None,
        "cost_per_passed_split_usd": {k: round(v / np, 6) for k, v in split.items()} if np else None,
        "cache_hit_rate": round(cr / prompt, 3) if prompt else None,
        "median_call_latency_s": round(statistics.median(lat), 2) if lat else None,
        "median_answered_call_latency_s": round(statistics.median(lat_ok), 2) if lat_ok else None,
        "median_wall_s": round(statistics.median(walls), 1) if walls else None,
        "total_wall_s": round(sum(walls), 1),
        "switches": sum(r.get("switches") or 0 for r in rows),
        "llm_calls": sum(r.get("llm_calls") or 0 for r in rows),
        "turns_429": sum(r.get("turns_429") or 0 for r in rows),
        "working_turns": sum(r.get("working_turns") or 0 for r in rows),
    }


def fmt(x, nd=4):
    if x is None:
        return "–"
    if isinstance(x, float):
        return f"{x:.{nd}f}"
    return str(x)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default="runs")
    ap.add_argument("--ids", default="runs/heldout-ids.txt")
    ap.add_argument("--configs", default="A,B,Best")
    ap.add_argument("--unsolvable", default="sigma67__ytmusicapi-909_interface",
                    help="comma-separated ids the oracle cannot pass (KNOWN_GAPS G9); shown, excluded from the 'solvable' totals")
    ap.add_argument("--policy", default=os.path.join(REPO, "policy", "routing-policy.json"))
    ap.add_argument("--out-json")
    ap.add_argument("--out-md")
    ap.add_argument("--traces-dir", help="write traces/<cfg>__<task>.jsonl: Best decision records + task_outcome")
    ap.add_argument("--heldout", action="store_true", help="enforce held-out checks (test switches off, every id present)")
    a = ap.parse_args()

    prices = json.load(open(a.policy))["prices"]["models"]
    ids = [l.split("#")[0].strip().split("/")[-1] for l in open(a.ids)]
    ids = [i for i in ids if i]
    unsolvable = {u for u in a.unsolvable.split(",") if u}
    configs = [c for c in a.configs.split(",") if c]
    problems = []

    table, appendix = {}, []
    for cfg in configs:
        atts = collect(a.root, cfg, prices)
        appendix += atts
        for tid in ids:
            mine = [x for x in atts if x["task"] == tid]
            row, how = pick(mine)
            table[(cfg, tid)] = (row, how, len(mine))
            if how == "missing":
                problems.append(f"{cfg} {tid}: no attempt found")
            if cfg.startswith("Best") and row and a.heldout:
                pl = row.get("plugin") or {}
                sw = pl.get("test_switches") or {}
                if not pl.get("loaded"):
                    problems.append(f"{cfg} {tid}: no plugin_loaded record")
                if any(v is not None for v in sw.values()):
                    problems.append(f"{cfg} {tid}: test switch set in a held-out trace: {sw}")

    summary = {}
    for cfg in configs:
        counted = [table[(cfg, t)][0] for t in ids if table[(cfg, t)][1] == "counted"]
        solv = [r for r in counted if r["task"] not in unsolvable]
        not_counted = {t: table[(cfg, t)][0]["status"] for t in ids if table[(cfg, t)][1] == "not_counted"}
        summary[cfg] = {"all_ids": totals(counted), "solvable_ids": totals(solv), "not_counted": not_counted,
                        "missing": [t for t in ids if table[(cfg, t)][1] == "missing"]}

    def clean(r):
        return {k: v for k, v in r.items() if not k.startswith("_")} if r else None

    out = {"root": a.root, "ids": ids, "unsolvable": sorted(unsolvable), "configs": configs,
           "per_task": [{"config": c, "task": t, "how": table[(c, t)][1], "n_attempts": table[(c, t)][2], **(clean(table[(c, t)][0]) or {})}
                        for c in configs for t in ids],
           "summary": summary, "appendix_all_attempts": [clean(x) for x in appendix], "problems": problems}

    md = []
    md.append("| id | config | status | reward | attempts | working turns | 429 turns | calls | uncached in | cached in | output | list $ | wall s | switches |")
    md.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for t in ids:
        for c in configs:
            r, how, n = table[(c, t)]
            flag = " (oracle fails, G9)" if t in unsolvable else ""
            if not r:
                md.append(f"| {t}{flag} | {c} | MISSING | – | 0 | – | – | – | – | – | – | – | – | – |")
                continue
            status = r["status"] if how == "counted" else f"{r['status']} (not counted)"
            cost = r.get("cost_usd_incl_overhead", r.get("cost_usd"))
            md.append(f"| {t}{flag} | {c} | {status} | {fmt(r.get('reward'),1)} | {n} | {fmt(r.get('working_turns'))} | {fmt(r.get('turns_429'))} | "
                      f"{fmt(r.get('llm_calls'))} | {fmt(r.get('tokens_uncached_in'))} | {fmt(r.get('tokens_cache_read'))} | {fmt(r.get('tokens_out'))} | "
                      f"{fmt(cost)} | {fmt(r.get('wall_s'),0)} | {fmt(r.get('switches'))} |")
    md.append("")
    md.append("| config | ids | passed/counted | not counted | list $ total | $ per passed (uncached / cached / output) | cache hit | median s/call (answered) | median s/call (incl. failed attempts) | median wall s | switches | 429 turns |")
    md.append("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for c in configs:
        for label, key in ((f"all {len(ids)}", "all_ids"), (f"{len([i for i in ids if i not in unsolvable])} solvable", "solvable_ids")):
            s = summary[c][key]
            sp = s.get("cost_per_passed_split_usd") or {}
            split = f"{fmt(s.get('cost_per_passed_usd'))} ({fmt(sp.get('uncached_in_usd'))} / {fmt(sp.get('cached_in_usd'))} / {fmt(sp.get('output_usd'))})" if sp else "–"
            nc = ", ".join(f"{k.split('__')[0]}:{v}" for k, v in summary[c]["not_counted"].items()) or "–"
            md.append(f"| {c} | {label} | {s['passed']}/{s['tasks_counted']} | {nc} | {fmt(s['cost_usd'])} | {split} | {fmt(s['cache_hit_rate'],3)} | "
                      f"{fmt(s['median_answered_call_latency_s'],2)} | {fmt(s['median_call_latency_s'],2)} | {fmt(s['median_wall_s'],0)} | {s['switches']} | {s['turns_429']} |")
    md.append("")
    md.append("Appendix: every attempt")
    md.append("")
    md.append("| config | id | job | trial | status | reason | reward | working | 429 | wall s |")
    md.append("|---|---|---|---|---|---|---|---|---|---|")
    for x in appendix:
        md.append(f"| {x['config']} | {x['task']} | {x['job']} | {x['trial']} | {x['status']} | {x.get('status_reason') or x.get('exception') or ''} | "
                  f"{fmt(x.get('reward'),1)} | {fmt(x.get('working_turns'))} | {fmt(x.get('turns_429'))} | {fmt(x.get('wall_s'),0)} |")
    if problems:
        md.append("")
        md.append("PROBLEMS: " + "; ".join(problems))
    text = "\n".join(md)

    if a.out_json:
        json.dump(out, open(a.out_json, "w"), indent=2)
    if a.out_md:
        open(a.out_md, "w").write(text + "\n")
    if not a.out_json and not a.out_md:
        print(text)

    if a.traces_dir:
        os.makedirs(a.traces_dir, exist_ok=True)
        for (c, t), (r, how, n) in table.items():
            if not r or not r.get("plugin"):
                continue
            src = os.path.join(r["_trial_dir"], "agent", "router", "decisions.jsonl")
            outcome = {"reward": r.get("reward"), "status": r["status"], "counted": how == "counted", "trial": r["trial"], "job": r["job"]}
            with open(os.path.join(a.traces_dir, f"{c}__{t}.jsonl"), "w") as f:
                for rec in load_jsonl(src):
                    rec["task_outcome"] = outcome
                    f.write(json.dumps(rec) + "\n")

    for p in problems:
        print("PROBLEM:", p, file=sys.stderr)
    sys.exit(2 if (problems and a.heldout) else 0)


if __name__ == "__main__":
    main()
