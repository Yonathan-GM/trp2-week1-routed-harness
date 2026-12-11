#!/usr/bin/env bash
# Run one configuration (A, B or Best) through Harbor on a list of SWE-rebench task ids.
#
# Usage: scripts/run_config.sh <A|B|Best> <ids-file> [out-root]
#   ids-file: one task id per line (e.g. tobymao__sqlglot-4696); blank lines and #comments ignored.
#   out-root: default runs/  →  output in <out-root>/<config>/<job-name>/
# Env (optional):
#   DATASET      default swe-rebench/swe-rebench-leaderboard
#   N_CONCURRENT default 2      MAX_TURNS default 80      PI_VERSION default 1.8.0
#   MAX_ATTEMPTS default 3      BACKOFF_S default 120 (doubles after each rerun round)   CHUNK default 4
#   DRY_RUN=1    pass --dry-run to Harbor and stop after the first attempt
#
# Configurations (CLAUDE.md, decided 2026-12-11):
#   A    = PiInRepo pinned to nvidia/nemotron-3-ultra-550b-a55b, default effort, no extension
#   B    = PiInRepo pinned to nvidia/nemotron-3.5-lightning-30b-a3b, no extension
#   Best = RoutedPi = PiInRepo + routed-pi plugin, starting on lightning
# All three start Pi in the task's repo dir (harbor_ext/pi_in_repo.py, Observation 7): routing is the
# only difference between them.
#   INSTALL_ONLY=1  build the env + install the agent + resolve the repo dir, no model calls (dry check)
#
# 429 handling (safety net for held-out runs):
#   - Pi retries a 429 itself (same model; retry.maxRetries 15 set by PiInRepo). Every 429 event is
#     logged to <out>/429.jsonl. The turn cap counts working turns only (harbor_ext/turn_cap.ts).
#   - A trial that ENDS because of 429s (Pi gave up) is marked "rate_limited" in <out>/trial_status.jsonl:
#     an infrastructure failure, NOT a model failure. Every other trial is marked "completed".
#   - Ids run in chunks of CHUNK (default 4). After the first rate-limited trial, every later chunk and
#     every rerun runs at -n 1.
#   - Rate-limited tasks are rerun after the whole batch, after a back-off (BACKOFF_S, doubling), up
#     to MAX_ATTEMPTS attempts per task. A task still rate-limited after that stays "rate_limited";
#     RESULTS.md and KNOWN_GAPS.md count such tasks separately.
#   - Every attempt is kept (separate job dirs) and listed in attempts.jsonl.
#   - Trials that fail before their first model call (install/network) are "infra_failed" and are
#     rerun the same way (scan_429.py prints them too).
# Keys come from the environment only (NVIDIA_API_KEY; GEMINI_API_KEY for Best) and are never printed.
set -euo pipefail

CONFIG=${1:?config A|B|Best}; IDS_FILE=${2:?ids file}; OUT_ROOT=${3:-runs}
REPO=$(cd "$(dirname "$0")/.." && pwd)
DATASET=${DATASET:-swe-rebench/swe-rebench-leaderboard}
N_CONCURRENT=${N_CONCURRENT:-2}; MAX_TURNS=${MAX_TURNS:-80}; PI_VERSION=${PI_VERSION:-1.8.0}
MAX_ATTEMPTS=${MAX_ATTEMPTS:-3}; BACKOFF_S=${BACKOFF_S:-120}; CHUNK=${CHUNK:-4}
export PATH="$HOME/.local/bin:$PATH"

[ -n "${NVIDIA_API_KEY:-}" ] || { echo "NVIDIA_API_KEY is not set" >&2; exit 2; }
case "$CONFIG" in
  A)    AGENT=(-a harbor_ext.pi_in_repo:PiInRepo); MODEL=nvidia/nvidia/nemotron-3-ultra-550b-a55b; EXTRA=() ;;
  B)    AGENT=(-a harbor_ext.pi_in_repo:PiInRepo); MODEL=nvidia/nvidia/nemotron-3.5-lightning-30b-a3b; EXTRA=() ;;
  Best) [ -n "${GEMINI_API_KEY:-}" ] || { echo "GEMINI_API_KEY is not set (Best)" >&2; exit 2; }
        AGENT=(-a harbor_ext.routed_pi:RoutedPi); MODEL=nvidia/nvidia/nemotron-3.5-lightning-30b-a3b
        # ${GEMINI_API_KEY} is a template Harbor resolves from the host env: the key is not in argv.
        EXTRA=(--ae 'GEMINI_API_KEY=${GEMINI_API_KEY}' --ae ROUTER_OUT=/logs/agent/router) ;;
  BestJudge) # TUNING ONLY: Best with engine 2 (llm-judge) instead of rules; never on held-out ids
        [ -n "${GEMINI_API_KEY:-}" ] || { echo "GEMINI_API_KEY is not set" >&2; exit 2; }
        AGENT=(-a harbor_ext.routed_pi:RoutedPi); MODEL=nvidia/nvidia/nemotron-3.5-lightning-30b-a3b
        EXTRA=(--ae 'GEMINI_API_KEY=${GEMINI_API_KEY}' --ae ROUTER_OUT=/logs/agent/router --ae ROUTER_ENGINE=llm-judge)
        case "$OUT_ROOT" in runs|runs/|*/runs|*/runs/) echo "BestJudge is for tuning only, not runs/" >&2; exit 2 ;; esac ;;
  *) echo "config must be A, B, Best (or BestJudge for tuning)" >&2; exit 2 ;;
esac

# Ids may be bare (owner__repo-N) or prefixed (org/owner__repo-N); the dataset names tasks "org/<id>".
export PYTHONPATH="$REPO${PYTHONPATH:+:$PYTHONPATH}"   # harbor_ext.* agents

mapfile -t IDS < <(sed -e 's/#.*//' -e 's/[[:space:]]//g' -e 's|.*/||' "$IDS_FILE" | grep -v '^$')
[ ${#IDS[@]} -gt 0 ] || { echo "no task ids in $IDS_FILE" >&2; exit 2; }
OUT="$OUT_ROOT/$CONFIG"; mkdir -p "$OUT"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
n_now=$N_CONCURRENT; backoff=$BACKOFF_S; deferred=(); round=0

# run_job <attempt> <ids...>: one harbor job; appends rate-limited ids to $killed
run_job() {
  local attempt=$1; shift; round=$((round + 1))
  local job="$CONFIG-$STAMP-r$round-a$attempt" inc=() id rc
  for id in "$@"; do inc+=(-i "*/$id"); done
  echo "[$(date -u +%T)] $CONFIG round $round (attempt $attempt, -n $n_now): $# task(s) → $OUT/$job"
  set +e
  harbor run -d "$DATASET" "${inc[@]}" "${AGENT[@]}" -m "$MODEL" --api-key-name NVIDIA_API_KEY \
    --ak version="$PI_VERSION" --ak max_turns="$MAX_TURNS" "${EXTRA[@]}" \
    -n "$n_now" -o "$OUT" --job-name "$job" ${DRY_RUN:+--dry-run} ${INSTALL_ONLY:+--install-only} \
    > "$OUT/$job.console.log" 2>&1
  rc=$?
  set -e
  echo "{\"job\":\"$job\",\"round\":$round,\"attempt\":$attempt,\"n_concurrent\":$n_now,\"tasks\":$(printf '%s\n' "$@" | python3 -I -c 'import json,sys;print(json.dumps(sys.stdin.read().split()))'),\"harbor_exit\":$rc,\"ended\":\"$(date -u +%FT%TZ)\"}" >> "$OUT/attempts.jsonl"
  if [ -n "${DRY_RUN:-}" ]; then tail -5 "$OUT/$job.console.log"; exit "$rc"; fi
  if [ -n "${INSTALL_ONLY:-}" ]; then tail -5 "$OUT/$job.console.log"; echo "install-only: repo dirs in $OUT/$job/*/agent/repo-dir.json"; killed=(); return 0; fi
  [ -d "$OUT/$job" ] || { echo "harbor wrote no job dir (exit $rc); see $OUT/$job.console.log" >&2; exit 1; }
  local n_trials; n_trials=$(ls -d "$OUT/$job"/*/ 2>/dev/null | wc -l)
  [ "$n_trials" -eq "$#" ] || echo "WARNING: $# task(s) requested, $n_trials trial(s) found" >&2
  mapfile -t killed < <(python3 -I "$REPO/scripts/scan_429.py" "$OUT/$job" "$OUT/429.jsonl" "$OUT/trial_status.jsonl")
  echo "[$(date -u +%T)] round $round done (harbor exit $rc); 429 events so far: $(wc -l < "$OUT/429.jsonl" 2>/dev/null || echo 0); to rerun (rate_limited or infra_failed, see trial_status.jsonl): ${#killed[@]} ${killed[*]}"
  if [ ${#killed[@]} -gt 0 ] && [ "$n_now" -gt 1 ]; then
    n_now=1; echo "[$(date -u +%T)] rate-limited trial seen: -n 1 for the rest of this batch"
  fi
}

# Pass 1: every id once, in chunks.
for ((i = 0; i < ${#IDS[@]}; i += CHUNK)); do
  run_job 1 "${IDS[@]:i:CHUNK}"
  deferred+=("${killed[@]}")
done
# Later passes: rerun rate-limited tasks at -n 1, after a back-off.
for attempt in $(seq 2 "$MAX_ATTEMPTS"); do
  [ ${#deferred[@]} -eq 0 ] && break
  n_now=1
  echo "[$(date -u +%T)] backing off ${backoff}s, then rerunning rate-limited: ${deferred[*]}"
  sleep "$backoff"; backoff=$((backoff * 2))
  run_job "$attempt" "${deferred[@]}"; deferred=("${killed[@]}")
done
[ ${#deferred[@]} -eq 0 ] || echo "STILL rate_limited or infra_failed after $MAX_ATTEMPTS attempts (count separately in RESULTS; an install failing twice must be reported): ${deferred[*]}" >&2

# Key-leak check over everything this config wrote (prints nothing secret).
for v in NVIDIA_API_KEY GEMINI_API_KEY; do
  if [ -n "${!v:-}" ] && grep -rlF -- "${!v}" "$OUT" >/dev/null 2>&1; then
    echo "KEY FOUND ($v) under $OUT — do not commit" >&2; exit 3
  fi
done
echo "done: $OUT"
