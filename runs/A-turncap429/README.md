# runs/A-turncap429 — evidence only, never counted

Held-out A, second attempt (2026-12-11 12:42–13:18 UTC): ultra pinned, Pi retry 15, `-n 1`, Harbor's
own max-turns extension (counts every turn_end, including failed 429 attempts).

| task | reward | turns | 429 turns | working turns | how it ended |
|---|---|---|---|---|---|
| copier-2646 | 0.0 | 81 | 32 | 48 | Harbor turn cap (80 turn_ends) |
| fusesoc-776 | 1.0 | 80 | 31 | 49 | cap reached on a 429 turn (last message a 429) |
| pyinfra-1679 | – | 34 | 21 | 13 | stopped by us at 13:18 UTC (plan change) |

Why stopped: 429 turns were using up the 80-turn cap (FAILURES F-h1). From 2026-12-11 the cap counts
working turns only (harbor_ext/turn_cap.ts) for A, B and Best, and A reruns from scratch on all five ids.
Status lines: `trial_status.jsonl` (from scripts/scan_429.py, pyinfra relabelled by hand); 429 events: `429.jsonl`.
