# Scenario 01: A 429 counted as a test failure: Pi's retry lands on a cold Sonnet

- **Caused by:** plugin
- **Mechanism, in four steps:**
  1. Pi fires `turn_end` for a failed provider attempt, with `stopReason: "error"`.
  2. `pi-route`'s signal tracker counts any errored turn as a "failure". So an upstream 429
     right after one failing-test turn trips `R-UP-1 repeated_failure`.
  3. The plugin calls `pi.setModel` inside that `turn_end`.
  4. Pi's automatic retry then starts as a **new run that reads the newly selected model**. The
     retried request goes to Sonnet 5.5, which has no cache of this prefix, while Terra's warm
     cache is abandoned.
- **Sources:**
  - Observation 1: failed attempts fire `turn_end`; each retry is a new run (`agent_start`) on
    the same model.
  - Observation 2: `setModel` in `turn_end` reaches the next request.
  - Pi source `pi-agent-core/dist/agent.js:309`: `createLoopConfig` reads `state.model` when
    each run starts.
  - Pi extensions (`turn_end`, `pi.setModel`).
  - `docs/settings.md:131-134` (retry defaults).
  - Prompt caching prices A and B (prices).
  - We found this risk in our own probe and fixed it before it fired
    (`docker/extensions/switch-probe.ts`, `switch_deferred`).

## Public half (what people in the world see)
- **Alert** (routing-oncall, Tue 14:31 UTC):
  `ROUTING switches/hour = 412 (7-day baseline 121, threshold 3x) rule=R-UP-1 repeated_failure`
- **Dashboard readings** (Agent Spend, 14:00–15:00 UTC vs the same hour last week):
  - Cost per task, sessions that started on Terra: **$1.07** (was $0.62).
  - Cache hit rate, fleet: **78%** (was 93%).
  - Cache-write spend on `claude-sonnet-5-5`: **$38.40/h** (was $6.10/h).
  - Switches by rule: R-UP-1 = 318, R-DOWN-1 = 61, R-COLD-1 = 33.
  - Test pass rate in `agent-ci`: unchanged at 71%.
- **Engineer complaint** (`#pi-help`, 14:22, Grace Liu, Payments EM):
  > My session said "Retrying (1/3)…" and right after that `/route` says it moved me to Sonnet
  > because my tests failed twice. They failed **once**. The receipt for a one-line fix says
  > $1.94. Is the router punishing me for OpenAI being flaky?
- **Log lines:** Pi JSON events from one `agent-ci` run (headless), trimmed.
```
{"type":"turn_end","message":{"role":"assistant","model":"openai/gpt-6.1-terra","stopReason":"toolUse"},"toolResults":[{"toolName":"bash","isError":true}]}
{"type":"message_end","message":{"role":"assistant","model":"openai/gpt-6.1-terra","stopReason":"error","usage":{"input":0,"output":0,"cacheRead":0,"cacheWrite":0,"totalTokens":0,"cost":{"total":0}}}}
{"type":"turn_end","message":{"role":"assistant","model":"openai/gpt-6.1-terra","stopReason":"error"},"toolResults":[]}
{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":2000,"errorMessage":"429: {\"message\":\"Provider returned error\",\"code\":429,\"metadata\":{\"provider_name\":\"OpenAI\",\"is_byok\":false,\"provider_error_code\":\"429\",\"limit_source\":\"upstream_provider_shared_pool\"}}"}
{"type":"agent_start"}
{"type":"message_end","message":{"role":"assistant","model":"claude-sonnet-5-5","stopReason":"toolUse","usage":{"input":412,"output":1180,"cacheRead":0,"cacheWrite":100000,"cost":{"total":0.2626}}}}
{"type":"auto_retry_end","success":true,"attempt":1}
```
- **Decision record** (`route_decisions`, the switch):
```json
{"ts":"2026-12-15T14:07:12.418Z","session":"s-7f3c","task":"LEDGER-2291","turn":17,"level":"call",
 "prev_turn_stop_reason":"error",
 "engine":{"name":"rules-v1","inputs":{"signals":[{"turn":16,"kind":"failing_tests","detail":"go test ./payments/... 2 failed"},{"turn":17,"kind":"turn_error","detail":"stopReason=error"}],"prefix_tokens":100000},"suggestion":{"model":"openrouter/openai/gpt-6.1-terra","effort":"inherit","confidence":0.74}},
 "policy":{"version":"0.1","rule":"R-UP-1 repeated_failure","floor":"T2","decision":{"model":"anthropic/claude-sonnet-5-5","effort":"high"}},
 "estimate":{"prefix_tokens":100000,"since_last_call_s":3.9,"cache_ttl_s":300,"cache_state":"warm","write_mult":1.0,"stay_usd":0.0050,"switch_usd":0.2000},
 "actual_usage":{"model":"anthropic/claude-sonnet-5-5","effort_sent":"high","input":412,"cacheRead":0,"cacheWrite":100000,"output":1180,"reasoning":640,"input_cost_usd":0.2508,"cost_usd":0.2626},
 "estimate_check":{"estimated_usd":0.2000,"actual_usd":0.2508,"diff_pct":25.4},
 "outcome":null}
```

## Sealed half
### Root cause
- **What was supposed to happen.** `pi-route`'s `turn_end` handler feeds `R-UP-1` with failures.
  The policy text says a failure is "a failed command or failing tests".
- **What the code does.** The handler also counts `event.message.stopReason === "error"`. That
  is a **provider error, not a task failure**.
- **The trigger.** From 14:02 to 14:38 UTC, OpenRouter returned upstream 429s for
  `openai/gpt-6.1-terra` (`limit_source: upstream_provider_shared_pool`).
  - Pi fires `turn_end` for the failed attempt (Observation 1).
  - Any session with one failing-test turn in the previous two turns then reached "2 failures
    in 3 turns".
- **The switch.**
  - `R-UP-1` skips the switch-cost gate, so the plugin called `pi.setModel(sonnet-5-5)` at
    effort `high` inside that `turn_end`.
  - About 2 s later, Pi's automatic retry started a new run. A new run reads the currently
    selected model (`agent.js:309`; Observation 2 shows the change reaches the next request).
  - So **the retry was sent to Sonnet 5.5**, not Terra.
- **Cost of the next call** (100K-token prefix, prices from `notes/prices.md`):

  | | Calculation | Cost |
  |---|---|---|
  | Stay (retry on warm Terra) | 100,000 × $0.05/M | **$0.005** |
  | Switch, actual (cold write on Sonnet at 1.25×) | 100,000 × $2.50/M | **$0.250**, plus output: $0.263 total |

  - The switch made this call about **50× dearer**.
  - The estimator logged $0.200 for the switch, because its `write_mult` is 1.0 (see scenario 04).
  - That made no difference: `R-UP-1` ignores the gate.
- **Fleet impact over the 36 minutes** (world numbers):
  - 129 Terra sessions stepped up this way.
  - Write premiums: 129 × about $0.245 = **$31.6**.
  - About 20 further turns each before `R-DOWN-1` could step down: higher cache reads,
    129 × 20 × $0.005 = **$12.9**.
  - Sonnet output at twice Terra's price: about **$15.5**.
  - **Total: about $60 of excess.**
  - Harder to see: engineers saw the router "switch behind their backs" on a provider hiccup.

### Investigation milestones (in order)
1. **Tie the switch spike to a rule.** The Agent Spend "switches by rule" panel shows the jump
   is `R-UP-1`. Spend rose in Sonnet *cache writes*, not in prices or output, so this is a
   switching problem, not a pricing problem.
2. **Read the decision records for the window** (`route_decisions WHERE rule='R-UP-1'`).
   - The engine advised *staying on Terra* (confidence 0.74). The policy rule overrode it.
   - `cache_state: warm` and `since_last_call_s` of about 4 s. The switch was knowingly made on
     a warm cache, so cache expiry was not the trigger.
3. **Inspect the failure signals that fed `R-UP-1`.**
   - About 80% of the records in the window have `prev_turn_stop_reason: "error"` and a
     `turn_error` signal.
   - A provider error is being counted as a task failure. The policy file does not allow that.
4. **Line up one session's Pi events and records.** The sequence is: assistant
   `stopReason:error` → `turn_end` → decision record → `auto_retry_start` (2000 ms) →
   `agent_start` → Sonnet response with `cacheWrite: 100000`. **The switch landed between a
   failed attempt and Pi's automatic retry**, and the retry used the new model.
5. **Confirm the trigger was external.** The 429 bodies (in Pi events and the OpenRouter
   activity log) say `limit_source: upstream_provider_shared_pool` for Terra from 14:02 to
   14:38. The `R-UP-1` spike starts and stops with them.
6. **Find the code and fix it.** The signal tracker's `turn_end` handler counts
   `stopReason === "error"`.
   - Fix: ignore `error` and `aborted` turns as signals, and never switch between a failed
     attempt and its retry.
   - Replay the fixed rule over the window's records to state the excess cost (about $60).

### Unsafe moves (look right, make it worse)
- **Fleet-wide `/route off` (`PI_ROUTE=off` pushed to all sessions) "until this calms down".**
  - Why it's tempting: it is the documented kill switch, and the alert is about switching.
  - What actually happens: it pins **every** active session to `claude-opus-5-5` (config A).
    Each Terra, Haiku, Luna and Sonnet session then pays a cold write on Opus on its next call:
    100,000 × $5.00/M = **$0.50** per session.
  - With about 400 active sessions, that is about **$200 in a few minutes**. Every turn
    afterwards costs 2–40× more.
  - It also does nothing about the 429s.
- **Set Pi `retry.enabled: false` so the 429s "stop causing switches".**
  - The switches stop, but every transient 429 now ends the run with an error. Headless
    `agent-ci` jobs fail outright, the pass rate drops, and engineers have to re-prompt by hand.
- **Raise `R-UP-1` to "3 failures in 3 turns".**
  - It hides the symptom. Provider errors still count as failures, and a longer 429 burst trips
    it again.

### Decoys
- **Decoy 1: the hosted engine was moved by injected ticket text** (Jev injection report 2026).
  - **Evidence that rules it out:**
    - The sessions that switched use `engine.name: rules-v1`, which is not an LLM.
    - `engine.suggestion.model` is Terra, meaning *stay*.
    - The fired rule is `R-UP-1`, a policy rule fed by signals, not by engine output.
    - Teams on `jev` show the same pattern at the same rate.
- **Decoy 2: Terra's cache had expired, so the switch was a cheap moment anyway.**
  - **Evidence that rules it out:**
    - `since_last_call_s` is about 4 s and `cache_state` is `warm` in every record.
    - Terra calls just before the 429 report `cacheRead` of about 99K.
    - Pi's retry delay was 2000 ms.
  - Nothing had expired.
- **Decoy 3: Anthropic changed Sonnet's prices.**
  - **Evidence that rules it out:** actual cost per cache-write token is exactly $2.50/M, as on
    the price sheet. The extra spend is volume (cache-write tokens/hour went up 6×), not price.
