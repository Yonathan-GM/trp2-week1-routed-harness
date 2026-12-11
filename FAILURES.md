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

### F-h0. Held-out A, first attempt: every trial ended on 429s (2026-12-11, `runs/A-retry3/`)
- **Setting:** A (ultra pinned), `-n 2`, then a rerun at `-n 1`, with Pi's default 3 retries.
- **What happened:** all 5 trials ended when Pi's retries ran out (`auto_retry_end` success false; the
  last message is a 429). One of them, fusesoc, had already reached reward 1.0.
- **Not a plugin failure:** A loads no plugin. It is a harness and provider limit.
- **Matched scenario:** 03 (rate limits). The observable matches: 429s while each process is within
  its own budget. The predicted mechanism (parent+child on one OpenRouter key) does not.
- **Fix:** Pi retry 15, cap 60 s, for all configs; A at `-n 1`. These attempts are not counted
  (KNOWN_GAPS G6).

### F-h1. 429 retries use up Harbor's turn cap (held-out A, copier-2646 and fusesoc-776, 2026-12-11)
- **Run:** `runs/A-turncap429/A/A-20261211T124210Z-r1-a1/copier-org__copier-2646__9X7W5mJ` (retry 15, `-n 1`).
- **What happened:** 81 model responses: 48 `toolUse`, 32 `error` (all 429, each recovered by Pi's
  retry), then 1 `aborted`. Reward 0.0. `scan_429.py` marks it `completed` (it did not end on a 429).
- **Why it stopped:** Harbor's max-turns extension (`harbor/agents/installed/pi.py`,
  `_build_max_turns_extension`) counts every `turn_end` and aborts at 80. A failed 429 attempt also
  fires `turn_end` (Obs 1), so each 429 costs one of the 80 turns. This trial got 48 working turns.
- **Same run, fusesoc-776:** 80 turns, 31 of them 429s, reward 1.0; the cap fell on a 429 turn, so the
  session ended on a 429 (`rate_limited`).
- **Effect on the comparison:** same cap and same code for A, B and Best, but the 429 rate is not the
  same (ultra's limit is lower), so A loses more working turns than B or Best.
- **Fix (2026-12-11, user decision):** A stopped at 13:18 UTC (evidence in `runs/A-turncap429/`, never
  counted). `harbor_ext/turn_cap.ts` replaces Harbor's extension for A, B and Best: only working turns
  count (cap 80), hard caps 200 turns / 60 min. Unit tests `tests/turn_cap.test.ts`; live check on
  pdoc-806 in `notes/evidence/tuning/turncap-check-A-pdoc-806/` (passed: 10 429 turns, stopped at 15 working of 26 total). A reruns from scratch on all five ids.
- **Matched scenario:** 01 (a 429 counted as a failed turn). Different counter: Harbor's turn counter,
  not the plugin's. The plugin itself never switches after an error turn (decision 1).
