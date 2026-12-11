# Context for Claude Code

## RESUME HERE (written 2026-12-11 ~14:15 UTC, before the 1 h PC shutdown)
**Status (2026-12-11 21:52 UTC): ALL HELD-OUT RUNS DONE** (A, B, Best on all 5 ids; committed + pushed,
last aa3e0c3). Draft table: `runs/results-draft.md` (+ .json); per-config `runs/<cfg>/summary.md`;
Best traces with task_outcome in `traces/`. Passed: A 2/5 (copier, fusesoc), B 0/5, Best 1/5 (fusesoc).
List $: A 1.08, B 0.073, Best 0.396. Not-counted attempts (appendix): A hermes interrupted (sleep),
Best pyinfra infra_failed (setup timeout, slow network); both reran once and completed.
Checks: check_pinned A 6/6, B 5/5; check_trace --heldout 5/5; test switches all null; Best build_info
commit dce4b21a, no plugin/policy diff vs 7ad6e0c. Budget gate FIRED live on Best ytmusicapi (1 step-down,
no step-up after the ceiling). Sub-task: fusesoc first attempt timed out (F-t4 pattern), fallback ok.
NEXT: RESULTS.md, README.md, DESIGN.md (<=2 pages), MEMO.md; finalise FAILURES/CLAIMS/KNOWN_GAPS.
Results table: `python3 -I scripts/collect_results.py --root runs --configs A,B,Best --heldout`.
- Working-turn cap checked live 13:19–13:23 UTC (ultra, pdoc-806, cap 15): 26 turns, 10 of them 429s,
  stopped at 15 working turns; check_pinned passes (`notes/evidence/tuning/turncap-check-A-pdoc-806/`).
- A's held-out attempts so far are evidence only, never counted:
  - `runs/A-retry3/`: Pi's default 3 retries; every trial ended on 429 (FAILURES F-h0).
  - `runs/A-turncap429/`: retry 15, but Harbor's turn cap counted 429 turns (copier 32/81, fusesoc
    31/80 turns lost); stopped 13:18 UTC by plan change (FAILURES F-h1, its README.md).
- B and Best have not run on held-out ids.

**Rules in force (user, 2026-12-11), identical for A, B and Best:**
- Pi `retry.maxRetries 15`, `maxAgentDelayMs 60000` (PiInRepo; per trial in `agent/pi-settings.json`).
- Turn cap = 80 WORKING turns (turns not ending with stopReason error/aborted), hard caps 200 turns of
  any kind / 60 min agent time: `harbor_ext/turn_cap.ts`, uploaded by PiInRepo in place of Harbor's
  max-turns extension. Counters per trial in `agent/turn-counter.json`. Tests: `tests/turn_cap.test.ts`.
- The 25%-429-turns rule is DROPPED (no longer needed).
- One counting rule for every trial ended by 429 OR cut short ("interrupted"), whatever its reward:
  rerun it ONCE; report the first attempt that ends normally; if the rerun also ends by 429 →
  `rate_limited` (shown separately, not pass/fail). Every attempt goes in the RESULTS appendix.
  `MAX_ATTEMPTS=2` makes run_config.sh do exactly one rerun.
- `infra_failed`: any trial that fails before its first model call (install/network error) is rerun
  once at the end of that config's batch, both attempts in the appendix, never pass/fail. If an install
  fails twice, tell the user. github.com went down 2026-12-11 ~16:00 UTC (runs/A-infra-github/): PiInRepo
  now installs with nvm METHOD=script (curl from raw.githubusercontent.com), A, B, Best alike.
- GitHub down → commit locally; check github.com every ~30 min and push when back. If still down at
  Sat 2026-12-12 18:00 UTC (21:00 EAT), tell the user immediately (plan another way to submit).
- RESULTS shows working turns and 429 turns per trial (`trial_status.jsonl`: `turns`, `turns_429`,
  `working_turns`, `turn_counter`).
- Order: A (all 5, from scratch), then B, then Best; one config at a time. A and Best `-n 1`, B `-n 2`
  (the run script drops to `-n 1` after a rate-limited trial). B-alongside-A test skipped.

**Best plugin is FROZEN at commit 7ad6e0c** (plugin 0.3.0, policy 1.2.0: budget gate + clean_turns 5).
Do NOT change plugin/, policy/ or harbor_ext/routed_pi.py again. Since 7ad6e0c only the shared harness
changed (harbor_ext/pi_in_repo.py retry + turn cap, harbor_ext/turn_cap.ts), same for all configs.
Check before Best: `git diff --stat 7ad6e0c HEAD -- plugin policy harbor_ext/routed_pi.py` prints nothing.
(build-info.json in each Best trial records the HEAD at run time + dirty flag; RESULTS.md cites 7ad6e0c.)
The ONE pdoc-806 rerun with 0.3.0 has NOT happened yet: run it first, as evidence only that the gate
works (FAILURES/tuning notes, not RESULTS); then start Best held-out REGARDLESS of its result.

**Commands, in order** (repo root; first check `docker ps` is empty):
```bash
source ~/.bashrc
# 1. A, all five held-out ids, from scratch
N_CONCURRENT=1 MAX_ATTEMPTS=2 scripts/run_config.sh A runs/heldout-ids.txt runs > runs/A-run.log 2>&1
#    check each trial: python3 -I scripts/check_pinned.py <trial> nvidia/nvidia/nemotron-3-ultra-550b-a55b
#    and <trial>/agent/turn-counter.json (stopped_by, working_turns, error_429_turns)
# 2. B, all five
N_CONCURRENT=2 MAX_ATTEMPTS=2 scripts/run_config.sh B runs/heldout-ids.txt runs > runs/B-run.log 2>&1
# 3a. Best: the single pdoc-806 rerun (tuning evidence only)
git diff --stat 7ad6e0c HEAD -- plugin policy harbor_ext/routed_pi.py   # must print nothing
N_CONCURRENT=1 scripts/run_config.sh Best tuning-runs/tuning-ids-2.txt tuning-runs/best-pdoc-0.3.0 > tuning-runs/best-pdoc-0.3.0.log 2>&1
#     check: decisions carry "budget", receipt budget_gate, plugin_loaded has build_info;
#     python3 -I tests/check_trace.py <trial>/agent/router/decisions.jsonl
# 3b. Best, all five (regardless of 3a)
N_CONCURRENT=1 MAX_ATTEMPTS=2 scripts/run_config.sh Best runs/heldout-ids.txt runs > runs/Best-run.log 2>&1
#     python3 -I tests/check_trace.py <trial>/agent/router/decisions.jsonl --heldout
```
After each config: key grep, commit + push. Then: scripts/collect_results.py (not written yet),
RESULTS/README/DESIGN/MEMO, finalise FAILURES/CLAIMS/KNOWN_GAPS (disclose retry 15 + working-turn cap in README).

This repo is my TRP2 Week 1 submission (10 Academy / tenx): **The Routed Harness**.
The full assignment is in `BRIEF.md` — read it before making design decisions.

## Current focus: the FINAL (due Saturday 20:00 UTC, 70%)
The Pi plugin that routes each call and sub-task to a model + reasoning effort, run through
Harbor on SWE-rebench: configurations A (pinned strongest, default effort), B (pinned
cheapest) and Best (plugin + my best engine) on EVERY id in the shared held-out list.

- FROZEN at the interim: `interim/` and `PREDICTIONS.md`. Do not edit them.
- Held-out ids arrive by Friday from the program team; commit unchanged as `HELDOUT.md`.
  Tune only on OTHER SWE-rebench tasks; tuning runs never go into RESULTS.md.
- Model pool: ≥2 models from ≥2 providers, most expensive ≥3× the cheapest per token.
  **Budget: $0, free tiers only** (decided 2026-12-11). Final pool:
  - **A** = `nvidia/nemotron-3-ultra-550b-a55b` (strongest; pinned, default effort)
  - **B** = `nvidia/nemotron-3.5-lightning-30b-a3b` (cheapest; pinned)
  - **Best** = plugin routing between those two, with Google `gemini-3.5-flash-lite`
    (`GEMINI_API_KEY`) as the second provider.
  - All configs: `--ak max_turns=80`, `-n 2`.
  - Costs are **list-price estimates** from `notes/prices.md`, not prices paid ($0 on free tiers).
    Disclose in KNOWN_GAPS.md. NVIDIA publishes no per-token price for its free API; the
    Nemotron rows are OpenRouter's list prices for the same models.
  - NVIDIA limits: the build.nvidia.com account page shows no credits or limits (checked
    2026-12-11); forum reports suggest ~40 RPM free (unofficial). Responses carry no rate-limit
    headers. Run scripts must back off on 429 and log every 429.
  Keys in env vars only, never written to a file: the three `export` lines (OPENROUTER/NVIDIA/
  GEMINI_API_KEY) are at the TOP of `~/.bashrc`, above its non-interactive return (moved
  2026-12-11; backup `~/.bashrc.bak`). Claude's shell inherits them only if Claude Code was
  started from a terminal opened after that change; otherwise prefix commands with
  `source ~/.bashrc;`. Check with yes/no only, never print values.
- Each task: 10–30 min, Docker ≥4 GB memory, ~30 GB disk.

## Deliverables (final, repo root unless noted)
- `README.md`     one command to install the plugin into pinned Pi; one command to run a
                  configuration through Harbor on a list of task ids; Pi version, Harbor
                  version, agent adapter; credit for forked code, my own parts marked
- `POLICY.md` + the policy file: allowed models, cost ceiling per task, latency target,
                  minimum tiers for sensitive paths, step-up / step-down / no-switch rules,
                  version number; readable by a non-engineer
- `DESIGN.md`     ≤2 pages: engines + shared interface; routing levels + context each gets;
                  switch-cost model; what each switch loses; compaction handling; whether a
                  model change takes effect at the next LLM call and how I tested it
- `HELDOUT.md`    the shared task-id list, unchanged
- `runs/`         Harbor output of A, B, Best on every held-out id (test result, provider-
                  reported usage, and the receipt for Best)
- `traces/`       one JSONL record per decision in Best runs (engine inputs/output, rule
                  fired, stay + switch estimates, reported usage, task outcome)
- `RESULTS.md`    one table, A/B/Best on held-out ids only: passed/total; cost per passed
                  task split cached-in / uncached-in / output; cache hit rate; median latency
                  per LLM call; wall-clock per task; number of switches. Say where Best < A.
- `FAILURES.md`   every plugin failure seen in runs, matched to a PREDICTIONS.md scenario
- `CLAIMS.md`, `KNOWN_GAPS.md`  each claim with confidence + file behind it; every known gap
- `MEMO.md`       one page to Copperline's VP Eng: recommendation first, saved/cost, what an
                  engineer sees, how to turn it off
- Also required in the plugin: `/route` command, per-task receipt (incl. labelled estimate of
  staying pinned to A's model), one command to switch routing off; a trace showing the
  plugin was loaded in a Harbor run.

## Rubric reminders (final)
- Gates: a number with no run file/trace = 0; a fabricated number disqualifies; RESULTS.md
  missing an id/config or reporting another task = 1 on Results integrity; an undisclosed
  gap caps every row at 3.
- Switch economics 15%; Policy and engines 15% (two engines behind one interface, floors
  applied after the engine); Context integrity 10% (no request rewriting outside sub-tasks,
  compaction = cache reset); Results integrity 20%; Failure prediction 10% (Brier vs
  FAILURES.md); Calibrated claims 15%; Explanation 10% (5 drawn decision records, memo);
  Ownership 5% (a finding with evidence).

## Rules for you (Claude)
- Never state provider prices or cache lifetimes from memory. Look them up in the
  current provider docs and note the date and URL in `notes/prices.md`.
- Never put API keys in this repo. Pi runs only inside a container.
- I don't have API credits from the program; prefer free tiers where possible.
- Keep claims honest: anything not verified goes in a "to verify" list.

## Plugin design decisions
These are commitments the final plugin must keep. PREDICTIONS.md relies on them.
1. **Switch only after a successful turn.** Never call `pi.setModel` in a `turn_end` whose
   message has `stopReason` `error` or `aborted`. Failed attempts also fire `turn_end`, and
   Pi's retry would go to the new model (Obs 1 + Obs 2; scenario 01).
2. **Set effort explicitly after every switch.** Call `pi.setThinkingLevel` after every
   `pi.setModel`, using the policy's level or the engineer's requested one, and log the level
   actually sent (`payload.reasoning`). Pi otherwise carries over the current, possibly
   clamped, level (Obs 5; `agent-session.js:2298-2309`; scenario 02).
3. **Estimate switch cost from published price sheets** (BRIEF "Every switch is priced before
   it happens"):
   - Per-provider cache lifetimes and write multipliers come from `notes/prices.md`, with a date.
   - Never use Pi's `CACHE_TTL_MS`, and never use a multiplier fitted on routes that report
     `cacheWrite: 0` (Obs 4; scenario 04).

## Progress (update as I go)
- [x] Repo created, brief + prices added, pushed to GitHub (private)
- [x] Free OpenRouter key set in ~/.bashrc (never commit it)
- [x] Pi test in Docker (observed evidence): Pi 1.8.0 pinned (`docker/`, `scripts/`).
      Obs 1–5 in `notes/observations.md` (2026-12-08):
      - Obs 1: upstream 429 + same-model retries, zero usage
      - Obs 2: setModel reaches the next call
      - Obs 3: cross-model thinking drop not exercised
      - Obs 4: OpenRouter reports cacheRead but never cacheWrite
      - Obs 5: clamped thinking level carried across a switch

      9 free calls used. R3 (compaction on switch) dropped: no free model with a small enough window.
- [x] Scenarios chosen + drafted: 01 plugin (429 counted as failure), 02 Pi (effort carry),
      03 provider (429s look free), 04 plugin (estimator TTL + write_mult)
- [x] world.md, SOURCES.md drafted
- [x] PREDICTIONS.md (review together): 03 0.30, 04′ 0.20, 01′ 0.07
- [x] Sim Hours conversion + Admission: world software/copperline-routing 0.2.1; 01′ v0.2.0,
      03 v0.2.1, 04′ v0.2.2 all admitted 2026-12-09 (see interim/ADMISSION.md)
- [ ] Tag interim-submission, make public, submit (Wed 20:00 UTC)

### Final
- [x] Machine check 2026-12-11: WSL 11 GiB RAM (no .wslconfig → WSL default), 8 threads
      (i5-10210U, 4 cores), 113 GB free on host C: (WSL disk + Docker data live there)
- [x] Docker Desktop + WSL integration: MemTotal 11.6 GiB, 8 CPUs (2026-12-11)
- [x] uv 0.13.14 + Harbor 0.28.0 installed (`uv tool install harbor==0.28.0`)
- [x] Oracle on swe-rebench/tobymao__sqlglot-4696: reward 1.0, 7m14s wall, 6m44s of it env setup
      (`tuning-runs/oracle-sqlglot-4696/`). Check it is not in HELDOUT.md when the list arrives.
- [x] Pi 1.8.0 pinned to NVIDIA nemotron-3.5-lightning on the same task (max_turns=40):
      reward 0.0 (hit the turn cap), 41 calls, 5m15s; details in notes/harbor-plan.md.
      Measure trials with `scripts/measure_trial.py <trial-dir>`.
- [x] Gemini key confirmed 2026-12-11 08:12 UTC (gemini-3.5-flash-lite HTTP 200; earlier 3.8-flash got 503)
- [x] Routing plugin v0.1.0 (rules engine): plan in notes/plugin-plan.md (approved 2026-12-11).
      27 offline tests pass; smoke + off switch + /route (RPC) pass; Best loads in Harbor (tuning).
- [x] Obs 6: Pi sends NO effort to NVIDIA (supportsReasoningEffort=false) → KNOWN_GAPS G2.
- [x] Obs 7 decision (2026-12-11): Pi starts in the task repo for A, B and Best alike
      (harbor_ext/pi_in_repo.py, resolved by the verifier's rule, fails loudly). A/B = PiInRepo,
      no extension; Best = RoutedPi(PiInRepo). Held-out check (no model calls):
      `INSTALL_ONLY=1 scripts/run_config.sh B <ids> <out>` then `scripts/verify_repo_dirs.py <job>`.
      Pinning check for A/B trials: `scripts/check_pinned.py <trial> <provider/model>`.
- [x] Tuning runs with repo start dir (sqlglot-4696, 2026-12-11; notes/evidence/tuning/): A, B, Best all
      reward 1.0. B hit 3× NVIDIA 429 while Best ran alongside (Pi retried, recovered). check_pinned
      passes for A and B; check_trace --heldout passes for Best (6 switches).
- [x] 429 safety net (2026-12-11): trial ended by 429 → "rate_limited" in runs/<cfg>/trial_status.jsonl,
      rerun after the batch, -n 1 from then on (chunks of 4); counted separately in RESULTS/KNOWN_GAPS G6.
      Tested with a stub harbor. CLAIMS draft: receipt "if pinned to A" est $0.082 vs A measured $0.135.
- [x] Plugin 0.2.0 / policy 1.1.0: llm-judge engine (ROUTER_ENGINE=llm-judge; tuning config BestJudge)
      and read-only `subtask` tool (gemini flash-lite → lightning fallback). 38 tests pass; live
      smokes pass (logs/smoke/*-llm-judge, *-subtask).
- [x] Tuning (sqlglot-4696, policy 1.1.1): Best rules 1.0 (35 calls, $0.022 list), BestJudge 1.0
      (43 calls + 12 judge, $0.016, but agent time 334 s vs 145 s). Judge 1.1.0 run had consulted every
      turn + 9/32 truncated → fixed in 1.1.1. Nemotron never called `subtask` unprompted (3 runs).
      Best for held-out = rules engine.
- [x] HELDOUT.md committed (4aa2ae7); repo-dir check 5/5; oracle 4/5 (ytmusicapi-909 fails, G9)
- [x] Plugin 0.3.0 / policy 1.2.0 (budget gate) frozen at 7ad6e0c
- [x] Harness fixes after held-out A attempts (2026-12-11): Pi retry 15 (e5b1169; runs/A-retry3, F-h0);
      working-turn cap harbor_ext/turn_cap.ts (runs/A-turncap429, F-h1). See RESUME HERE.
- [ ] Plugin, POLICY, DESIGN; A / B / Best runs; RESULTS, FAILURES, CLAIMS, KNOWN_GAPS, MEMO