# Log excerpts behind Obs 1–5

The raw Pi run output (`logs/`) is git-ignored. These files are trimmed copies of the lines each
observation in `notes/observations.md` relies on, made on 2026-12-09 by a small script that keeps
event types, models, stop reasons, usage, reasoning settings and timestamps, and drops message
text, system prompts and tool schemas. They were checked for API keys and personal data before
committing: none found (the key was only ever passed as an environment variable).

| File | Observation | Raw sources |
|---|---|---|
| `obs1-upstream-429-retries.md` | Obs 1: upstream 429, same-model retries, zero usage | `logs/probe.jsonl` (R1), `logs/runs/R1/events.jsonl`, R1 session |
| `obs2-setmodel-next-request.md` | Obs 2: `pi.setModel` reaches the next request | `logs/probe.jsonl` (R2), `logs/runs/R2/events.jsonl`, R2 session |
| `obs3-thinking-blocks.md` | Obs 3: no thinking blocks, so the cross-model drop was not exercised | R2 and R4 sessions |
| `obs4-usage-cache.md` | Obs 4: `cacheRead` reported, `cacheWrite` always 0 | `logs/probe.jsonl` (R2, R4), `logs/runs/R4/session_stats.json` |
| `obs5-thinking-level-carry.md` | Obs 5: `off` clamped to `minimal` and carried across the switch | `logs/probe.jsonl` (R2, R4), R2 and R4 sessions |
