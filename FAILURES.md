# Failures (DRAFT)

Every plugin failure seen in runs, matched to a PREDICTIONS.md scenario where one fits.
Held-out failures are added after the A/B/Best runs; this draft lists what the tuning runs showed.

## Seen on tuning runs (not in RESULTS.md)

### F-t1. Best overspent the cost ceiling with no way back down (pdoc-806, 2026-12-11)
- **Run:** `notes/evidence/tuning/Best-20261211T113822Z-r1-a1/` (plugin 0.2.1, policy 1.1.1).
- **What happened:**
  - stepped up at call 6 and stayed on ultra for 50 calls;
  - $0.206 at list prices against the $0.10 ceiling;
  - the task was still solved (reward 1.0).
- **Cause:** the ceiling only guarded step-ups. The step-down rule (8 clean turns) never fired,
  because the longest clean streak was 6.
- **Matched scenario:** none. PREDICTIONS.md has no cost-overrun scenario: 01′ is about floors after
  retries, 03 about rate limits, 04′ about misread usage fields. This is an unpredicted failure.
- **Fix:** the budget gate and clean_turns 5 (policy 1.2.0; DESIGN.md "The budget gate"). One
  verification rerun on pdoc-806, then the plugin was frozen.

### F-t2. llm-judge consulted every turn, and 9 of 32 answers cut off (sqlglot-4696, 2026-12-11)
- **Run:** `notes/evidence/tuning/BestJudge-20261211T090344Z-r1-a1_policy-1.1.0/`.
- **What happened:**
  - "turns without progress" stayed above half its threshold, so the judge was asked every turn;
  - the reasoning model used the whole 2048-token budget before answering, so 9 answers were empty;
  - each empty answer meant "stay";
  - wall time 658 s against Best's 415 s.
- **Matched scenario:** none (engine 2 is not in the predictions).
- **Fix:** consult only when a signal rises to a new level; 4096 tokens; cut-off answers labelled
  `llm-judge.truncated` (policy 1.1.1). The rerun had 12 judge calls, 0 cut off.

### F-t3. Recovered 429s at two concurrent agents (B tuning runs)
- **Runs:**
  - `notes/evidence/tuning/B-20261211T084102Z-a1/429.jsonl`: 3 events;
  - pdoc-806 B: 3 events.
- **What happened:** Pi retried after 2–4 s and recovered, so no trial ended because of a 429.
- **Matched scenario:** 03 (rate limits).
  - **Mismatch with 03's trigger:** 03 predicted parent and child processes on one shared OpenRouter
    key. The pool moved to NVIDIA (CLAUDE.md, 2026-12-11), and these 429s came from two Harbor trials
    sharing one NVIDIA key, with no sub-task child involved.
  - **So:** 03's observable (a 429 under each process's own budget) partly matches, but its
    mechanism does not. Scored as not occurred unless a held-out run shows the parent+child pattern.
