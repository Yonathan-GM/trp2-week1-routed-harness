# Design: routed-pi (plugin 0.3.0, policy 1.2.0, frozen at commit 7ad6e0c)

A Pi 1.8.0 extension that picks the model for each LLM call and each sub-task. Every number comes from `policy/routing-policy.json`, explained in plain words in **POLICY.md**. Code: `plugin/routed-pi/`; tests: `tests/`.

## 1. Engines, one interface, floors after

- **Interface** (`engine.ts`): `decide(features, policy) → {tier, effort?, rule, reason, confidence, raw}`.
  - An engine only advises: it never calls `setModel`.
  - Every engine gets the same session `Features` from `signals.ts`: failed commands, repeated test failures, same-file edits, turns without progress, tests passing after an edit, and usage.
- **The engines:**
  - **rules** (no LLM; Best's engine): step up when any of 4 signals crosses its threshold; step down when tests pass after an edit, or after 5 clean turns.
  - **llm-judge:** asks lightning for a JSON answer. An unreadable or low-confidence answer means "stay". It was compared on tuning tasks only.
  - **Swapping:** change `engine` in the policy, or set `ROUTER_ENGINE`.
- **Router core** (`router.ts`): applied after the engine, in this order:
  1. no switch after a failed turn;
  2. the budget gate;
  3. floor: `max(engine tier, floor tier)`;
  4. same tier;
  5. minimum dwell (3 turns);
  6. final 4 turns reserved;
  7. step-down only if it pays back;
  8. step-up only within the ceiling.

  Engine output, and so task text, can raise a tier but never take it below a floor.

## 2. Two levels of routing

| level | context it receives | cost |
|---|---|---|
| **Between calls:** `turn_end` → `pi.setModel` + `pi.setThinkingLevel`, lightning ↔ ultra | Pi's own context, untouched (no request rewriting) | cold cache on the new model (section 3); the other model's thinking is dropped (section 4) |
| **Sub-task:** `subtask` tool → fresh read-only child `pi` (read, grep, find, ls), flash-lite then lightning | only the written spec `{goal, files, facts, constraints, expected_output}`, no parent history | the child's calls, always cold; a `level: subtask` record; counts toward the ceiling (held-out: 4 sub-tasks, $0.028) |

- **Does a model change take effect at the next call? Yes.**
  - **Source:** Pi reads the model before every request (`agent-loop.js:96-110`).
  - **Tested:** live in Obs 2 (2026-12-08).
  - **Held-out:** all 16 switches have `payload_model` = the new model.
- **Plugin loaded in Harbor:** the first trace line, `plugin_loaded`, carries `build_info` and the test switches (all null).

## 3. Switch-cost model (`estimator.ts`; prices only from the policy)

- **Inputs:** before every decision the plugin takes the next call's prefix P (previous prompt + output + new tool tokens) and checks whether the current model's cache is warm (time since its last call < `cache_lifetime_s`, and no compaction). From those it computes:
  - `stay = warm ? P_cached·cache_read + P_new·input + E·output : P·input + E·output`
  - `switch = P·input_new·cache_write_mult + E·output_new` (the new model starts cold)
  - `s` = steady-state saving per later call; `payback = (switch − stay) / s` calls.

  E is the median output tokens of the last 5 calls.
- **Logging:** the estimate is logged on every record, and the provider-reported usage on the same record (`estimate_check`).
- **The BRIEF's 60K example** (`tests/estimator.test.ts`):
  - stay = 60,000 × 0.05 = 3,000; switch = 60,000 × 1.25 ÷ 5 = 15,000;
  - s = 3,000 − 600 = 2,400, so payback is 5 calls;
  - so with a horizon of 4 there is no switch, and with 6 there is.
- **In our pool a step-down always pays at once.** Lightning's *uncached* input ($0.025/M) is cheaper than ultra's *cached* input ($0.06/M). Example, copier call 19:
  - P = 28,347, warm: stay on ultra $0.00497, switch to lightning $0.00072;
  - so the premium is negative and payback is 0 calls.

  A step-up never pays in money (copier call 11: switch $0.00758 against stay $0.00025, 31×). Step-ups are quality decisions, so the only cost check is the task ceiling.
- **Check against reported usage:**
  - **Cold switches:** on the 6 switches to a model with no live cache, the switch estimate was 0.98–1.13× the actual cost on 5, and 1.60× on 1.
  - **Return switches:** on the 8 switches *back* to a model used earlier, NVIDIA still served 15–40k cached tokens. The estimate assumes cold, so it was 1.8–4.3× too high (KNOWN_GAPS G15). The model's own cache survives a switch away and back.
- **Assumptions behind the prices:**
  - NVIDIA's cache lifetime (600 s) and coverage (79% / 54%) are observed lower bounds; there is no documentation (G5).
  - The write premium is assumed 1.0×, never fitted from `cacheWrite: 0` (design decision 3).

## 4. What a switch loses; compaction

- **Cache:** the new model cannot read the old one's cache, so the first call pays the full prefix at the input price. That was 14k–42k uncached tokens on the first switch to each model in our traces.
- **Thinking:** both models emit thinking blocks. Pi drops another model's thinking blocks from the next request (`transform-messages.js:95-96`), so the new model loses the old model's reasoning and keeps only text and tool calls. This rests on source only; payloads are not logged (G16).
- **Effort:** set explicitly after every switch (design decision 2). Pi sends no effort to NVIDIA models (G2), so effort is not a lever in this pool.
- **Tool and reasoning formats:** both tiers share one provider and API (NVIDIA, OpenAI-compatible), so tool calls carry over unchanged.
- **Compaction:** Pi's `session_compact` → `markCacheCold`. The next estimate treats the cache as cold, which makes it a cheap moment to switch, and a `compaction` record is written. This is unit-tested; no run reached compaction (G18). The plugin leaves Pi's context handling alone.

## 5. The budget gate and its trade-off

- **Rule** (policy 1.2.0, after the tuning overrun F-t1):
  - At the $0.10 ceiling: lightning, no payback check, no step-up. A floor still wins.
  - Before the ceiling: a step-up is refused if spend + switch + 8 calls on ultra would cross it.
- **On held-out:**
  - **ytmusicapi:** it fired at $0.1027 and held for 31 calls, but the task ended at $0.114 (the gate is soft).
  - **copier:** it refused 31 step-ups with $0.03–0.04 unspent. Best ended without a pass; A passed, spending $0.281 (F-h2).
- **The trade-off:** a single ceiling buys a cost bound at the price of hard tasks.

## 6. The three design decisions

1. **Switch only after a successful turn:** 0 of 16 switches followed one of 74 failed turns (`check_trace.py`).
2. **Set effort explicitly after every switch,** and log `effort_sent`.
3. **Price only from the policy's published sheets:** never Pi's `CACHE_TTL_MS`, and never a multiplier fitted on `cacheWrite: 0`.

The harness (repo dir, retry 15, 80-working-turn cap) is the same for all configurations: README.md, KNOWN_GAPS G1 and G6. The plugin's "turns left" still counts 429 turns (G13).
