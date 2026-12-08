#!/usr/bin/env bash
# Runs the approved switch/usage test (notes/pi-test-plan.md). R3 was dropped.
# Caps: R1 3, R2 4, R4 4 calls. Stops at the first rate limit or failed run.
# 2026-12-08: M1 changed from google/gemma-4-31b-it:free (upstream 429 in R1) to recursive/flint-v1.1:free.
# Needs OPENROUTER_API_KEY exported in this shell. It is passed to docker by name only.
#
#   scripts/run-pi-test.sh            # all runs
#   scripts/run-pi-test.sh R2 R4      # selected runs only
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
M1="recursive/flint-v1.1:free"
M2="nvidia/nemotron-3.5-lightning:free"
EXT=/opt/pi/extensions/switch-probe.ts
PROMPT='Use the bash tool to run `echo step-one`. After you see its output, run `echo step-two` in a separate bash call. Then reply with exactly DONE.'

[[ -n "${OPENROUTER_API_KEY:-}" ]] || { echo "OPENROUTER_API_KEY not set" >&2; exit 1; }

check_run() {  # stop on rate limit or provider error
  local dir="$1"
  if grep -qiE '"status":? ?429|rate.?limit|too many requests' "$dir"/*.jsonl "$dir"/stderr.txt 2>/dev/null; then
    echo "STOP: rate limit seen in $dir" >&2; exit 2
  fi
  if grep -q '"stopReason":"error"' "$dir/events.jsonl" 2>/dev/null; then
    echo "STOP: a provider error in $dir (see events.jsonl)" >&2; exit 3
  fi
}

json_run() {  # id start_model switch_to(or "") thinking max_requests
  local id="$1" start="$2" switch_to="$3" thinking="$4" cap="$5" dir="$REPO/logs/runs/$1"
  mkdir -p "$dir"
  echo "== $id: start=$start switch_to=${switch_to:-none} thinking=$thinking cap=$cap" >&2
  PROBE_RUN_ID="$id" PROBE_MAX_REQUESTS="$cap" PROBE_SWITCH_TO="$switch_to" \
    timeout 180 "$REPO/scripts/pi-shell.sh" \
      --provider openrouter --model "$start" --thinking "$thinking" \
      -e "$EXT" --mode json "$PROMPT" \
      </dev/null >"$dir/events.jsonl" 2>"$dir/stderr.txt" || echo "$id exited non-zero ($?)" >&2
  check_run "$dir"
}

sel=("$@")
run_sel() { [[ ${#sel[@]} -eq 0 ]] || [[ " ${sel[*]} " == *" $1 "* ]]; }

run_sel R1 && json_run R1 "$M1" "" low 3
run_sel R2 && json_run R2 "$M1" "$M2" low 4
if run_sel R4; then
  echo "== R4: rpc, M1 x2 then set_model M2" >&2
  python3 "$REPO/scripts/rpc_r4.py" "$M1" "$M2" "$REPO/logs/runs/R4"
  check_run "$REPO/logs/runs/R4"
fi
echo "Done. Requests sent per run:" >&2
grep -h '"event":"request"' "$REPO/logs/probe.jsonl" | sed -E 's/.*"run":"([^"]*)".*/\1/' | sort | uniq -c >&2
