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

### G6. NVIDIA rate limits are unknown
- **What we know:** the account page shows no credits or limits (2026-12-11), and responses carry no
  rate-limit headers. A forum report suggests about 40 requests per minute; this is unofficial.
- **How runs handle it:** they back off on 429 and log every 429
  (`scripts/run_config.sh`, `runs/<config>/429.jsonl`).

## Plugin scope

### G7. Planned but not yet built
- the llm-judge engine;
- the `subtask` tool (Gemini flash-lite). Second-level routing is therefore not yet exercised.

(Update when built or dropped.)

### G8. Floors only catch edits through Pi's `edit` and `write` tools
A shell command that changes a protected file (for example `sed -i … setup.py`) is not blocked.
