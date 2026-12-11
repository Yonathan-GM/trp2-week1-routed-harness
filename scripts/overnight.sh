#!/usr/bin/env bash
# Overnight chain (user, 2026-12-11): after A finishes → B → the single pdoc-806 Best rerun (tuning
# evidence) → Best on the held-out ids. After each config: checks, key grep, commit, push.
# STOPS (and logs STOP: <reason>) instead of going on when a real decision is needed:
#   - an install failing twice (a task infra_failed on both attempts). A task still rate_limited after
#     its rerun is NOT a stop: the counting rule already covers it (reported as rate_limited).
#   - a key found in run output, or the run script exiting non-zero
#   - the Best plugin/policy differ from the frozen commit 7ad6e0c
# GitHub down → keeps running, logs PUSH FAILED (commits stay local; push later).
# Progress: runs/overnight.log (one line per event).
set -uo pipefail
cd "$(dirname "$0")/.."
LOG=runs/overnight.log
log() { echo "[$(date -u +%FT%TZ)] $*" | tee -a "$LOG"; }
stop() { log "STOP: $*"; exit 1; }

keycheck_commit_push() {  # <message> <paths...>
  local msg=$1; shift
  git add -- "$@" || stop "git add failed: $*"
  local leak=no v
  for v in NVIDIA_API_KEY GEMINI_API_KEY OPENROUTER_API_KEY; do
    [ -n "${!v:-}" ] && git diff --cached --name-only -z | xargs -0 -r grep -lF -- "${!v}" >/dev/null 2>&1 && leak=yes
  done
  [ "$leak" = no ] || stop "KEY FOUND in staged files ($msg); nothing committed"
  [ -z "$(git status --porcelain interim PREDICTIONS.md)" ] || stop "interim/ or PREDICTIONS.md changed"
  if git diff --cached --quiet; then log "nothing to commit ($msg)"; return 0; fi
  git commit -q -m "$msg

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" || stop "commit failed ($msg)"
  log "committed $(git rev-parse --short HEAD): $msg (key check: no)"
  if timeout 120 git push -q origin main >/dev/null 2>&1; then log "pushed $(git rev-parse --short HEAD)"
  else log "PUSH FAILED (GitHub unreachable?): commit kept locally"; fi
}

run_cfg() {  # <cfg> <n> <ids> <out-root> <logfile>
  local cfg=$1 n=$2 ids=$3 out=$4 lf=$5
  while [ -n "$(docker ps -q)" ]; do sleep 30; done
  log "start $cfg on $ids (-n $n, MAX_ATTEMPTS=2) → $out/$cfg"
  N_CONCURRENT=$n MAX_ATTEMPTS=2 scripts/run_config.sh "$cfg" "$ids" "$out" > "$lf" 2>&1
  local rc=$?
  log "$cfg finished (run script exit $rc)"
  grep -q 'KEY FOUND' "$lf" && stop "$cfg: KEY FOUND in run output"
  if grep -q 'STILL rate_limited or infra_failed' "$lf"; then
    grep 'STILL' "$lf" | tail -1 | sed 's/^/  /' | tee -a "$LOG"
    return 10
  fi
  [ $rc -eq 0 ] || stop "$cfg: run script exit $rc (see $lf)"
  return 0
}

pinned_checks() {  # <cfg> <model>
  local cfg=$1 model=$2 t
  : > "runs/$cfg/check_pinned.txt"
  for t in runs/"$cfg"/"$cfg"-*/*__*/; do
    [ -f "$t/agent/pi.txt" ] || continue
    { echo "== $t"; python3 -I scripts/check_pinned.py "$t" "$model" 2>&1 | tail -4; } >> "runs/$cfg/check_pinned.txt"
  done
  log "$cfg check_pinned: $(grep -c 'ALL CHECKS PASS' "runs/$cfg/check_pinned.txt") pass, $(grep -c '^FAIL' "runs/$cfg/check_pinned.txt") FAIL lines"
}

infra_twice() {  # <cfg> <out-root>: prints ids whose >=2 attempts were all infra_failed
  python3 -I - "$2/$1/trial_status.jsonl" <<'PY'
import json, sys, collections
att = collections.defaultdict(list)
try:
    for l in open(sys.argv[1]):
        d = json.loads(l); att[d["task"]].append(d["status"])
except FileNotFoundError:
    pass
print(" ".join(t for t, s in att.items() if len(s) >= 2 and all(x == "infra_failed" for x in s)))
PY
}

summary() {  # <cfg>
  python3 -I scripts/collect_results.py --root runs --configs "$1" --out-md "runs/$1/summary.md" --out-json "runs/$1/summary.json" 2>>"$LOG"
  log "$1 summary: $(grep -E '^\| '"$1"' \| all' "runs/$1/summary.md" | head -1)"
}

# ---- wait for A ----
log "overnight chain started; waiting for A (run_config.sh A) to finish"
while pgrep -f 'run_config.sh A runs/heldout-ids.txt' >/dev/null; do sleep 60; done
log "A run script exited: $(tail -2 runs/A-run.log | tr '\n' ' ')"
grep -q 'KEY FOUND' runs/A-run.log && stop "A: KEY FOUND in run output"
a_twice=$(infra_twice A runs)
pinned_checks A nvidia/nvidia/nemotron-3-ultra-550b-a55b
summary A
keycheck_commit_push "Held-out A: all five ids (retry 15, working-turn cap, -n 1)" runs/A runs/A-run.log runs/overnight.log
[ -z "$a_twice" ] || stop "A: install failed twice: $a_twice"

# ---- B ----
run_cfg B 2 runs/heldout-ids.txt runs runs/B-run.log; brc=$?
pinned_checks B nvidia/nvidia/nemotron-3.5-lightning-30b-a3b
summary B
keycheck_commit_push "Held-out B: all five ids (-n 2)" runs/B runs/B-run.log runs/overnight.log
b_twice=$(infra_twice B runs); [ -z "$b_twice" ] || stop "B: install failed twice: $b_twice"

# ---- Best: frozen plugin check, then the single pdoc-806 rerun (tuning evidence only) ----
[ -z "$(git diff --stat 7ad6e0c HEAD -- plugin policy harbor_ext/routed_pi.py)" ] || stop "plugin/policy differ from frozen 7ad6e0c"
[ -z "$(git status --porcelain plugin policy harbor_ext/routed_pi.py)" ] || stop "uncommitted changes in plugin/policy"
log "Best plugin frozen check: no diff vs 7ad6e0c"
run_cfg Best 1 tuning-runs/tuning-ids-2.txt tuning-runs/best-pdoc-0.3.0 tuning-runs/best-pdoc-0.3.0.log; prc=$?
E=notes/evidence/tuning/best-pdoc-0.3.0; mkdir -p "$E"
for t in tuning-runs/best-pdoc-0.3.0/Best/Best-*/*__*/; do
  [ -d "$t/agent/router" ] || continue
  cp "$t/agent/router/decisions.jsonl" "$t/agent/router/receipt.json" "$t/agent/router/receipt.md" "$E/" 2>/dev/null
  cp "$t/agent/turn-counter.json" "$t/agent/build-info.json" "$E/" 2>/dev/null
  cp "$t/result.json" "$E/trial-result.json"
  python3 -I scripts/measure_trial.py "$t" > "$E/measure.json" 2>&1
  python3 -I tests/check_trace.py "$t/agent/router/decisions.jsonl" > "$E/check_trace.txt" 2>&1; echo "exit $?" >> "$E/check_trace.txt"
done
python3 -I - "$E" <<'PY' >> "$LOG" 2>&1
import json, sys, os
e = sys.argv[1]
r = json.load(open(os.path.join(e, "receipt.json"))) if os.path.exists(os.path.join(e, "receipt.json")) else {}
d = [json.loads(l) for l in open(os.path.join(e, "decisions.jsonl"))] if os.path.exists(os.path.join(e, "decisions.jsonl")) else []
pl = next((x for x in d if x.get("event") == "plugin_loaded"), {})
with_budget = sum(1 for x in d if "budget" in x)
print(f"  pdoc-806 Best 0.3.0: plugin {pl.get('plugin_version')} policy {pl.get('policy_version')} build_info={bool(pl.get('build_info'))}; "
      f"records with budget field {with_budget}/{len(d)}; receipt budget_gate={r.get('budget_gate')}; "
      f"cost incl overhead {r.get('total_cost_incl_overhead_usd')}; switches {r.get('switches')}")
PY
log "pdoc-806 Best rerun done (run_cfg $prc); check_trace: $(tail -1 "$E/check_trace.txt" 2>/dev/null)"
keycheck_commit_push "Tuning evidence: the single pdoc-806 Best rerun with frozen plugin 0.3.0 / policy 1.2.0 (budget gate)" "$E" runs/overnight.log

# ---- Best held-out (regardless of the pdoc result) ----
run_cfg Best 1 runs/heldout-ids.txt runs runs/Best-run.log; bestrc=$?
: > runs/Best/check_trace.txt
for t in runs/Best/Best-*/*__*/; do
  [ -f "$t/agent/router/decisions.jsonl" ] || continue
  { echo "== $t"; python3 -I tests/check_trace.py "$t/agent/router/decisions.jsonl" --heldout 2>&1 | tail -3; } >> runs/Best/check_trace.txt
done
python3 -I scripts/collect_results.py --root runs --configs Best --traces-dir traces >/dev/null 2>>"$LOG"
summary Best
keycheck_commit_push "Held-out Best: all five ids (plugin frozen at 7ad6e0c: 0.3.0 / policy 1.2.0)" runs/Best runs/Best-run.log traces runs/overnight.log
best_twice=$(infra_twice Best runs); [ -z "$best_twice" ] || stop "Best: install failed twice: $best_twice"

python3 -I scripts/collect_results.py --root runs --configs A,B,Best --heldout --out-md runs/results-draft.md --out-json runs/results-draft.json 2>>"$LOG"
log "collect_results --heldout exit $?"
keycheck_commit_push "Draft results table for A / B / Best (collect_results.py)" runs/results-draft.md runs/results-draft.json runs/overnight.log
log "ALL DONE"
