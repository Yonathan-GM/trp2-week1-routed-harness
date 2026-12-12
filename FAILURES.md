# Failures

This file lists every plugin failure seen in our runs, matched to a PREDICTIONS.md scenario where one fits, together with the harness and provider failures that shaped the runs. The held-out runs are in `runs/` and RESULTS.md. The tuning runs are in `notes/evidence/tuning/` and never in RESULTS.md. PREDICTIONS.md is frozen at the interim and is not edited.

## 1. Predictions scored

**How each scenario is scored:**
- **Outcome:** 1 if the scenario's committed detection rule fired in our runs this week, else 0.
- **Score:** Brier = (p − outcome)².
- **Strictness:** read strictly, every clause of the rule must hold. This was decided before the result was written up (2026-12-12).

| scenario | p (interim) | detection rule fired? | outcome | Brier |
|---|---|---|---|---|
| 01′: fallback retries tagged as hand pins get past the floor | 0.07 | No (below) | 0 | 0.0049 |
| 03: per-process limiters together exceed a key limit | 0.30 | No: a near-match on Best fusesoc, but 2 clauses can't be checked (below) | 0 | 0.0900 |
| 04′: a renamed usage field read as 0 | 0.20 | No (below) | 0 | 0.0400 |
| **mean** | | | | **0.045** |

None of the three predicted mechanisms was detected. The failures that did happen (section 3) were not predicted: a cost ceiling that blocked help on a hard task (F-h2), a turn counter out of step with the harness (F-h3), round-trip switches (F-h4), sub-task timeouts (F-t4/F-h5) and a cost overrun on tuning (F-t1). So a low Brier here says little about how well we foresaw failures in general.

### 01′: not occurred
- **Rule:** "a decision record where the chosen model is below the floor tier for a task matching a
  floor path and the override flag was set by the plugin…; or any `pi.setModel` that follows a turn
  with `stopReason: error`."
- **Second clause:**
  - **Result:** 0 of 16 switches followed an `error` or `aborted` turn, across 74 error turns in the 5 held-out Best traces (`traces/*.jsonl`).
  - **How checked:** `tests/check_trace.py --heldout` checks exactly this. It passes 5/5.
  - **On tuning runs:** the same check was run, with 0 such switches.
- **First clause: never tested.** There are 0 records with a floor applied (`floor` null in every record; `budget_gate.overridden_by_floor: 0` in every receipt). No held-out task edited a floor path, so "not occurred" here means "not exercised" for floors.

### 03: not occurred (near-match disclosed)
- **Rule:** "Any minute in which a parent Pi process and at least one of its child processes call on
  the same key, a 429 arrives whose `limit_source` is not `upstream_provider_shared_pool`, and each
  process's own budget log shows it was under its limit."
- **Near-match: Best fusesoc** (`runs/Best/Best-20261211T203356Z-r1-a1/olofk__fusesoc-776_interface__tLBnsvN/agent/router/`: `decisions.jsonl`, `429.jsonl`):

  | time (UTC, 2026-12-11) | process | key | event |
  |---|---|---|---|
  | 20:53:15.3 | parent | NVIDIA | call 1 (lightning) ends; the agent calls `subtask` |
  | 20:53:15 → 20:58:58 | child 1 | Gemini | flash-lite attempt: 6 calls, 342.8 s, killed (timeout 240 s, exit 143) |
  | 20:58:58 → 20:59:07.2 | child 2 | **NVIDIA** | lightning fallback: 4 calls, 9.1 s, answered |
  | 20:59:07.2 → 20:59:41.9 | parent | NVIDIA | calls 2–10 (lightning) |
  | 20:59:44.4 | parent | NVIDIA | call 11: step-up to ultra, answered |
  | **20:59:44.969** | parent | NVIDIA | **429** on call 12 (ultra), retried by Pi |

  Child times come from the sub-task record (end time minus each attempt's `latency_ms`), so they are accurate to about a second.
- **Clause 1: holds.** Parent and child both called on the NVIDIA key in minute 20:59. However, the child had finished 37.8 s before the 429, so the two did not call at the same moment.
- **Clause 2: can't be checked.** A 429 did arrive in that minute, but NVIDIA's 429 carries no `limit_source` (no rate-limit headers or body field). So "not the upstream shared pool" can be neither shown nor ruled out.
- **Clause 3: can't be checked.** No process has its own rate budget or budget log: neither Pi nor the plugin keeps a per-process limiter. Also, the child's own events were not kept, only its summed usage, so whether the child itself got a 429 is unknown.
- **Other sub-tasks:** in the other 3 held-out sub-task calls, Gemini answered (a different key from the parent's), so no NVIDIA child ran.
- **Scored 0** under the strict reading. On a lenient reading (clauses 1–2 only) it would be 1 and Brier 0.49, giving a mean of 0.178.
- **Related, not this scenario:** the many 429s on A and Best are one process on one key, against a lower limit for ultra (F-h0, F-h1, F-t3).

### 04′: not occurred
- **Rule:** "a run where my receipt's cache-read tokens are 0 (or its cache hit rate is under 10%) while Pi's `get_session_stats`… shows `cacheRead` > 0; or my receipt's cost exceeds the provider-reported cost by more than 20%."
- **Clause 1: did not fire.**
  - The receipts' cache hit rates are 0.87–0.94 (`agent/router/receipt.json`, `cache_hit_rate`).
  - Receipt token totals equal the Pi session totals exactly on all 5 trials. For example, copier: uncached 178,322 / cached 2,920,672 / output 31,659, in both `receipt.json` and `runs/results-draft.json`, which `collect_results.py` reads from the session files.
  - One sub-task attempt (hermes, flash-lite, 3 calls) reported `cacheRead: 0`. Other flash-lite attempts read through the same code reported `cacheRead` > 0, so this is the provider's report, not a misread field.
- **Clause 2: can't be checked.** Neither free tier reports a cost per call. Our costs are list-price estimates (KNOWN_GAPS G4).

## 2. Held-out runs: harness and provider failures (not plugin failures)

### F-h0. Held-out A, first attempt: every trial ended on 429s (2026-12-11, `runs/A-retry3/`)
- **Setting:** A (ultra pinned), `-n 2`, then a rerun at `-n 1`, with Pi's default 3 retries.
- **What happened:** all 5 trials ended when Pi's retries ran out (`auto_retry_end` success false; the
  last message is a 429). One of them, fusesoc, had already reached reward 1.0.
- **Not a plugin failure:** A loads no plugin. It is a harness and provider limit.
- **Matched scenario:** 03 on its observable only (429s while each process is within any budget). The
  predicted mechanism (parent+child on one key) does not apply: one process, no child.
- **Fix:** Pi retry 15, maximum delay 60 s, for all configs; A at `-n 1`. These attempts are not counted (KNOWN_GAPS G6).

### F-h1. 429 retries use up Harbor's turn cap (held-out A, copier-2646 and fusesoc-776, 2026-12-11)
- **Run:** `runs/A-turncap429/A/A-20261211T124210Z-r1-a1/copier-org__copier-2646__9X7W5mJ` (retry 15, `-n 1`).
- **What happened:** 81 model responses: 48 `toolUse`, 32 `error` (all 429, each recovered by Pi's
  retry), then 1 `aborted`. Reward 0.0.
- **Why it stopped:** Harbor's max-turns extension (`harbor/agents/installed/pi.py`,
  `_build_max_turns_extension`) counts every `turn_end` and aborts at 80. A failed 429 attempt also
  fires `turn_end` (Obs 1), so each 429 costs one of the 80 turns. This trial got 48 working turns.
- **Same run, fusesoc-776:** 80 turns, 31 of them 429s, reward 1.0. The cap fell on a 429 turn, so the
  session ended on a 429 (`rate_limited`).
- **Fix (2026-12-11, user decision):** `harbor_ext/turn_cap.ts` replaces Harbor's extension for A, B
  and Best. Only working turns count (cap 80); hard caps are 200 turns / 60 min. Unit tests are in
  `tests/turn_cap.test.ts`, and a live check is in `notes/evidence/tuning/turncap-check-A-pdoc-806/`. A reran from
  scratch, and the stopped attempts are evidence only.
- **Matched scenario:** 01 (a 429 counted as a failed turn), but in Harbor's turn counter, not the
  plugin's routing. The plugin's own turn counter has the same flaw (F-h3).

### F-h1b. Interrupted and infra_failed attempts (held-out, rerun once, not counted)
- **A hermes:** the PC went to sleep mid-trial and the trial never got a verifier result (`interrupted`).
  The rerun completed (reward 0.0).
- **Best pyinfra:** `AgentSetupTimeoutError` during the Pi install (slow network), before the first
  model call (`infra_failed`). The rerun completed (reward 0.0).
- **Earlier:** github.com was unreachable during the A install (`runs/A-infra-github/`). The fix, nvm
  `METHOD=script`, applies to all configs. Both reruns are in the RESULTS.md appendix.
- **Matched scenario:** none (not a plugin failure).

## 3. Held-out runs: plugin failures

### F-h2. Best lost copier: the cost ceiling refused 31 step-ups, and the task ran out of turns on the cheap model
- **Run:** `traces/Best__copier-org__copier-2646.jsonl` (= `runs/Best/Best-20261211T203356Z-r1-a1/copier-org__copier-2646__eiqtS4K/agent/router/decisions.jsonl`). Reward 0.0; A solved this id (reward 1.0).
- **What happened:**
  - **Model at the cap:** Best was on **lightning** when it hit the 80-working-turn cap, and had been for its last 53 calls (36–88).
  - **First 36 calls:** it went up to ultra at call 11 (`turns_without_progress` = 10) and back down at 19 (`clean_turns` = 5), up again at 22 and down again at 36.
  - **Every step-up after that was refused:**
    - **Calls 37–38:** `no_switch.min_dwell_turns`.
    - **Calls 39–76:** `no_switch.cost_ceiling`. The engine asked for ultra on 31 of these 38 calls (the other 7 had no step-up signal), on `turns_without_progress` up to 54, `failed_commands` 3–4 and `failing_tests_repeat` 2–3. Each time, the projected cost (spend so far + switch + the payback horizon on ultra) was $0.116–0.160, above the $0.10 ceiling. Actual spend was only $0.057–0.068.
    - **Calls 77–88:** `no_switch.final_turns_reserved` (see F-h3).
  - **Final cost:** $0.072.
- **Why it did not solve it:** not verified. We cannot know whether ultra would have solved it from that point. What the files do show:
  - **What A needed:** A solved copier only by using all 80 working turns on ultra, at $0.281 list price. That is 2.8× Best's ceiling.
  - **What that means for Best:** under policy 1.2.0, Best cannot follow A's path on this task. The ceiling, a policy choice made after the tuning overrun (F-t1), traded this pass for cost.
  - **The projection rule:** it refuses a step-up whenever a full payback horizon on ultra would cross the ceiling, even with 40% of the budget unspent. That is stricter than the ceiling itself.
- **Matched scenario:** none. No PREDICTIONS.md scenario covers a cost rule that blocks needed help.
  This is an unpredicted failure.
- **Not fixed:** the plugin is frozen at 7ad6e0c. Possible fixes are left as options, not tested: a per-task ceiling scaled to difficulty, or allowing a step-up when the projection exceeds the ceiling but actual spend is below some fraction of it.
- **Post-freeze replay** (ANALYSIS.md section 2, `scripts/replay_ceiling.py`): a rule that refuses a step-up only at an actual spend of 80% of the ceiling would have allowed all 31 refusals. For the first of them (call 39), the plugin's own estimate gives about $0.058 more spend, and the budget gate would still step back down after about 5 ultra calls. This is no claim about solving copier.

### F-h3. The plugin's "turns left" counts 429 turns, so it reserved its final turns too early
- **Where:** `plugin/routed-pi/index.ts:282` computes `turnsLeft = policy.max_turns − f.turn`, and `f.turn` counts every `turn_end` (`signals.ts:74`), including 429 turns.
- **How it went wrong:** the harness cap was changed to count working turns only (F-h1, `turn_cap.ts`) after the plugin was frozen. The plugin still counts all turns.
- **Copier:** the plugin believed 4 turns were left at call 77, so `no_switch.final_turns_reserved` blocked switching for 12 calls (77–88). The harness still allowed 11 more working turns.
- **ytmusicapi:** the same effect (104 calls, 23 of them 429s).
- **Effect:** switching is frozen too early on tasks with many 429s. On copier it made no difference, because the cost ceiling was already blocking step-ups (F-h2).
- **Matched scenario:** 01′'s theme (a 429 counted as a normal turn), but not its detection rule: no switch followed an error, and no floor was bypassed.
- **Not fixed** (plugin frozen). A fix would count only working turns, exactly as `turn_cap.ts` does.

### F-h4. Round-trip switches: a step-down on clean turns, then a step-up 3–8 calls later
- **Where:** 3 of the 5 held-out Best traces (`traces/`):
  - **copier:** down at call 19, up at 22; down at 36 (then blocked, F-h2);
  - **fusesoc:** down at 18, up at 26;
  - **ytmusicapi:** down at 32, up at 35.
- **Why:**
  - The step-down rule `clean_turns` (5 turns without a failed command) fires even when `turns_without_progress` is already above the step-up threshold (10). It was 18–19 on copier's first step-down.
  - `min_dwell_turns` (3) then delays the step-up only briefly.
- **Cost:** each round trip starts a model on a cold cache twice. Each step-down passed the estimator's payback check (`estimate` in the record), which assumes the following calls stay on the cheap model. Here a step-up came 3–8 calls later. Step-ups have no payback check, because they are quality decisions (DESIGN.md).
- **Matched scenario:** none (unpredicted). It wastes money but is not unsafe.
- **Not fixed** (plugin frozen). A fix would require "no step-up signal" before a `clean_turns` step-down.

### F-h5. Sub-task timeout recurred on held-out (fusesoc), and the kill took 103 s longer than the timeout
- **Run:** `traces/Best__olofk__fusesoc-776_interface.jsonl`, the `event: subtask` record.
- **What happened:**
  - **Gemini attempt:** status `timeout`, 6 calls, `latency_ms` 342,834, against `timeout_s` 240. So the child was signalled at 240 s but ran about 103 s more before it exited (exit 143).
  - **Lightning fallback:** answered in 9.1 s.
  - **Effect on the parent:** blocked for about 5.9 min before its second call. The task was still solved (reward 1.0).
- **Cause: not verified,** as in F-t4. The child's events were not kept. The overrun past 240 s
  suggests the kill (SIGTERM) waited for an in-flight request.
- **Matched scenario:** 03, on F-t4's observable (cheap in tokens, expensive in time). The rule did not fire (section 1).
- **Not fixed** (plugin frozen; KNOWN_GAPS G7).

### Budget gate: worked as designed on held-out (not a failure; evidence for F-t1's fix)
- **Run:** Best ytmusicapi (`receipt.json` `budget_gate`: `fired: true`, `first_fired_at_call: 73`, `step_downs: 1`, `calls_held_cheap: 31`).
- **What happened:** at call 73, list-price spend reached $0.1027 (ceiling $0.10). The plugin stepped down to lightning (`budget.step_down`) and refused every step-up for the remaining 31 calls (`budget.ceiling_reached`). `check_trace` "no step-up after the ceiling" passes.
- **The ceiling is soft:** the task ended at $0.114 (+14%), because the step-down happens only after spend crosses the line, and calls on the cheap model still cost money.

## 4. Seen on tuning runs (not in RESULTS.md)

### F-t1. Best overspent the cost ceiling with no way back down (pdoc-806, 2026-12-11)
- **Run:** `notes/evidence/tuning/Best-20261211T113822Z-r1-a1/` (plugin 0.2.1, policy 1.1.1).
- **What happened:** it stepped up at call 6 and stayed on ultra for 50 calls: $0.206 at list prices against
  the $0.10 ceiling. The task was still solved (reward 1.0).
- **Cause:** the ceiling only guarded step-ups. The step-down rule (8 clean turns) never fired,
  because the longest clean streak was 6.
- **Matched scenario:** none (unpredicted).
- **Fix:** the budget gate and clean_turns 5 (policy 1.2.0). One verification rerun on pdoc-806, then
  the plugin was frozen.
- **Verification rerun** (frozen plugin 0.3.0, `notes/evidence/tuning/best-pdoc-0.3.0/`):
  - reward 1.0, 63 calls, 1 switch, $0.087 list, so the gate did not fire there;
  - the gate first fired live on held-out ytmusicapi (section 3);
  - the fix has a cost: on copier the ceiling blocked step-ups (F-h2).

### F-t2. llm-judge consulted every turn, and 9 of 32 answers cut off (sqlglot-4696, 2026-12-11)
- **Run:** `notes/evidence/tuning/BestJudge-20261211T090344Z-r1-a1_policy-1.1.0/`.
- **What happened:**
  - "Turns without progress" stayed above half its threshold, so the judge was asked every turn.
  - The reasoning model used its whole 2048-token budget before answering, leaving 9 answers empty, each read as "stay".
  - Wall time was 658 s, against Best's 415 s.
- **Matched scenario:** none (engine 2 is not in the predictions).
- **Fix:** consult the judge only when a signal rises to a new level; raise the budget to 4096 tokens; label cut-off answers (policy 1.1.1). The rerun had 12 judge calls, 0 of them cut off.

### F-t3. Recovered 429s at two concurrent agents (B tuning runs)
- **Runs:** `notes/evidence/tuning/B-20261211T084102Z-a1/429.jsonl` (3 events); pdoc-806 B (3 events).
- **What happened:** Pi retried after 2–4 s and recovered.
- **Matched scenario:** 03 on its observable only. Two Harbor trials shared one NVIDIA key, with no
  sub-task child. Not counted as 03 occurring (section 1).

### F-t4. Sub-task timed out on both models; the main agent waited ~9 min (pdoc-806, 2026-12-11)
- **Run:** `notes/evidence/tuning/best-pdoc-0.3.0/decisions.jsonl` (`event: subtask`), frozen plugin 0.3.0.
- **What happened:**
  - **Gemini flash-lite:** ran 245 s, made 2 calls and was killed at the 240 s timeout.
  - **Lightning fallback:** ran 300 s and was killed too.
  - **Result:** no answer came back. The cost was $0.003 list, but the parent was blocked for about 9 minutes.
- **Cause: not verified.** The child's events were not kept.
- **Matched scenario:** 03, on its observable (a sub-task cheap in tokens but expensive in time), with the 429 mechanism unconfirmed. It recurred on held-out (F-h5).
- **Not fixed** (plugin frozen; KNOWN_GAPS G7).
