#!/usr/bin/env python3
"""Summarise one Harbor trial of the Pi agent: reward, phase times, LLM calls and tokens.

Usage: python3 -I scripts/measure_trial.py <trial-dir> [<trial-dir> ...]

Reads only files Harbor and Pi wrote:
  <trial>/result.json                      phases, reward, Harbor's token totals
  <trial>/agent/pi/sessions/*.jsonl        one record per message; assistant messages carry
                                           Pi's per-call `usage` (input = uncached input,
                                           cacheRead, cacheWrite, output, reasoning)
Per-call latency = the session record's ISO `timestamp` (written when the assistant message ends)
minus `message.timestamp` (ms since epoch, set when the request starts). It includes streaming
and Pi's own overhead, so it is an upper bound on provider latency.
"""
import glob
import json
import statistics
import sys
from collections import Counter
from datetime import datetime


def ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def secs(phase):
    return (ts(phase["finished_at"]) - ts(phase["started_at"])).total_seconds()


def summarise(trial):
    r = json.load(open(f"{trial}/result.json"))
    out = {"trial": trial.rstrip("/").split("/")[-1], "task": r.get("task_name")}
    out["reward"] = (r.get("verifier_result") or {}).get("rewards", {}).get("reward")
    out["wall_s"] = (ts(r["finished_at"]) - ts(r["started_at"])).total_seconds()
    for k in ("environment_setup", "agent_setup", "agent_execution", "verifier"):
        if r.get(k):
            out[f"{k}_s"] = secs(r[k])

    calls, lat = [], []
    stop, models = Counter(), Counter()
    for path in sorted(glob.glob(f"{trial}/agent/pi/sessions/*.jsonl")):
        for line in open(path):
            rec = json.loads(line)
            m = rec.get("message")
            if not isinstance(m, dict):
                continue
            if m.get("role") == "assistant":
                u = m.get("usage") or {}
                calls.append(u)
                stop[m.get("stopReason")] += 1
                models[f'{m.get("provider")}/{m.get("model")}'] += 1
                if m.get("timestamp") and rec.get("timestamp"):
                    lat.append(ts(rec["timestamp"]).timestamp() - m["timestamp"] / 1000)

    tot = Counter()
    for u in calls:
        for k in ("input", "cacheRead", "cacheWrite", "output", "reasoning"):
            tot[k] += u.get(k) or 0
    prompt = tot["input"] + tot["cacheRead"] + tot["cacheWrite"]
    out.update(
        llm_calls=len(calls),
        stop_reasons=dict(stop),
        models=dict(models),
        tokens_uncached_in=tot["input"],
        tokens_cache_read=tot["cacheRead"],
        tokens_cache_write=tot["cacheWrite"],
        tokens_out=tot["output"],
        tokens_reasoning=tot["reasoning"],
        cache_hit_rate=round(tot["cacheRead"] / prompt, 3) if prompt else None,
        max_prompt_tokens=max(((u.get("input") or 0) + (u.get("cacheRead") or 0) for u in calls), default=0),
        median_call_latency_s=round(statistics.median(lat), 2) if lat else None,
        p90_call_latency_s=round(statistics.quantiles(lat, n=10)[-1], 2) if len(lat) >= 2 else None,
        harbor_totals={k: (r.get("agent_result") or {}).get(k)
                       for k in ("n_input_tokens", "n_cache_tokens", "n_output_tokens", "cost_usd")},
    )
    return out


if __name__ == "__main__":
    for d in sys.argv[1:]:
        print(json.dumps(summarise(d), indent=2))
