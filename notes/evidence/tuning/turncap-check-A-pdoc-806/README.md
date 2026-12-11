# Live check of the working-turn cap (2026-12-11 13:19–13:23 UTC, tuning task, not in RESULTS)

A config (ultra pinned, PiInRepo, retry 15), `MAX_TURNS=15`, `-n 1`, on mitmproxy__pdoc-806.
Run dir (not committed): tuning-runs/turncap-check/.

- 26 model responses: 15 `toolUse`, 10 `error` (all 429, recovered by Pi), 1 `aborted` (the cap's abort).
- `turn-counter.json`: total 26, working 15, 429 turns 10, stopped_by `max_working_turns`.
  Harbor's old extension would have stopped at 15 turns of any kind, i.e. after 5 working turns here.
- Counter and session agree (`trial_status.jsonl`: turns 26, turns_429 10, working_turns 15).
- `check_pinned.py`: all checks pass (only ultra, thinking unchanged, cwd = /testbed).
- Reward 0.0 is expected with 15 working turns; this run only checks the cap.
