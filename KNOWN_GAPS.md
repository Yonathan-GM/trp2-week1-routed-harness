# Known gaps

Every gap we know of, with the file that shows it. Final, 2026-12-12.

| # | gap | evidence |
|---|---|---|
| G1 | Pi starts in the repo dir via our own adapter, not stock Harbor | `harbor_ext/pi_in_repo.py`, Obs 7 |
| G2 | Pi sends no reasoning effort to NVIDIA: effort is not a lever | `traces/*.jsonl` `effort_sent: null` ×373 |
| G3 | ~2.6 min agent setup per trial | `result.json` `agent_setup` |
| G4 | Costs are list-price estimates; we paid $0 | `notes/prices.md`, `policy/routing-policy.json` |
| G5 | NVIDIA cache behaviour observed, not documented | `logs/probes/nvidia-cache-lifetime-2026-12-11.jsonl` |
| G6 | NVIDIA rate limits unknown; 429s, retry 15, working-turn cap, counting rule | `runs/*/trial_status.jsonl`, `runs/A-*` evidence folders |
| G7 | Engine 2 tuning-only; sub-task timeouts | `notes/evidence/tuning/`, FAILURES F-t4/F-h5 |
| G8 | Floors only catch `edit`/`write`; never exercised on held-out | `plugin/routed-pi/floors.ts`, 0 floor records in `traces/` |
| G9 | ytmusicapi-909 unsolvable in our setup | `runs/oracle/` |
| G10 | Configs ran at different times of day | RESULTS appendix job names |
| G11 | n = 5, one run per config | RESULTS.md |
| G12 | Sub-task child event logs are not kept | `plugin/routed-pi/subtask.ts` |
| G13 | Plugin's turns-left counts 429 turns | `plugin/routed-pi/index.ts:282`, FAILURES F-h3 |
| G14 | Best has one extra tool (`subtask`) that A and B lack | `plugin/routed-pi/subtask.ts` |
| G15 | Estimator assumes the target model's cache is cold; it is often warm | `traces/*.jsonl` `estimate_check` |
| G16 | Thinking-block drop at a switch: source only, payload not logged | `notes/observations.md` Obs 3 |
| G17 | Cost ceiling is soft (+14%) and blocks step-ups on hard tasks | FAILURES F-h2, budget gate note |
| G18 | No compaction happened in any held-out run | 0 `compaction` records in `traces/` |
| G19 | Stale text in the policy file | `policy/routing-policy.json` `step_down.rules.clean_turns.why` |
| G20 | Latency is measured from Pi's session, not the provider | `scripts/measure_trial.py` |

## Harness and setup

### G1. Pi is started in the task's repo directory, by our own adapter, for all three configurations
- **Problem:** SWE-rebench task images have `WORKDIR /`, and the repo lives elsewhere (`/testbed`).
  The task instruction is only the GitHub issue text, which never names that path. Harbor 0.28.0's
  Pi adapter starts `pi` without a working directory, so Pi starts in `/`.
- **Evidence it matters:** in the tuning run `tuning-runs/pi-nvidia-lightning-sqlglot-4696/` (plan
  step 2c, Pi pinned to Nemotron lightning, before this change), the model:
  - ran `pip install sqlglot` from PyPI;
  - debugged the copy in `site-packages`;
  - made **0 edits** to the repo;
  - ended with reward 0 after 40 turns.

  Details in `notes/observations.md`, Observation 7.
- **Decision (2026-12-11):** `harbor_ext/pi_in_repo.py` (`PiInRepo`) starts Pi in the repo directory.
  - A and B use `PiInRepo` with no extension; Best uses `RoutedPi`, which is `PiInRepo` plus the
    plugin. Routing is the only difference between the configurations.
  - The directory comes from the task's own verifier rule (`tests/test.sh` `resolve_repo_dir`):
    `/testbed/.git`, else exactly one `.git` dir within depth 3 of `/`.
  - Anything else fails the trial: we never guess.
  - The resolved dir and its git HEAD are written to `<trial>/agent/repo-dir.json`.
  - `scripts/verify_repo_dirs.py` checks that HEAD equals the task's `base_commit`.
- **What this means for results:** our numbers are for "Pi started in the repo", not for Harbor's
  stock Pi adapter. A run with the stock adapter could score lower for all three configurations.
- **Not changed:**
  - the instruction text;
  - the Python environment the agent's shell sees (the verifier activates a conda env; Pi's shell
    does not). To verify on the tuning runs.

### G2. Pi sends no reasoning effort to NVIDIA models
- **Finding:** Pi 1.8.0 marks every NVIDIA model `supportsReasoningEffort: false`
  (`pi-ai/dist/api/openai-completions.js:1233`). The request therefore carries no effort field, and
  the model reasons at the provider's default. See Observation 6, and the smoke traces in
  `logs/smoke/20261211T082940Z/logs/router/decisions.jsonl`.
- **Consequences:**
  - Configuration A's "default effort" and every effort the plugin sets for the Nemotron tiers
    change Pi's setting only, not the request.
  - Changing effort is not a routing lever in this pool.
  - Traces log `effort_set` next to `effort_transport` so the two are not confused.

### G3. Agent setup costs about 2.6 minutes per trial
Harbor installs Node and Pi with npm inside every task container (`agent_setup` in each trial's
`result.json`). This adds to wall-clock time per task, equally for all configurations.

### G9. One held-out task cannot be passed in our setup: `sigma67__ytmusicapi-909_interface`
- **Finding:** Harbor's oracle (the reference patch) scored **0** on this id, twice
  (`runs/oracle/oracle-heldout/`, `runs/oracle/oracle-ytmusicapi-recheck/`).
- **Why:** 3 of its 25 fail-to-pass tests (`test_get_playlist_audiobook` ×2,
  `test_get_playlist_author`) fail with the reference patch. They call the live YouTube Music API
  ("Unable to find 'contents'…"). Other tests in the file error with `KeyError: 'auth'`, which
  means they need credentials we don't have.
- **In RESULTS.md:** A, B and Best still run on it, and it stays in every total. It is marked
  "oracle fails in our setup", so a fail there is not read as a model failure.

## Prices and caching

### G4. Costs are list-price estimates; we paid $0
- **What we ran on:** free tiers only (NVIDIA API Catalog for the Nemotron models; Google AI Studio
  for flash-lite).
- **Where the prices come from:**
  - NVIDIA publishes no per-token price for its free API, so the Nemotron prices are OpenRouter's
    list prices for the same models (2026-12-11, `notes/prices.md`).
  - Gemini prices are Google's paid-tier prices.
- **What it means:** "cost" in RESULTS.md, CLAIMS.md and MEMO.md is what these calls would cost at
  published list prices, not a bill. Ratios (Best vs A) depend on the ultra/lightning price ratio (12×
  on input) and would change with other prices.
- **Program approval of list prices:** confirmed on Slack, #all-week-1, 2026-12-11. A trainee asked
  (08:12 EAT) whether free-tier users can use the token usage the provider actually reports, with
  published commercial API prices, to evaluate routing economics and meet the 3× price-gap rule.
  The tutor, Maedot Amha, replied (09:00 EAT): "Yes ofcourse". See also the tutor's free-API guide in
  #all-general on 2026-12-09 (test with real requests; back A/B with evidence). Recorded from Slack;
  the messages themselves are not in this repo.
- **Failed attempts are priced at $0:** every 429 / failed call reports 0 tokens in Pi's session, so
  it adds nothing (checked on all 15 counted trials, CLAIMS C13). A paid tier that billed failed
  attempts would not be visible to us.

### G5. NVIDIA cache behaviour is observed, not documented
- **Cache lifetime:** our probe (`logs/probes/nvidia-cache-lifetime-2026-12-11.jsonl`) found the
  cache still serving after 600 s, and we did not probe longer. So the policy's 600 s is a lower
  bound, and longer idle gaps are treated as cold.
- **Coverage:** 79% (lightning) and 54% (ultra) of a repeated 8k prompt. Measured on one prompt size.
- **Cache writes:** none reported. The write premium is assumed to be 1.0×, not measured (design
  decision 3 forbids fitting it from `cacheWrite: 0` routes).

### G6. NVIDIA rate limits are unknown; rate-limited trials are counted separately
- **What we know:** the account page shows no credits or limits (2026-12-11), and responses carry no
  rate-limit headers. A forum report suggests about 40 requests per minute; this is unofficial.
- **Seen on tuning:** with Best and B running at the same time, B got three 429s. Pi retried after
  2–4 s and recovered (`notes/evidence/tuning/B-20261211T084102Z-a1/429.jsonl`). Pi gives up after 3
  retries.
- **How runs handle it** (`scripts/run_config.sh`, `scripts/scan_429.py`):
  - Every 429 is logged to `runs/<config>/429.jsonl`.
  - A trial that **ends** because of 429s (Pi's retries ran out, or the last message is a 429 error) is
    marked `rate_limited` in `runs/<config>/trial_status.jsonl`. It is an infrastructure failure, not
    a model failure.
  - From then on, that batch runs at `-n 1`.
  - The task is rerun after the batch, after a back-off. Held-out runs used `MAX_ATTEMPTS=2` (one rerun). All attempts are kept.
- **Retry setting (2026-12-11):** with Pi's default 3 retries (2, 4, 8 s), **every** first-attempt A
  trial on the held-out ids ended on 429s, including one that had already passed. Evidence is in
  `runs/A-retry3/`; ultra's free-tier limit is far below lightning's.
  - **The change:** all three configs now run with Pi `retry.maxRetries: 15`, `maxAgentDelayMs:
    60000` (`harbor_ext/pi_in_repo.py`; per trial in `agent/pi-settings.json`).
  - **Concurrency:** A runs at `-n 1`.
  - **Effect on time:** wall-clock and per-call latency include these back-offs.
- **Counting rule** (decided 2026-12-11; one rule for every trial ended by 429, whatever its reward):
  1. rerun it once with the new setting;
  2. report the first attempt that ends normally;
  3. if it still ends by 429, report it as `rate_limited`, shown separately and counted as neither
     pass nor fail.

  Every attempt is listed in RESULTS.md's appendix. Attempts from before the retry change
  (`runs/A-retry3/`) are evidence only and are not counted. That includes a fusesoc pass whose
  session then ended on a 429.
  - **Held-out outcome:** no trial was still `rate_limited` after its rerun. Not counted, each rerun
    once and then completed: A hermes (`interrupted`, the PC slept) and Best pyinfra (`infra_failed`,
    `AgentSetupTimeoutError`). 429 turns retried by Pi in counted trials: A 220, Best 74, B 0
    (RESULTS.md). The 429 rate is a property of the free tier and the model, so it penalises A (and
    Best when on ultra) in wall time, not in turns.
- **Install / network failures before the first model call** (rule 2026-12-11, A, B and Best alike):
  such a trial is labelled `infra_failed`, rerun once at the end of that config's batch, and never
  counted as pass or fail. Both attempts are listed in the RESULTS appendix. First case: held-out A
  copier-2646 and fusesoc-776, 2026-12-11 ~16:05 UTC: github.com became unreachable from the run host
  and nvm's `git clone` failed during Pi's install (`NonZeroAgentExitCodeError`, no model call;
  `runs/A-infra-github/`). Fix for A, B and Best alike: Harbor's install runs with `METHOD=script`, so
  nvm's installer downloads nvm with curl from raw.githubusercontent.com (`harbor_ext/pi_in_repo.py`).
  Node 22 and Pi 1.8.0 are unchanged. A restarted from scratch.
- **Effect a 429 can have without ending the trial:** if Pi's retry succeeds, the trial counts as
  normal, but its wall-clock time and latency include the back-off.
- **429s used up Harbor's turn cap → the cap now counts working turns** (2026-12-11, FAILURES F-h1):
  - Harbor's max-turns extension (`_build_max_turns_extension` in Harbor's `pi.py`) counts every
    `turn_end` and aborts at 80. A failed 429 attempt also fires `turn_end`, so each recovered 429
    still cost one of the 80 turns.
  - Evidence (`runs/A-turncap429/`, held-out A, retry 15, `-n 1`): copier-2646 lost 32 of 81 turns to
    429s; fusesoc-776 lost 31 of 80. Ultra's free-tier limit is far lower than lightning's, so this cost
    A, and Best whenever it is on ultra, far more working turns than B: a bias against A.
  - **Fix, same for A, B and Best:** `harbor_ext/turn_cap.ts`, uploaded by PiInRepo in place of
    Harbor's extension (same path, same flag, same system-prompt line). It counts only turns that did
    not end with stopReason `error` or `aborted`, and stops at 80 of those. Hard safety caps end a stuck
    run anyway: 200 turns of any kind, or 60 min of agent time. Counters per trial:
    `<trial>/agent/turn-counter.json`; RESULTS.md shows working turns and 429 turns for every trial.
  - **Effect:** a trial with many 429s now runs longer and makes more calls than Harbor's cap allowed,
    so wall-clock times are not comparable with plain Harbor runs. A 25%-of-turns classification rule
    was considered the same day and dropped; trials that still end on a 429 follow the counting rule above.
  - All held-out trials of A before this fix (`runs/A-retry3/`, `runs/A-turncap429/`) are evidence
    only; A reruns from scratch on all five ids.

## Plugin scope

### G7. Engine 2 measured only on tuning tasks; sub-tasks used but their value unmeasured
- **Status:** the llm-judge engine and the `subtask` tool were built on 2026-12-11 (plugin 0.2.0,
  policy 1.1.0). Unit tests (`tests/judge.test.ts`, `tests/subtask.test.ts`) and live smoke runs
  pass (`logs/smoke/*-llm-judge`, `logs/smoke/*-subtask`).
- **Engine 2 (llm-judge):** compared on the tuning task only (`BestJudge` in `scripts/run_config.sh`).
  Best's held-out runs use the rules engine.
- **The subtask tool:**
  - It is used only if the main model chooses to call it. In the smoke run it was called only
    because the prompt asked for it. Whether Nemotron calls it unprompted is measured on Best's
    held-out runs, and reported from the `subtask` records (0 calls means second-level routing was
    available but unused).
  - First tuning evidence: in the BestJudge run on the tuning task (2026-12-11), Nemotron did not call
    `subtask` once in 57 calls (`notes/evidence/tuning/BestJudge-*_policy-1.1.0/`).
  - **Held-out use:** called unprompted in 4 of 5 Best trials (CLAIMS C12); see G14 for the confound.
- **Gemini free tier:** no context caching, and prompts may be used by Google to improve its
  products. Only the helper's spec and the files it reads are sent.

- **Sub-task timeouts (FAILURES F-t4, F-h5):** in the pdoc-806 verification rerun both sub-task attempts
  (Gemini, then lightning) hit the 240 s timeout; the parent waited ~9 min for no answer. On held-out
  fusesoc the Gemini attempt ran 343 s against the 240 s timeout before it exited, then the lightning
  fallback answered in 9 s. The cause is not verified (G12). Not fixed: the plugin is frozen at 7ad6e0c.

### G8. Floors only catch edits through Pi's `edit` and `write` tools, and were never exercised on held-out
- A shell command that changes a protected file (for example `sed -i … setup.py`) is not blocked.
- No held-out Best trial edited a floor path: 0 records with `floor` set, `overridden_by_floor: 0` in
  every receipt. Floors are shown by unit tests (`tests/router.test.ts`) only.

## Evaluation design

### G10. The three configurations ran at different times
A 16:23–19:32, B 19:32–20:33, Best 20:33–21:52 UTC on 2026-12-11 (job names in the RESULTS appendix).
Free-tier load, 429 rates and latency can vary by hour, so part of any A/B/Best difference in wall
time, latency or 429 turns may come from the hour, not the configuration. Not controlled.

### G11. n = 5 held-out tasks, one run per configuration
Each figure is one run per task. Pass counts differ by one task (A 2, Best 1, B 0), which is within
what reruns of the same configuration could change. No significance claim is made (CLAIMS.md header),
and the cost per pass divides by 1 or 2.

## Plugin gaps found in the held-out runs (plugin frozen at 7ad6e0c; none fixed)

### G12. The sub-task child's event log is not kept
`subtask.ts` keeps only the child's summed usage, status and answer. Why a child timed out (F-t4,
F-h5), and whether it hit 429s, cannot be shown. This also blocks two clauses of scenario 03's
detection rule (FAILURES section 1).

### G13. The plugin's "turns left" counts 429 turns
`turnsLeft = max_turns − f.turn` (`index.ts:282`) counts every turn_end, but the harness cap counts
working turns only (`harbor_ext/turn_cap.ts`, added after the freeze). On copier the plugin reserved
its "final 4 turns" at call 77 with 11 working turns still left (FAILURES F-h3). The payback horizon
`min(8, turnsLeft)` is shortened the same way.

### G14. Best has a tool A and B lack
The `subtask` tool exists only in Best (A and B load no plugin). Best used it in 4 of 5 held-out
trials, so a Best–A or Best–B difference may come partly from the extra tool, not only from model
routing. No Best-without-subtask run on the held-out ids.

### G15. The estimator assumes the target model's cache is cold; on a return switch it is often warm
- **Code:** `estimator.ts` prices a switch as the full prefix at the new model's input price
  (× `cache_write_mult`).
- **Observed:** on all 8 held-out switches back to a model used earlier in the task, NVIDIA served
  14.8k–40.1k cached tokens on the first call after the switch. The switch estimate was 1.8–4.3× the
  actual list-price cost of that call. On the 6 switches to a model with no live cache (cacheRead 0),
  it was 0.98–1.13× on 5 and 1.60× on one (prefix over-estimated from tool-output characters).
  (`estimate_check` in `traces/*.jsonl`; 2 more switch calls ended in a 429 and have no usage.)
- **Effect:** step-downs looked dearer than they were, so the payback check was stricter than needed;
  the F-h4 round trips cost less than the plugin estimated. A fix would track each model's last-use
  time and price its own cache as warm within its lifetime.

### G16. What a switch loses in thinking is shown by source only
Both models emitted thinking blocks on held-out (lightning 193, ultra 104 assistant messages with a
`thinking` block). Pi drops another model's thinking blocks when building the next request
(`transform-messages.js:95-96`), so each switch should lose them. The plugin does not log the outgoing
payload's message contents, so this was not checked on a held-out request (Obs 3: not exercised).

### G17. The cost ceiling is soft, and blocks help on hard tasks
- **Soft:** the gate steps down only after spend crosses the ceiling, and cheap calls keep costing:
  ytmusicapi ended at $0.114 against $0.10 (+14%).
- **Blocks help:** a step-up is refused when spend + a full payback horizon on ultra would cross the
  ceiling. On copier that refused 31 step-ups while 40% of the budget was unspent, and A needed $0.281
  to solve it (FAILURES F-h2). The ceiling is one number for every task, not scaled to difficulty.

### G18. Compaction handling is unit-tested only
`session_compact` marks the cache cold (`index.ts:241`, `tests/estimator.test.ts`), but no held-out
or tuning run reached Pi's compaction threshold: 0 `compaction` records in `traces/`.

### G19. Stale text in the policy file
`step_down.rules.clean_turns.why` still says "8 turns" while `min` is 5 (changed in policy 1.2.0).
POLICY.md and the code use 5. The policy is frozen, so the comment was not edited.

### G20. Latency is measured in Pi, not at the provider
Per-call latency is the session's message-end time minus the request start (`measure_trial.py`), so it
includes Pi's own overhead and streaming. Failed attempts are shown separately (RESULTS.md).
