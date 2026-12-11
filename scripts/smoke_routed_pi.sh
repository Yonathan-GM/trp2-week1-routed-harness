#!/usr/bin/env bash
# Local smoke test of the routed-pi plugin (plan step 4), before any Harbor run.
# Runs Pi 1.8.0 (image trp2-pi:1.8.0) on a toy JS repo with one failing test, starting on the
# cheap tier, with a forced step-up at turn 2 (test-only switch) and a hard cap of 12 requests
# (switch-probe extension). Then checks the trace with tests/check_trace.py.
#
# Usage: scripts/smoke_routed_pi.sh [out-dir]       (default logs/smoke/<UTC stamp>)
#   MODE=off scripts/smoke_routed_pi.sh             → checks the off switch instead (pinned to A)
#   ENGINE=llm-judge FORCE_UP= scripts/smoke_routed_pi.sh   → engine 2 (judge), no forced switch
#   PROMPT='...' overrides the task prompt (e.g. to exercise the subtask tool)
# Needs NVIDIA_API_KEY in the environment; passed to docker by name only.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
OUT=$(realpath -m "${1:-$REPO/logs/smoke/$(date -u +%Y%m%dT%H%M%SZ)${MODE:+-$MODE}${ENGINE:+-$ENGINE}}")
[ -n "${NVIDIA_API_KEY:-}" ] || { echo "NVIDIA_API_KEY not set" >&2; exit 2; }
mkdir -p "$OUT/work" "$OUT/logs"

# Toy repo: add() is wrong, so `npm test` fails until the agent fixes it.
cat > "$OUT/work/package.json" <<'J'
{ "name": "toy", "version": "1.0.0", "private": true, "scripts": { "test": "node --test" } }
J
cat > "$OUT/work/calc.js" <<'J'
function add(a, b) { return a - b; }
function mul(a, b) { return a * b; }
module.exports = { add, mul };
J
cat > "$OUT/work/calc.test.js" <<'J'
const test = require("node:test");
const assert = require("node:assert");
const { add, mul } = require("./calc");
test("add", () => assert.equal(add(2, 3), 5));
test("mul", () => assert.equal(mul(2, 3), 6));
J
git -C "$OUT/work" init -q && git -C "$OUT/work" add -A && git -C "$OUT/work" -c user.email=smoke@local -c user.name=smoke commit -qm toy

PROMPT=${PROMPT:-'The test suite in this directory fails. Run `npm test`, find the bug in calc.js, fix it, and run `npm test` again to confirm. Be brief.'}
docker run --rm -i \
  -e NVIDIA_API_KEY -e GEMINI_API_KEY \
  -e ROUTER_POLICY=/policy/routing-policy.json -e ROUTER_OUT=/logs/router \
  -e ROUTER_MODE="${MODE:-on}" -e ROUTER_FORCE_STEP_UP_AT="${FORCE_UP-2}" -e ROUTER_ENGINE="${ENGINE:-}" \
  -e PROBE_MAX_REQUESTS=12 -e PROBE_LOG=/logs/probe.jsonl -e PROBE_RUN_ID=smoke \
  -v "$REPO/plugin/routed-pi:/plugin:ro" -v "$REPO/policy:/policy:ro" \
  -v "$OUT/work:/work" -v "$OUT/logs:/logs" -w /work \
  trp2-pi:1.8.0 --print --mode json \
    --provider nvidia --model nvidia/nemotron-3.5-lightning-30b-a3b \
    -e /plugin/index.ts -e /opt/pi/extensions/switch-probe.ts "$PROMPT" \
  > "$OUT/logs/pi.jsonl" 2> "$OUT/logs/stderr.txt" </dev/null || echo "pi exited non-zero ($?)" >&2

echo "== out: $OUT"
echo "== tests after the run:"; (cd "$OUT/work" && node --test 2>&1 | grep -E '^ℹ (pass|fail)' || docker run --rm -v "$OUT/work:/work" -w /work --entrypoint node trp2-pi:1.8.0 --test 2>&1 | grep -E '^ℹ (pass|fail)')
echo "== receipt:"; cat "$OUT/logs/router/receipt.md" 2>/dev/null || echo "(no receipt)"
echo "== trace checks:"; python3 -I "$REPO/tests/check_trace.py" "$OUT/logs/router/decisions.jsonl"
for v in NVIDIA_API_KEY GEMINI_API_KEY; do [ -n "${!v:-}" ] && grep -rlF -- "${!v}" "$OUT" && echo "KEY FOUND ($v) in $OUT" >&2; done; true
