#!/usr/bin/env bash
# Run one configuration (A, B or Best) through Harbor on a list of SWE-rebench task ids.
#
# Usage: scripts/run_config.sh <A|B|Best> <ids-file> [out-root]
#   ids-file: one task id per line (e.g. tobymao__sqlglot-4696); blank lines and #comments ignored.
#   out-root: default runs/  →  output in <out-root>/<config>/<job-name>/
# Env (optional):
#   DATASET      default swe-rebench/swe-rebench-leaderboard
#   N_CONCURRENT default 2      MAX_TURNS default 80      PI_VERSION default 1.8.0
#   MAX_ATTEMPTS default 3      BACKOFF_S default 120 (doubles after each rate-limited attempt)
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
# 429 handling: Pi retries a 429 itself (same model). After each attempt this script logs every 429
# event to <out>/<config>/429.jsonl (scripts/scan_429.py). Tasks whose run was killed by a 429 are
# re-run, after a back-off, up to MAX_ATTEMPTS. Every attempt is kept and listed in attempts.jsonl.
# Keys come from the environment only (NVIDIA_API_KEY; GEMINI_API_KEY for Best) and are never printed.
set -euo pipefail

CONFIG=${1:?config A|B|Best}; IDS_FILE=${2:?ids file}; OUT_ROOT=${3:-runs}
REPO=$(cd "$(dirname "$0")/.." && pwd)
DATASET=${DATASET:-swe-rebench/swe-rebench-leaderboard}
N_CONCURRENT=${N_CONCURRENT:-2}; MAX_TURNS=${MAX_TURNS:-80}; PI_VERSION=${PI_VERSION:-1.8.0}
MAX_ATTEMPTS=${MAX_ATTEMPTS:-3}; BACKOFF_S=${BACKOFF_S:-120}
export PATH="$HOME/.local/bin:$PATH"

[ -n "${NVIDIA_API_KEY:-}" ] || { echo "NVIDIA_API_KEY is not set" >&2; exit 2; }
case "$CONFIG" in
  A)    AGENT=(-a harbor_ext.pi_in_repo:PiInRepo); MODEL=nvidia/nvidia/nemotron-3-ultra-550b-a55b; EXTRA=() ;;
  B)    AGENT=(-a harbor_ext.pi_in_repo:PiInRepo); MODEL=nvidia/nvidia/nemotron-3.5-lightning-30b-a3b; EXTRA=() ;;
  Best) [ -n "${GEMINI_API_KEY:-}" ] || { echo "GEMINI_API_KEY is not set (Best)" >&2; exit 2; }
        AGENT=(-a harbor_ext.routed_pi:RoutedPi); MODEL=nvidia/nvidia/nemotron-3.5-lightning-30b-a3b
        # ${GEMINI_API_KEY} is a template Harbor resolves from the host env: the key is not in argv.
        EXTRA=(--ae 'GEMINI_API_KEY=${GEMINI_API_KEY}' --ae ROUTER_OUT=/logs/agent/router) ;;
  *) echo "config must be A, B or Best" >&2; exit 2 ;;
esac

# Ids may be bare (owner__repo-N) or prefixed (org/owner__repo-N); the dataset names tasks "org/<id>".
export PYTHONPATH="$REPO${PYTHONPATH:+:$PYTHONPATH}"   # harbor_ext.* agents

mapfile -t IDS < <(sed -e 's/#.*//' -e 's/[[:space:]]//g' -e 's|.*/||' "$IDS_FILE" | grep -v '^$')
[ ${#IDS[@]} -gt 0 ] || { echo "no task ids in $IDS_FILE" >&2; exit 2; }
OUT="$OUT_ROOT/$CONFIG"; mkdir -p "$OUT"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
pending=("${IDS[@]}"); backoff=$BACKOFF_S

for attempt in $(seq 1 "$MAX_ATTEMPTS"); do
  job="$CONFIG-$STAMP-a$attempt"
  inc=(); for id in "${pending[@]}"; do inc+=(-i "*/$id"); done
  echo "[$(date -u +%T)] $CONFIG attempt $attempt: ${#pending[@]} task(s) → $OUT/$job"
  set +e
  harbor run -d "$DATASET" "${inc[@]}" "${AGENT[@]}" -m "$MODEL" --api-key-name NVIDIA_API_KEY \
    --ak version="$PI_VERSION" --ak max_turns="$MAX_TURNS" "${EXTRA[@]}" \
    -n "$N_CONCURRENT" -o "$OUT" --job-name "$job" ${DRY_RUN:+--dry-run} ${INSTALL_ONLY:+--install-only} \
    > "$OUT/$job.console.log" 2>&1
  rc=$?
  set -e
  echo "{\"job\":\"$job\",\"attempt\":$attempt,\"tasks\":$(printf '%s\n' "${pending[@]}" | python3 -I -c 'import json,sys;print(json.dumps(sys.stdin.read().split()))'),\"harbor_exit\":$rc,\"started\":\"$STAMP\",\"ended\":\"$(date -u +%FT%TZ)\"}" >> "$OUT/attempts.jsonl"
  [ -n "${DRY_RUN:-}" ] && { tail -5 "$OUT/$job.console.log"; exit "$rc"; }
  [ -n "${INSTALL_ONLY:-}" ] && { tail -5 "$OUT/$job.console.log"; echo "install-only: repo dirs in $OUT/$job/*/agent/repo-dir.json"; exit "$rc"; }
  [ -d "$OUT/$job" ] || { echo "harbor wrote no job dir (exit $rc); see $OUT/$job.console.log" >&2; exit 1; }

  n_trials=$(ls -d "$OUT/$job"/*/ 2>/dev/null | wc -l)
  [ "$n_trials" -eq "${#pending[@]}" ] || echo "WARNING: ${#pending[@]} task(s) requested, $n_trials trial(s) found" >&2

  mapfile -t killed < <(python3 -I "$REPO/scripts/scan_429.py" "$OUT/$job" "$OUT/429.jsonl")
  echo "[$(date -u +%T)] attempt $attempt done (harbor exit $rc); 429 events so far: $(wc -l < "$OUT/429.jsonl" 2>/dev/null || echo 0); killed by rate limit: ${#killed[@]}"
  [ ${#killed[@]} -eq 0 ] && break
  pending=("${killed[@]}")
  if [ "$attempt" -lt "$MAX_ATTEMPTS" ]; then
    echo "[$(date -u +%T)] backing off ${backoff}s before re-running: ${pending[*]}"
    sleep "$backoff"; backoff=$((backoff * 2))
  else
    echo "still rate-limited after $MAX_ATTEMPTS attempts: ${pending[*]}" >&2
  fi
done

# Key-leak check over everything this config wrote (prints nothing secret).
for v in NVIDIA_API_KEY GEMINI_API_KEY; do
  if [ -n "${!v:-}" ] && grep -rlF -- "${!v}" "$OUT" >/dev/null 2>&1; then
    echo "KEY FOUND ($v) under $OUT — do not commit" >&2; exit 3
  fi
done
echo "done: $OUT"
