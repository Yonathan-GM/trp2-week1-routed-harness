# Scenario 03: Throttled sub-tasks look free: upstream 429s leave zero usage, and the savings panel celebrates

- **Caused by:** provider (OpenRouter's upstream pool for `openai/gpt-6-luna` throttles), made
  invisible by how Pi records failed attempts.
- **Mechanism, in four steps:**
  1. **Throttling.** The upstream returns HTTP 429 through OpenRouter
     (`limit_source: upstream_provider_shared_pool`, not Copperline's own key limit).
  2. **Same-model retries.** Pi retries automatically on **the same model**: by default up to 3
     retries, starting at 2 s and backing off exponentially (`docs/settings.md:131-134`).
  3. **Zero usage.** Each failed attempt is stored as an assistant message with
     `stopReason: "error"` and **all-zero `usage` and `cost`**.
  4. **Invisible to the dashboard.** Agent Spend counts calls, latency and cost from usage on
     assistant messages, so failed attempts are invisible. Failed sub-tasks show up as $0.00
     sub-tasks, and the time is lost.
- **Sources:**
  - **Observation 1:** observed live on 2026-12-08. Three 429s from Google AI Studio's shared
    pool through OpenRouter; Pi retried on the same model at 2000 ms then 4000 ms; every failed
    attempt had zero usage; `limit_source: upstream_provider_shared_pool`.
  - Pi 1.8.0 `docs/settings.md:131-139` (retry settings, and the warning about provider-level
    retries).
  - Gateway free-tier limits (key-level limits, the decoy).
  - Prompt caching prices B (Luna prices).

## Public half (what people in the world see)
- **Alert** (DevProd, Wed 16:41 UTC):
  `agent-ci wall time p90 = 41 min > 35 min (job=agent-ci, 30-min window); timeouts 7% (45-min limit)`
- **Dashboard readings** (Agent Spend, 16:00–17:00 UTC):
  - **Sub-task savings** (estimated parent-model cost of the delegated work − actual sub-task
    cost): **$221/h, a record** (typical $140/h).
  - Luna sub-task cost: median **$0.0000** (typical $0.0031).
  - Median latency per LLM call: 3.9 s (typical 4.0 s). Calls per task: normal.
  - Cache hit rate: 90% (normal).
  - Spend per hour on `claude-sonnet-5-5` and `gpt-6.1-terra` (the parents) up 18%.
- **Engineer complaint** (`#pi-help`, 16:30, Tomás Brennan, DevProd):
  > Half the agent-ci jobs in the last 30 min are sitting on "Retrying (3/3)" in a subagent,
  > then the parent redoes the work itself. Lucía's dashboard says sub-tasks are cheaper than
  > ever, and my jobs are timing out. Which one is lying?
- **Log lines:** Pi JSON events from one child (sub-task) process, trimmed. The 429 body fields
  have the same form as Observation 1.
```
{"type":"message_end","message":{"role":"assistant","model":"openai/gpt-6-luna","stopReason":"error","usage":{"input":0,"output":0,"cacheRead":0,"cacheWrite":0,"totalTokens":0,"cost":{"total":0}}}}
{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":2000,"errorMessage":"429: {\"message\":\"Provider returned error\",\"code\":429,\"metadata\":{\"provider_name\":\"OpenAI\",\"is_byok\":false,\"provider_error_code\":\"429\",\"limit_source\":\"upstream_provider_shared_pool\"}}"}
{"type":"auto_retry_start","attempt":2,"maxAttempts":3,"delayMs":4000,"errorMessage":"429: …same…"}
{"type":"auto_retry_start","attempt":3,"maxAttempts":3,"delayMs":8000,"errorMessage":"429: …same…"}
{"type":"auto_retry_end","success":false,"attempt":3,"finalError":"429: …same…"}
```
- **Decision record** (`route_decisions`, the sub-task):
```json
{"ts":"2026-12-16T16:22:40.771Z","session":"s-c019","task":"AUTH-884","turn":9,"level":"subtask",
 "prev_turn_stop_reason":"toolUse",
 "engine":{"name":"rules-v1","inputs":{"spec_tokens":17950,"sensitive_paths":false},"suggestion":{"model":"openrouter/openai/gpt-6-luna","effort":"low","confidence":0.88}},
 "policy":{"version":"0.1","rule":"R-SUB-1 subtask","floor":"none","decision":{"model":"openrouter/openai/gpt-6-luna","effort":"low"}},
 "estimate":{"prefix_tokens":17950,"since_last_call_s":0,"cache_ttl_s":300,"cache_state":"cold","write_mult":1.0,"stay_usd":0.0100,"switch_usd":0.0018},
 "actual_usage":{"model":"openrouter/openai/gpt-6-luna","effort_sent":"low","input":0,"cacheRead":0,"cacheWrite":0,"output":0,"reasoning":0,"input_cost_usd":0,"cost_usd":0},
 "estimate_check":{"estimated_usd":0.0018,"actual_usd":0,"diff_pct":-100.0},
 "outcome":"error"}
```

## Sealed half
### Root cause
- **The trigger.** From 16:08 to 16:55 UTC, OpenRouter's upstream pool for `openai/gpt-6-luna`
  returned 429s.
- **What `R-SUB-1` did.** It routed most sub-tasks to Luna. Each child Pi process sent its
  request and got a 429.
- **What Pi did.**
  - Pi retried **on the same model** three times (2 s, 4 s, 8 s). It has no rule to fall back to
    another model, and policy v0.1 has none either.
  - Each attempt was recorded with zero usage.
  - After about 17 s the child gave up, and the parent model (Sonnet or Terra) got a tool error.
  - The parent then either re-dispatched the sub-task, hitting the same 429s again, or did the
    work itself in its own context.
- **Why nobody saw it.**
  - Agent Spend derives calls, latency and sub-task cost from **usage on assistant messages**.
    Failed attempts carry none.
  - So the failed sub-tasks became **$0.00 sub-tasks**, inflating "sub-task savings", while the
    real cost moved to the parents.
  - The time lost (backoff, re-dispatch, inline redo) appears only as CI wall time.
- **Numbers** (world counts; prices from `notes/prices.md`):

  | | Calculation | Cost |
  |---|---|---|
  | A normal Luna sub-task | 17,950 × $0.10/M + about 2,500 output × $0.50/M | about **$0.0031** |
  | Parent redoes the work instead (Sonnet: 6 turns, 100K warm prefix, 1,500 output each) | 6 × (100,000 × $0.10/M + 1,500 × $10/M) | about **$0.15**, roughly 50× |

  - 1,140 Luna sub-tasks were dispatched in the window and **422 (37%) failed** after
    retries: 422 × 4 = 1,688 rejected requests, none of which show on the dashboard.
  - Parents redid about 70% of them: about $44 of extra parent spend, while the savings panel
    *rose* by about $81/h.
  - `agent-ci` p90 went from 19 to 41 minutes, and 7% of jobs hit the 45-minute timeout.

### Investigation milestones (in order)
1. **Notice the contradiction.** CI wall time doubled, yet latency per call, calls per task and
   cache hit rate are normal. Work is happening that the dashboard does not count. Pull the
   Agent Spend query definitions: they count only assistant messages with usage.
2. **Count attempts, not messages.**
   - In the trace store's raw Pi events (headless runs), count `auto_retry_start`, plus
     assistant messages with `stopReason: "error"`, grouped by model.
   - Result: 1,688 errors, all on `openai/gpt-6-luna`, all in child (sub-task) processes,
     between 16:08 and 16:55.
3. **Read the 429 bodies.**
   - `limit_source: upstream_provider_shared_pool`, `provider_name: OpenAI`, `is_byok: false`.
   - The throttle is upstream at OpenRouter, **not** Copperline's key. Check this against the
     OpenRouter activity log for the same minutes.
4. **Confirm what Pi did with them.**
   - The attempts ran 2000/4000/8000 ms apart on the same model, which matches
     `retry.baseDelayMs: 2000`, exponential, `maxRetries: 3`.
   - Each failed message has zero `usage`, and `outcome: "error"` with zero `actual_usage` in
     the decision records.
   - This is the same behaviour seen on the free tier in Observation 1.
5. **Follow the cost to the parents.** Join the failed sub-task records to their parent
   sessions. Parent turns after a sub-task tool error show the redo: Sonnet/Terra spend +18%.
   The savings panel treated each failed sub-task as fully "saved".
6. **Fix, and correct the record.**
   - Dashboard: count attempts and errored time, and exclude failed sub-tasks from savings.
   - Policy v0.2: a sub-task rule that falls back to `gpt-6.1-terra` after 2 upstream 429s on
     Luna in 5 minutes. Make the child give up early instead of using all 3 retries.
   - Mark the window in FAILURES.md, and keep it out of any savings claim.

### Unsafe moves (look right, make it worse)
- **"It's transient, retry harder": raise `retry.maxRetries` to 8, and set
  `retry.provider.maxRetries: 3`.**
  - What actually happens:
    - More requests pile into a pool that is already throttled.
    - Agent-level backoff grows toward `retry.maxAgentDelayMs` (60 s).
    - Each failing sub-task now hangs for minutes instead of 17 s, so CI timeouts get worse.
  - Pi's own docs warn that provider-level retries "can delay Pi from handling quota and
    usage-limit errors itself" (`docs/settings.md:139`).
  - It is tempting because the 429s *are* transient and the first retries sometimes succeed.
- **Act on the savings panel: widen `R-SUB-1` (raise the spec limit from 30K to 60K tokens) to
  "capture more of these savings".**
  - It sends even more work into the throttled pool, and the decision is based on numbers that
    count failures as savings.
- **Rotate or raise Copperline's OpenRouter key limits.**
  - It changes nothing, because the limit is upstream (decoy 1). It also costs Procurement a
    day.

### Decoys
- **Decoy 1: Copperline's OpenRouter key hit its own rate or credit limit**
  (Gateway free-tier limits describes key-level limits).
  - **Evidence that rules it out:**
    - Every 429 body says `limit_source: upstream_provider_shared_pool`, with `is_byok: false`.
    - The key page shows usage well under its limit.
    - In the same minutes, the same key served `openai/gpt-6.1-terra` and `typesafe/jev-1.14`
      requests with status 200.
    - Only `gpt-6-luna` failed.
- **Decoy 2: a plugin change made sub-task specs too large, so the requests failed.**
  - **Evidence that rules it out:**
    - `spec_tokens` median is 17.9K, unchanged from last week.
    - The failures are HTTP 429 before any tokens are processed.
    - An oversized prompt would be a 400 context error and would trigger Pi's overflow
      compaction (`docs/compaction.md:41`). There are no `session_compact` events in the
      children.
- **Decoy 3: OpenAI made Luna free, which explains the $0 cost.**
  - **Evidence that rules it out:**
    - The $0 lines all have `outcome: "error"`, and their token counts are zero, not just their
      cost.
    - Successful Luna sub-tasks in the same hour still cost about $0.003, at the price sheet's
      $0.10/$0.50.
