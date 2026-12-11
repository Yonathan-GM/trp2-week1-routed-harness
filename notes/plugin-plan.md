# Plan: the routing plugin ("routed-pi") for the Week 1 final

## Context
The final (Sat 20:00 UTC, 70%) needs a Pi 1.8.0 extension that routes each LLM call and each
sub-task to a model and effort. It runs through Harbor 0.28.0 on SWE-rebench as config **Best**,
next to **A** (`nvidia/nemotron-3-ultra-550b-a55b`, pinned, default effort) and **B**
(`nvidia/nemotron-3.5-lightning-30b-a3b`, pinned).
- Run settings: `max_turns=80`, `-n 2`. Budget $0; costs are list-price estimates.
- The rubric grades:
  - switch economics;
  - policy/engine separation, with floors;
  - context integrity;
  - per-decision traces;
  - `/route`, receipts and an off switch;
  - our 3 committed design decisions (CLAUDE.md), which PREDICTIONS.md relies on.

Decisions taken (2026-12-11):
- Engine 1 = rules on session signals (no LLM) = **Best**.
- Engine 2 = LLM judge (Nemotron lightning), compared on tuning tasks only.
- `gemini-3.5-flash-lite` is used **for sub-tasks only** (fresh context, cache cold anyway), with
  lightning as the fallback.
- Routing mechanism: `pi.setModel` + `pi.setThinkingLevel` in `turn_end`, confirmed live (Obs 2).
  Not the virtual-model API from `examples/extensions/jev-router.ts`: our decisions and
  observations are built on `setModel`, and `route()` would also run on retries (scenario 01).

## Layout (new files)
```
plugin/routed-pi/            Pi extension, TypeScript, no runtime deps (type-only imports)
  index.ts                   wiring: events, setModel/setThinkingLevel, tool + command registration
  policy.ts                  load + validate the policy JSON; no constants elsewhere
  engine.ts                  interface Engine { name; decide(SessionFeatures, Policy): EngineAnswer }
  engines/rules.ts           engine 1: signal rules (no LLM)
  engines/llm-judge.ts       engine 2: lightning via ctx.modelRegistry.complete(), JSON-only answer
  signals.ts                 features from session events (pure functions)
  floors.ts                  applyFloors(answer, features, policy) → final tier (runs AFTER the engine)
  estimator.ts               stay / switch cost estimate from policy prices (pure)
  subtask.ts                 `subtask` tool: spawn child `pi` with a written spec (adapted from
                             examples/extensions/subagent/index.ts, single-task mode only)
  trace.ts, receipt.ts       JSONL decision records; end-of-task receipt (json + md)
  route-command.ts           /route [explain|off|on|status] text formatting (pure)
policy/routing-policy.json   v1.0.0: models, prices (copied from notes/prices.md with date+URL),
                             tiers, thresholds, floors, rules. The single source of every number
POLICY.md                    the same policy in plain words, for a non-engineer
harbor_ext/routed_pi.py      RoutedPi(Pi) Harbor agent: uploads plugin + policy, adds --extension
scripts/run_config.sh        A|B|Best × task-id list → harbor run; 429 back-off + 429 log
scripts/collect_results.py   runs/ + traces/ → RESULTS.md table (reuses scripts/measure_trial.py)
tests/*.test.ts              node:test unit tests for the pure modules
```

## Policy file (`policy/routing-policy.json`; nothing hard-coded)
- `version`, `enabled`, `engine: "rules" | "llm-judge"`, `pinned_fallback` (A's model, used by "off").
- `models[]`: id, provider, tier (0 = lightning, 1 = ultra, `subtask` = flash-lite), default effort,
  prices $/M (input, cache_read, cache_write_mult, output), cache_lifetime_s, `source` + date.
  - Nemotron: OpenRouter list prices (notes/prices.md, 2026-12-11).
  - Cache lifetime: from a probe (step 0), labelled "observed", because NVIDIA documents none.
  - `cache_write_mult` = 1.0, labelled "assumption — provider reports no cache writes". Never
    fitted from `cacheWrite: 0` routes (decision 3).
- `cost_ceiling_per_task_usd` (list-price estimate), `latency_target_s` (median per call).
- `floors`: sensitive path globs (e.g. `setup.py`, `pyproject.toml`, `**/migrations/**`,
  `.github/**`) → minimum tier 1 for the turn that edits them.
- `step_up`, `step_down`, `no_switch` thresholds (below), `payback_horizon_calls`, `min_dwell_turns`.

## Engines (one interface, swappable by changing `engine` only)
- Interface: `decide(features, policy) → { tier, effort, reason, confidence, raw }`.
  Both engines see the same `SessionFeatures`; neither can call `setModel`.
- **Rules (no LLM)**, step up to tier 1 when any ≥1 fires (2 signals minimum; we use 4):
  1. `failed_commands_recent ≥ N` (bash tool results with `isError`/non-zero exit in the last K turns);
  2. `failing_tests_repeat ≥ N` (test runs still reporting FAILED after an edit);
  3. `same_file_edits ≥ N` (one file edited repeatedly);
  4. `turns_without_progress ≥ N` (no successful edit and no new passing tests).
  - **Step down** to tier 0 when a test run passes after an edit, OR after `M` clean turns on tier 1,
    and only if the estimator says the switch pays back (below).
- **LLM judge**: lightning gets a ≤1k-token feature summary plus the last tool outputs, truncated,
  and must answer JSON `{tier, effort, reason}`. Invalid or failed → "stay". It sees task text, so
  it can be pushed by injected text; floors still apply, and it can never go below them.
- `floors.ts` runs after either engine: `final_tier = max(engine_tier, floor_tier)`.

## Switch-cost estimator (`estimator.ts`, decision 3)
For the next call, with prefix P tokens (last call's input + cacheRead + new tool-result tokens),
`warm = now − last_call_end < cache_lifetime_s(current)`:
- `cost_per_call(m) = P_cached·cache_read_m + P_new·input_m + expected_output·output_m`,
  with `expected_output` = median output tokens of the last K calls (K in the policy).
- `stay = warm ? cost_per_call(cur) : P·input_cur + expected_output·output_cur`
- `switch = P·input_new·cache_write_mult_new + expected_output·output_new` (new model: cold cache)
- steady-state saving per later call: `s = cost_per_call(cur) − cost_per_call(new)`. This is the full
  per-call difference (cached input + new input + output), not just the cache-read difference.
- **Step-down** only if `s > 0` and `(switch − stay) < s × min(payback_horizon_calls, turns_left)`.
  The trace logs the payback in calls, `(switch − stay) / s`.
- Unit test with the BRIEF's 60k example. Prices normalised to frontier input = 1, cache read 0.05,
  write ×1.25; the cheap model is 1/5 of that; `P_new = 0`, `expected_output = 0`.
  Expect `stay = 3,000`, `switch = 15,000`, `s = 3,000 − 600 = 2,400`, payback = 5 calls.
  So with a horizon of 4 → no switch; with 6 → switch.
- **Step-up** is a quality decision. The extra cost is logged and checked against the task's cost
  ceiling. Not taken if it would breach the ceiling.
- Cheap moments: the cache is cold (idle gap > lifetime, just after `session_compact`, or the start of
  a sub-task). There the premium is ~0 and switching is allowed by the estimator.
- Every estimate is logged; the call's reported usage is logged next to it (estimate vs actual).

## Our 3 design decisions → code
1. `turn_end`: if `event.message.stopReason ∈ {error, aborted}` → log `no_switch: failed_turn`,
   and never call `setModel` (scenario 01).
2. After every `setModel`, call `setThinkingLevel(policy effort)`. `before_provider_request` logs
   `payload.reasoning`/`reasoning_effort` actually sent, and the trace flags any mismatch (scenario 02).
3. Prices and lifetimes only from the policy file (sourced from notes/prices.md). Pi's `CACHE_TTL_MS`
   and Pi's built-in cost table are never read (scenario 04).
Also: `min_dwell_turns` hysteresis; no switch in the last `payback_horizon` turns before `max_turns`;
`session_compact` → mark the cache cold (compaction = cache reset).

## Sub-task routing (second level)
- `subtask` tool, registered with `pi.registerTool`. The parent writes a spec `{goal, files[], facts[],
  constraints, expected_output}`.
- The plugin spawns `pi --mode json -p --no-session --model <routed> --tools read,grep,find,ls,bash`
  with only that spec. No parent history: that is what the child receives.
- The router picks the child's model by sub-task kind: read-only scout → `google/gemini-3.5-flash-lite`,
  falling back to lightning if Gemini fails.
- The child's usage is summed from its JSON events and written as its own `level: "subtask"` record.
- A one-paragraph tool description tells the main agent when to delegate. No other prompt rewriting.
- Risk: Nemotron may never call the tool. Measured on tuning; disclosed in KNOWN_GAPS if unused.

## Engineer-facing parts
- Traces: `$ROUTER_OUT/decisions.jsonl`, one record per call it governed (decision made at
  `turn_end`, completed at that call's `message_end`). Fields:
  - inputs: features;
  - engine answer, rule fired, floor applied, final model + effort, effort actually sent;
  - stay/switch estimates, reported usage (input / cacheRead / cacheWrite / output);
  - `task_outcome`, filled after the run from Harbor's `result.json` by `collect_results.py`.
- 429s: `after_provider_response` status 429 → `429.jsonl` record (time, model, retry-after).
- Receipt at `agent_settled`: `receipt.json` + `receipt.md` containing:
  - model mix, list-price cost split cached / uncached / output, cache hit rate, switches;
  - **"estimated cost if pinned to A's model (estimate)"**: same calls repriced at ultra prices,
    assuming the same token counts (labelled estimate).
- `/route` explains the last N decisions in plain words. `/route off` → `setModel(pinned_fallback)`,
  effort default, engine disabled. Env `ROUTER_MODE=off` does the same for headless/Harbor runs.

## Harbor: loading the plugin for Best
- `harbor_ext/routed_pi.py`: `RoutedPi(Pi)`.
  - In `install()`: `super()`, then upload `plugin/routed-pi/*` + the policy to
    `/tmp/harbor-pi-agent/routed-pi/` via `_upload_config_text`.
  - Override `build_cli_flags()` to append `--extension /tmp/harbor-pi-agent/routed-pi/index.ts`
    (the same mechanism Harbor uses for max-turns, `pi.py:511-518`).
- Run:
  `harbor run --agent-import-path harbor_ext.routed_pi:RoutedPi -m nvidia/nvidia/nemotron-3.5-lightning-30b-a3b
  --api-key-name NVIDIA_API_KEY --ae 'GEMINI_API_KEY=${GEMINI_API_KEY}' --ae ROUTER_OUT=/logs/agent/router
  --ak version=1.8.0 --ak max_turns=80 -n 2 ...`
  - The single-quoted `${…}` template is meant to keep the key out of argv and config. To verify:
    grep `config.json`.
- Proof of loading: the first trace record `{event: "plugin_loaded", version, policy_version}` plus
  `session_start` notify text in `pi.txt`.

## Test-only switches
- `ROUTER_FORCE_STEP_UP_AT`, `ROUTER_FORCE_STEP_DOWN_AT` (and any later ones) are **off by default**
  (unset = disabled).
- The `plugin_loaded` record logs every test switch's value (`test_switches: {…}`, `null` when off).
  `collect_results.py` fails if any held-out Best trace has a non-null test switch.

## Order of work (deadline-driven; Fri 21:00 EAT = 18:00 UTC checkpoint)
- **Parallel track:** A and B don't need the plugin. Write `scripts/run_config.sh` (with 429 back-off and
  429 log) first. As soon as HELDOUT.md exists, start the A and B held-out runs in the background.
0. Gates:
   - retry the Gemini key once;
   - verify the flash-lite price row verbatim → notes/prices.md;
   - NVIDIA cache-lifetime probe (identical 8k prompt at +1, +5, +10 min) **in the background**.
1. Policy JSON + POLICY.md + loader/validator.
2. Pure modules + unit tests: **rules engine, floors, estimator only** (+ signals they need).
   `docker run trp2-pi:1.8.0 node --test tests/` (Node 24 strips TS types), no network.
3. index.ts wiring + trace + 429 log + receipt + `/route` + off switch.
4. **Local smoke test** (in `trp2-pi:1.8.0`, toy git repo with one failing test, `ROUTER_FORCE_STEP_UP_AT=2`,
   ≤12 lightning calls). Check:
   - a decision record per call;
   - one switch only after a successful turn;
   - effort sent = policy effort;
   - estimate next to actual usage;
   - receipt written; `/route` text via `pi --mode rpc`; `ROUTER_MODE=off` pins A.
5. RoutedPi agent → `--dry-run` → one Best run on the tuning task `tobymao__sqlglot-4696`.
   Check `plugin_loaded` (all test switches null) in the trace and no keys in the job dir.
6. **Only after step 5 works:** llm-judge engine, then the `subtask` tool, each with a tuning run.
   If step 5 isn't done by Fri 21:00 EAT, llm-judge stays minimal (interface + JSON answer + floors,
   tuning comparison only). What's missing goes into KNOWN_GAPS.md.
7. Best held-out runs; `collect_results.py`; then RESULTS/DESIGN/README/FAILURES/CLAIMS/KNOWN_GAPS/MEMO.
   `interim/` and `PREDICTIONS.md` stay untouched.

## Verification
- Unit tests pass in the pinned image, offline.
- Smoke test: assertions over `decisions.jsonl` (script `tests/check_trace.py`): no `setModel` after an
  error/aborted turn; `effort_sent == effort_policy` after every switch; every switch has stay+switch
  estimates; every record has reported usage.
- Harbor tuning run: reward recorded; `plugin_loaded` present; `measure_trial.py` figures match receipt
  totals; `grep -rF "$NVIDIA_API_KEY"`/`"$GEMINI_API_KEY"` over the job dir is empty.

## Known risks (go to KNOWN_GAPS if they hold)
- Two runs at `-n 2` × ~17 calls/min is near the unofficial ~40 RPM NVIDIA limit → back-off in run script.
- Costs are list prices for models we used free; NVIDIA cache write premium unknown (assumed 1.0×).
- flash-lite free tier has no context caching and its prompts are used by Google.
- Agent setup costs ~2.6 min per trial (npm install inside the task container).
