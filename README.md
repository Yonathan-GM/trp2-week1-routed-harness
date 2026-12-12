# The Routed Harness: routed-pi, a model router for the Pi coding agent

This repo is our TRP2 Week 1 submission (10 Academy).

routed-pi is a Pi extension that chooses the model for each LLM call and each sub-task, under a policy that a non-engineer can read. It is evaluated through Harbor on the shared held-out SWE-rebench tasks, against two pinned baselines.

- **Results:** **RESULTS.md**.
- **The one-page summary:** **MEMO.md**.
- **The rules, in plain words:** **POLICY.md**.

| | version |
|---|---|
| Pi | **1.8.0** (`@earendil-works/pi-coding-agent`), pinned in `docker/Dockerfile` and in Harbor (`--ak version=1.8.0`) |
| Harbor | **0.28.0** (`uv tool install harbor==0.28.0`); dataset `swe-rebench/swe-rebench-leaderboard` |
| Agent adapter | Harbor's Pi adapter `harbor.agents.installed.pi.Pi`, subclassed: `harbor_ext.pi_in_repo:PiInRepo` (A, B), `harbor_ext.routed_pi:RoutedPi` (Best) |
| Plugin / policy | routed-pi **0.3.0** / policy **1.2.0**, frozen at commit **7ad6e0c** for the held-out runs |

**Models:**
- **A:** `nvidia/nemotron-3-ultra-550b-a55b`.
- **B:** `nvidia/nemotron-3.5-lightning-30b-a3b`.
- **Best:** routes between those two. Sub-tasks go to `google/gemini-3.5-flash-lite`, with lightning as the fallback.

All three run on free tiers. Costs are list-price estimates (KNOWN_GAPS G4).

## Install the plugin into the pinned Pi (in a container)

Pi has no permission prompts, so it runs only in a container. Keys are passed as environment variables at run time and never written to a file.

```bash
docker build -t trp2-pi:1.8.0 docker/        # Pi 1.8.0, once
docker run --rm -it -e NVIDIA_API_KEY -e GEMINI_API_KEY \
  -v "$PWD/plugin/routed-pi:/plugin:ro" -v "$PWD/policy:/policy:ro" -e ROUTER_POLICY=/policy/routing-policy.json \
  -v "/path/to/your/repo:/work" -w /work \
  trp2-pi:1.8.0 --extension /plugin/index.ts --provider nvidia --model nvidia/nemotron-3.5-lightning-30b-a3b
```

**Checked on 2026-12-12:** this exact line was run once without a terminal (`-i` instead of `-it`), adding `--print "Reply with exactly OK. Do not use any tools."` and `-e ROUTER_OUT=/work/.router`. It made 1 lightning call, answered `OK`, and wrote `plugin_loaded` (0.3.0 / 1.2.0), a decision record and a receipt. The image's entrypoint warns when `OPENROUTER_API_KEY` is not set; the warning is harmless here.

**Inside a session:**
- **`/route`:** explains the latest decisions.
- **`/route off`:** pins Pi to A's model; `/route on` turns routing back on.
- **Off from the start:** set `ROUTER_MODE=off` or `"enabled": false` in the policy.
- **Where the output goes:** set `ROUTER_OUT` to choose where `decisions.jsonl` and the receipt are written.

## Run a configuration through Harbor on a list of task ids

You need Docker (4 GB or more per task) and Harbor 0.28.0. Put `NVIDIA_API_KEY` in the environment, plus `GEMINI_API_KEY` for Best. Run from the repo root:

```bash
N_CONCURRENT=1 MAX_ATTEMPTS=2 scripts/run_config.sh A    runs/heldout-ids.txt runs
N_CONCURRENT=2 MAX_ATTEMPTS=2 scripts/run_config.sh B    runs/heldout-ids.txt runs
N_CONCURRENT=1 MAX_ATTEMPTS=2 scripts/run_config.sh Best runs/heldout-ids.txt runs
python3 -I scripts/collect_results.py --root runs --configs A,B,Best --heldout   # the RESULTS table
```

**What `run_config.sh` does** (its header documents everything):
- **Ids file:** one SWE-rebench id per line.
- **Harbor call:** it calls `harbor run` with the right agent class, model and `--ak version=1.8.0 --ak max_turns=80`.
- **Bookkeeping:** it logs 429s, labels each trial `completed`, `rate_limited` or `infra_failed`, and reruns the ones that need it once.

**Checks after a run:**
- **A and B:** `scripts/check_pinned.py <trial> <model>`.
- **Best:** `tests/check_trace.py <trace> --heldout`.

## The harness: the same for A, B and Best (disclosed; KNOWN_GAPS G1, G6)

- **Pi starts in the task's repo** (`harbor_ext/pi_in_repo.py`), found by the task verifier's own rule. Stock Harbor starts Pi in `/`.
- **Pi retry is set to 15** (maximum delay 60 s), because the free NVIDIA tier returns many 429s.
- **The turn cap counts only working turns:** turns that ended on a provider error don't count, with a cap of 80 (`harbor_ext/turn_cap.ts`, which replaces Harbor's max-turns extension). Hard caps are 200 turns and 60 min.
- **Pi is installed with nvm `METHOD=script`,** so the install does not depend on `git clone` from github.com.

## Where everything is

| deliverable | file |
|---|---|
| Plugin | `plugin/routed-pi/` (`index.ts` wiring, `engine.ts` interface, `engines/rules.ts`, `engines/llm-judge.ts`, `router.ts`, `floors.ts`, `estimator.ts`, `signals.ts`, `subtask.ts`, `receipt.ts`, `trace.ts`, `policy.ts`) |
| Policy | `policy/routing-policy.json` (version 1.2.0) + **POLICY.md** |
| Design | **DESIGN.md** |
| Held-out ids | **HELDOUT.md** (unchanged); `runs/heldout-ids.txt` (the same ids, one per line) |
| Harbor output | `runs/A/`, `runs/B/`, `runs/Best/`: per trial `result.json` (test result), `agent/pi/sessions/*.jsonl` (provider-reported usage), `agent/turn-counter.json`; Best adds `agent/router/receipt.{json,md}`, `decisions.jsonl` and `429.jsonl` |
| Traces | `traces/Best__<task>.jsonl`: one record per decision, with `task_outcome` |
| Results | **RESULTS.md** (from `runs/results-draft.{md,json}`, made by `scripts/collect_results.py`) |
| Failures, claims, gaps | **FAILURES.md** (predictions scored), **CLAIMS.md**, **KNOWN_GAPS.md** |
| Memo | **MEMO.md** |
| Interim (frozen) | `interim/`, **PREDICTIONS.md** |
| Evidence not in RESULTS | `notes/evidence/tuning/` (tuning runs); `runs/A-retry3/`, `runs/A-turncap429/`, `runs/A-infra-github/` (earlier held-out A attempts with a different harness, never counted); `runs/oracle/` (oracle runs, G9) |
| Observations | `notes/observations.md` (Obs 1–7), `notes/prices.md` (prices with date and URL) |
| Tests | `tests/*.test.ts`, run offline: `docker run --rm --network none -v "$PWD:/w" -w /w --entrypoint node trp2-pi:1.8.0 --test tests/*.test.ts` (54 pass) |

## Credits, and which parts are ours

- **`plugin/routed-pi/subtask.ts`:** adapted from Pi 1.8.0's `examples/extensions/subagent/index.ts`, single-task mode only. The child invocation and the JSON usage parsing follow that example; 2 of its 116 lines are verbatim. The spec format, routing, fallback, timeout and records are ours.
- **`docker/Dockerfile`:** follows Pi's plain-Docker recipe (`docs/containerization.md` in the package).
- **`harbor_ext/*.py`:** subclass Harbor's Pi adapter; no Harbor code is copied. `turn_cap.ts` is ours. It keeps Harbor's budget sentence to the model word for word.
- **Everything else is ours:** the rest of `plugin/`, `policy/`, `harbor_ext/`, `scripts/` and `tests/`. No code was taken from pi-jev-router or other routers.

## What is in `runs/`, and why no Pi source is committed

`runs/` holds Harbor's output for each trial, as the brief requires. The Pi session files (`agent/pi.txt`, `agent/pi/sessions/*.jsonl`, `agent/trajectory.json`) include Pi's default system prompt as Pi sent it during our runs. That is recorded run output, not copied Pi source. No Pi source, Pi install or `node_modules` is committed (`.gitignore`).

## The predictions predate the held-out ids (git evidence)

| what | commit | date (commit time) |
|---|---|---|
| PREDICTIONS.md last changed (interim; tag `interim-submission`) | `f049d04` | 2026-12-09 18:46 EAT (15:46 UTC) |
| HELDOUT.md added (ids announced 2026-12-11 14:33 EAT) | `4aa2ae7` | 2026-12-11 14:45 EAT (11:45 UTC) |
| First held-out model run (A, Pi default retries; `runs/A-retry3/`, job `A-20261211T120603Z`) | committed in `8725c4b` | started 2026-12-11 12:06 UTC |

**How to check:**
- `git log --format='%h %cd %s' -- PREDICTIONS.md HELDOUT.md` shows these dates.
- `git diff f049d04 HEAD -- PREDICTIONS.md interim/` is empty: PREDICTIONS.md and `interim/` are unchanged since the interim tag.
- The held-out oracle run (`runs/oracle/oracle-heldout/`, no model calls) started at 12:03 UTC the same day.

## Post-freeze analysis

**ANALYSIS.md** replays the committed traces. It runs no new model calls and changes neither the plugin nor RESULTS.md. It covers a cache-aware switch estimate and a ceiling on actual spend.

## Final submission

- **Tag:** `final-submission`. It points at the commit that adds this section.
- **Deliverables commit:** `29fda2c775724769d2eb19c69eeb8c83bb44d0e2`, the tagged commit's parent. It holds every deliverable, including ANALYSIS.md; the tagged commit changes only this README section.
- **Superseded:** the tag first pointed at `31043b9` (before ANALYSIS.md).
