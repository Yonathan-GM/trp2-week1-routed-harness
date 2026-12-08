#!/usr/bin/env bash
# Sets up a writable, throwaway Pi config dir and HOME, then runs pi with the given args.
set -euo pipefail

mkdir -p "$PI_CODING_AGENT_DIR" "$HOME" "$PI_CODING_AGENT_SESSION_DIR"
cp /opt/pi/settings.json "$PI_CODING_AGENT_DIR/settings.json"

if [[ -z "${OPENROUTER_API_KEY:-}" ]]; then
  echo "pi-entrypoint: OPENROUTER_API_KEY is not set in the container (pass -e OPENROUTER_API_KEY)." >&2
fi

if [[ "${1:-}" == "bash" || "${1:-}" == "sh" ]]; then
  exec "$@"
fi
exec pi "$@"
