#!/usr/bin/env bash
# Start Pi (pinned in docker/Dockerfile) in a throwaway container.
#
#   scripts/pi-shell.sh                      # interactive Pi TUI
#   scripts/pi-shell.sh --mode json -p "…"  # any pi args are passed through
#   scripts/pi-shell.sh bash                 # shell in the container (debugging)
#
# Isolation:
#   - /work is a tmpfs: empty at start, gone when the container exits.
#   - The only host mount is ./logs -> /logs (Pi sessions go to /logs/sessions).
#   - OPENROUTER_API_KEY is passed BY NAME ONLY (-e VAR), so its value never appears in
#     this script, the image, the shell history or `docker inspect` args.
#   - Runs as your uid, with all capabilities dropped and no-new-privileges.
#
# Env knobs (optional): PI_IMAGE, PROBE_SWITCH_TO, PROBE_RUN_ID, PROBE_LOG (passed by name).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE="${PI_IMAGE:-trp2-pi:1.8.0}"
LOG_DIR="$REPO_ROOT/logs"

if [[ -z "${OPENROUTER_API_KEY:-}" ]]; then
  echo "pi-shell: OPENROUTER_API_KEY is not set in your shell; Pi will have no OpenRouter credentials." >&2
fi

if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "pi-shell: building $IMAGE ..." >&2
  docker build -t "$IMAGE" "$REPO_ROOT/docker"
fi

mkdir -p "$LOG_DIR/sessions"

tty_flags=(-i)
[[ -t 0 && -t 1 ]] && tty_flags=(-it)

exec docker run --rm "${tty_flags[@]}" \
  --user "$(id -u):$(id -g)" \
  --cap-drop ALL \
  --security-opt no-new-privileges \
  --tmpfs /work:rw,exec,size=1g \
  --tmpfs /tmp:rw,exec,size=512m \
  -v "$LOG_DIR:/logs" \
  -e OPENROUTER_API_KEY \
  -e PROBE_SWITCH_TO \
  -e PROBE_RUN_ID \
  -e PROBE_LOG \
  -e PROBE_MAX_REQUESTS \
  "$IMAGE" "$@"
