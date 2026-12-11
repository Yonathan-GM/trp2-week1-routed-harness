# TRP2 Week 1 — The Routed Harness

Interim (Wed 20:00 UTC): Sim Hours world + scenarios in `interim/`, predictions in `PREDICTIONS.md`.
Final (Sat 20:00 UTC): Pi routing plugin, evaluation on held-out SWE-rebench tasks.

## What is in `runs/` (draft; full README to follow)
- `runs/` holds Harbor's output for each trial, as the brief requires. The Pi session files
  (`agent/pi.txt`, `agent/pi/sessions/*.jsonl`, `agent/trajectory.json`) include Pi's default
  system prompt as Pi sent it during our runs: recorded run output, not copied Pi source. No Pi
  source, install or `node_modules` is committed (`.gitignore`).
