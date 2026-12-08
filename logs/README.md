# logs/

Output from Pi runs in the container (`scripts/pi-shell.sh` mounts this folder as `/logs`).
This README is the only file in it that git tracks. Everything else here is ignored.

- `sessions/`: Pi session JSONL files (`PI_CODING_AGENT_SESSION_DIR=/logs/sessions`). Each
  assistant message carries its `usage` and `model`. Model switches appear as
  `model_change` entries.
- `probe.jsonl`: written by `docker/extensions/switch-probe.ts`. It logs the model sent in each
  request, the model that answered, and the usage of every response.
- `runs/<id>/`: stdout and stderr from the scripted test runs.

To keep evidence for SOURCES.md or an Observation, copy an excerpt into `notes/` and commit it
there. **Before committing anything copied from here, check it for secrets.** The key is
passed as an environment variable and should never be written into these files.
