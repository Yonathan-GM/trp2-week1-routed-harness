# Known gaps (DRAFT, being filled during the final week)

Every gap we know of, with the file that shows it. Last updated 2026-12-11.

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
  - The task is rerun after the batch, after a back-off, up to 3 attempts. All attempts are kept.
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
  - Rate-limited trials so far (held-out): _to fill_.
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

### G7. Engine 2 and sub-tasks: built, used and measured only on tuning tasks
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
  - **Confound:** Best has one tool that A and B do not have. A and B load no plugin, so a
    difference between Best and A or B may come partly from the extra tool, not only from routing.
- **Gemini free tier:** no context caching, and prompts may be used by Google to improve its
  products. Only the helper's spec and the files it reads are sent.

- **Sub-task timeouts (FAILURES F-t4):** in the pdoc-806 verification rerun both sub-task attempts
  (Gemini, then lightning) hit the 240 s timeout; the parent waited ~9 min for no answer. The cause is
  not verified (the child's event log is not kept). Not fixed: the plugin is frozen at 7ad6e0c.

### G8. Floors only catch edits through Pi's `edit` and `write` tools
A shell command that changes a protected file (for example `sed -i … setup.py`) is not blocked.
