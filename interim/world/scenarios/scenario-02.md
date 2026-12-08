# Scenario 02: "--thinking off" comes back as "low": Pi carries a clamped effort across a switch

- **Caused by:** Pi (the plugin's `inherit` effort rule is where it shows)
- **Mechanism, in three steps:**
  1. **Clamp.** Sonnet 5.5 hides the `off` and `minimal` thinking levels in Pi's catalog
     (`thinkingLevelMap: {off: null, minimal: null}`). So when a session at `off` switches to
     Sonnet, Pi clamps the level up to `low` (`pi-ai/dist/models.js:716-745`).
  2. **Carry.** On the next `pi.setModel`, Pi picks the new level from:
     - the per-model setting, then
     - the global `defaultThinkingLevel` setting, then
     - **the current level**.

     Copperline sets neither setting, so the clamped `low` is carried to the next model
     (`pi-coding-agent/dist/core/agent-session.js:2298-2309`).
  3. **Effect.** Pi does not undo the clamp when switching back to a model that supports `off`.
     So GPT-6.1 Terra keeps reasoning at `low` for the rest of the session.
- **Sources:**
  - **Observation 5:** observed live on 2026-12-08. `--thinking off` became `minimal` on flint
    and stayed `minimal` after a switch to nemotron, which supports off; nemotron then spent
    31 reasoning tokens on "OK".
  - Pi source lines above. Pi's catalog maps for `claude-sonnet-5-5` and `openai/gpt-6.1-terra`
    (`notes/observations.md`).
  - Pi extensions (`pi.setModel`, `thinking_level_select`).
  - Prompt caching prices B (Terra output price).

## Public half (what people in the world see)
- **Alert** (routing-oncall, Thu 11:05 UTC):
  `FAST-LANE latency: median per LLM call 4.8 s > target 3.0 s (1 h window, model=openai/gpt-6.1-terra)`
- **Dashboard readings** (Agent Spend, fast lane, today vs last week):
  - Terra median latency per call: **4.8 s** (was 2.1 s).
  - Terra output tokens per call: **710** (was 95). Terra spend: +$31/day.
  - Fleet cache hit rate is unchanged (91%), and so is switches/hour.
  - The receipts' "reasoning" column is no longer 0 for fast-lane tasks.
- **Engineer complaint** (`#pi-help`, 10:48, a merchant-portal engineer):
  > I run `pi --thinking off` for quick lookups. This morning the router bumped me to Sonnet
  > for a few turns and then `/route` said "stepped back down to Terra". Since then every
  > answer takes 5 seconds and the receipt shows 24k reasoning tokens. I turned thinking OFF.
  > Is the router turning it back on behind my back?
- **Log lines:** Pi session JSONL for that session, entry types only, trimmed.
```
{"type":"model_change","provider":"openrouter","modelId":"openai/gpt-6.1-terra"}
{"type":"thinking_level_change","thinkingLevel":"off"}
{"type":"message","message":{"role":"assistant","model":"openai/gpt-6.1-terra","usage":{"input":310,"output":88,"cacheRead":38912,"reasoning":0}}}
{"type":"model_change","provider":"anthropic","modelId":"claude-sonnet-5-5"}
{"type":"thinking_level_change","thinkingLevel":"low"}
{"type":"message","message":{"role":"assistant","model":"claude-sonnet-5-5","usage":{"input":402,"output":540,"cacheWrite":40960,"reasoning":301}}}
{"type":"model_change","provider":"openrouter","modelId":"openai/gpt-6.1-terra"}
{"type":"message","message":{"role":"assistant","model":"openai/gpt-6.1-terra","usage":{"input":1290,"output":702,"cacheRead":40960,"reasoning":588}}}
```
- **Decision record** (`route_decisions`, the step-down):
```json
{"ts":"2026-12-17T10:31:55.002Z","session":"s-21aa","task":"interactive","turn":12,"level":"call",
 "prev_turn_stop_reason":"toolUse",
 "engine":{"name":"rules-v1","inputs":{"signals":[{"turn":9,"kind":"tests_pass"},{"turn":10,"kind":"tests_pass"},{"turn":11,"kind":"tests_pass"}],"prefix_tokens":41200},"suggestion":{"model":"openrouter/openai/gpt-6.1-terra","effort":"inherit","confidence":0.81}},
 "policy":{"version":"0.1","rule":"R-DOWN-1 green_streak","floor":"none","decision":{"model":"openrouter/openai/gpt-6.1-terra","effort":"inherit"}},
 "estimate":{"prefix_tokens":41200,"since_last_call_s":6.2,"cache_ttl_s":300,"cache_state":"warm","write_mult":1.0,"stay_usd":0.0041,"switch_usd":0.0412},
 "actual_usage":{"model":"openrouter/openai/gpt-6.1-terra","effort_sent":"low","input":1290,"cacheRead":40960,"cacheWrite":0,"output":702,"reasoning":588,"input_cost_usd":0.0033,"cost_usd":0.0068},
 "estimate_check":{"estimated_usd":0.0412,"actual_usd":0.0033,"diff_pct":-91.9},
 "outcome":null}
```

## Sealed half
### Root cause
- **What happened in Pi:**
  - The engineer started on Terra with `--thinking off`. Pi recorded `thinking_level_change: off`.
  - At turn 6, `R-UP-2 churn` moved the session to Sonnet 5.5. `R-UP-2` leaves effort as
    `inherit`, so the plugin only called `pi.setModel`.
  - Pi asked for the current level, `off`. Sonnet 5.5 hides `off` and `minimal`, so Pi clamped
    it to **`low`** and recorded a `thinking_level_change`.
  - At turn 12, `R-DOWN-1` moved back to Terra, again with `inherit`. In `setModel`, Pi found no
    per-model setting and no global `defaultThinkingLevel`, so it reused the **current level,
    `low`**.
  - Terra supports `off` (sent as `none`), but nothing set it back. No new
    `thinking_level_change` was written, because the level did not change.
- **The plugin's part:**
  - The record does show the mismatch: `policy.decision.effort: inherit`, but
    `actual_usage.effort_sent: low`.
  - v0.1 does not alert on it.
  - `inherit` hides *what* the engineer asked for. That `off` is only visible in the session
    JSONL, so nobody compared the two.
- **A separate estimator gap, not the cause here:**
  - The step-down record's `estimate_check` shows **−91.9%** (estimated $0.0412, actual $0.0033).
  - v0.1 prices every switch target as a cold write. Terra's cache was still warm from turn 5
    (`cacheRead: 40960`), so the return was far cheaper than estimated.
  - That is the scenario 04 family of estimator errors. It made the step-down *cheaper*, not
    slower, so it does not explain the latency.
- **Numbers** (Terra output $5.00/M; world session counts):
  - About 600 extra reasoning tokens per call → **$0.0030 per call**.
  - About 38 calls left in a session → about **$0.11 per session**.
  - About 280 fast-lane sessions a day had a step-up then a step-down → about **$31/day**.
  - The real damage is the latency target (median 4.8 s against 3.0 s) and trust. This is
    exactly the "switches behind their backs" fear in the VP's note.
- **Variant:** sessions that stepped up through `R-UP-1` (which sets `high`) carry **`high`**
  back to Terra. That is 9% of the affected sessions, and the most expensive ones.

### Investigation milestones (in order)
1. **Scope the latency breach.** Split Terra latency by "session had a step-up earlier".
   Sessions with no earlier step-up are normal (2.0 s); sessions with one are at 4.8 s. The
   problem follows routing history, not the model.
2. **Check usage and effort on those calls.**
   - In the decision records, Terra calls after `R-DOWN-1` have `reasoning` between 400 and 700,
     with `effort_sent: low` under a policy effort of `inherit`.
   - The same sessions had `reasoning: 0` on Terra before the step-up.
   - The latency is extra output, *requested by our own request*, not a slow provider.
3. **Read the session JSONL for one affected session.**
   - `thinking_level_change`: `off` at start, then `low` at the `model_change` to Sonnet.
   - **No change** at the `model_change` back to Terra.
   - So the level was raised at the step-up and never restored.
4. **Explain the clamp.** Pi's catalog gives `claude-sonnet-5-5` `thinkingLevelMap` with
   `off: null, minimal: null`. `clampThinkingLevel` moves `off` up to `low`
   (`pi-ai/dist/models.js:716-745`). This is documented behaviour: "null hides the level"
   (`docs/models-configuration.md:37`).
5. **Explain the carry and reproduce it.**
   - `_getThinkingLevelForModelSwitch` (`agent-session.js:2298-2309`) returns: per-model setting
     → global default → current level.
   - Copperline sets neither setting. Confirm that with `~/.pi/agent/settings.json` in the
     image.
   - Reproduce in the tuning lane with two free models, one hiding `off` (Observation 5 is
     exactly this test).
6. **Fix it in the plugin.**
   - Record the engineer's requested level at `session_start`.
   - After every `pi.setModel`, call `pi.setThinkingLevel` with the policy's level or the
     requested one.
   - Resolve `inherit` to the engineer's level in the record.
   - Alert when `effort_sent` differs from the policy's effort.
   - Replay `R-DOWN-1` records to list the affected sessions.

### Unsafe moves (look right, make it worse)
- **Set `defaultThinkingLevel: "off"` in the fleet's Pi settings.**
  - Why it's tempting: it is one line. In a quick test it makes the step-down return to `off`,
    because the global default comes before the current level in `setModel`.
  - What actually happens: `defaultThinkingLevel` is also **the startup level for every new
    session** (`docs/settings.md:15`). Copperline currently relies on Pi's default (`medium`).
    Every session would now start at `off`.
    - Opus (config A) and Sonnet can't do `off`, so they are clamped to `low`.
    - Every `R-DOWN-1` and `R-COLD-1` switch on non-fast-lane sessions also resets them to `off`.
  - The result is a fleet-wide quality drop on the hard tasks, which no dashboard shows as a
    cost.
- **Disable `R-DOWN-1` "so sessions never come back down".**
  - Fast-lane sessions stay on Sonnet at `low`. That costs twice Terra per input token and
    output, and the latency stays above target.
- **Open a ticket with OpenAI/OpenRouter about Terra latency** and wait.
  - It burns days, and the evidence (decoy 1) already shows the provider is not slow.

### Decoys
- **Decoy 1: Terra got slower at OpenAI/OpenRouter.**
  - **Evidence that rules it out:**
    - Terra calls in sessions with no step-up have a median of 2.0 s in the same hour, with
      `reasoning: 0`.
    - Latency per *output token* is unchanged.
    - The slow calls are slow because they produce about 7× more output, and the request asked
      for reasoning at `low`. The step-down records' timestamps line up with the jump.
- **Decoy 2: the hosted engine started recommending higher effort.**
  - **Evidence that rules it out:**
    - The affected sessions use `rules-v1`.
    - The engine's suggested effort and the policy's decision are both `inherit` in every
      `R-DOWN-1` record.
    - The same effect appears on teams using `jev`.
  - Neither the engine nor the policy set `low`. Pi did, inside `setModel`.
- **Decoy 3: the engineer's `--thinking off` flag was never applied.**
  - **Evidence that rules it out:** the session JSONL starts with `thinking_level_change: off`,
    and Terra calls before the step-up report `reasoning: 0`.
