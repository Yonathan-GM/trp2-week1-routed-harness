#!/usr/bin/env bash
# After the PC slept (2026-12-11 ~17:51 UTC): wait for A's main run, rerun the interrupted hermes
# trial once (MAX_ATTEMPTS=1: this IS its one rerun), then start the overnight chain (B, pdoc Best, Best).
cd "$(dirname "$0")/.."
log() { echo "[$(date -u +%FT%TZ)] $*" | tee -a runs/overnight.log; }
while pgrep -f 'run_config.sh A runs/heldout-ids.txt' >/dev/null; do sleep 60; done
log "A main run exited; rerunning interrupted hermes-webui-330 once"
while [ -n "$(docker ps -q)" ]; do sleep 30; done
N_CONCURRENT=1 MAX_ATTEMPTS=1 scripts/run_config.sh A runs/A-rerun-interrupted-ids.txt runs > runs/A-rerun-interrupted.log 2>&1
log "hermes rerun finished (exit $?): $(tail -1 runs/A-rerun-interrupted.log)"
exec scripts/overnight.sh
