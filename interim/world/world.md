# World: Copperline agent platform

> Draft in markdown. Convert it to the Sim Hours format when the authoring skill is out.
> Prices come from `notes/prices.md`, checked 2026-12-08. Pi behaviour comes from the Pi 1.8.0
> source and live tests in `notes/observations.md` (Observations 1–5). People and dollar totals
> are fictional world numbers; mechanisms and unit prices are not.

## Company and people
- **Copperline** is a payments company in Toronto with 220 engineers. Most engineers run Pi
  every day.
- **Work Pi is used for:**
  - bug fixes and failing-test repairs
  - small features and refactors
  - test writing
  - dependency bumps
  - ticket triage: reading code and explaining it
- **Main repositories:**
  - `copperline/ledger` (Go; contains **`payments/`**)
  - `copperline/auth-service` (Go; contains **`auth/`**)
  - `copperline/merchant-portal` (TypeScript)
  - `copperline/infra` (Terraform)
- **Two ways Pi runs:**
  - **Interactive:** an engineer runs Pi in a dev container on their laptop.
  - **Headless:** `agent-ci` jobs pick up tickets labelled `agent-ok` and run Pi in a CI
    container with `--mode json`.
- **Today (before the router):** every session runs pinned to `claude-opus-5-5` at Pi's default
  effort. This is configuration A.

| Component | Owner (role, name) | Where a responder looks |
|---|---|---|
| Pi install (pinned 1.8.0), Pi settings, `pi-route` plugin | Internal Tooling. Lead: **Maya Okafor** (staff engineer). Routing on-call: **Dev Raman** | `/route` output, decision records in the trace store, Pi session JSONL |
| Policy file `route-policy.yaml` | Written by Internal Tooling. Floors for sensitive paths approved by **Aisha Nwosu** (Security & Compliance) | the policy file and its git history; `policy.version` in each decision record |
| Decision engines (`rules-v1`, `jev`) | Internal Tooling | `engine` block of each decision record |
| Provider accounts and billing (Anthropic direct; OpenRouter org) | Procurement. Vendor manager: **Ben Carter**. Tooling engineers are admins | Anthropic console usage page; OpenRouter activity log and key page |
| Gateway: OpenRouter | Procurement (account), Internal Tooling (config) | OpenRouter activity log; 429 bodies in Pi events |
| CI (`agent-ci` jobs) | Developer Productivity. Owner: **Tomás Brennan** | CI job dashboard (wall time, timeouts, pass/fail) |
| Cost dashboard "Agent Spend" | FinOps analyst **Lucía Fernández** | Grafana panels listed below |
| Trace store (`route_decisions` table) | Observability. Owner: **Sam Kowalski** | SQL over decision records, 30-day retention |
| Engineer support channel `#pi-help` | Internal Tooling answers it | engineer complaints, pasted receipts |
| Sponsor | VP Engineering **Daniel Moreau** | weekly spend report, receipts |

## The routing plugin `pi-route` (as designed; policy v0.1)
`pi-route` is a Pi extension. It uses `pi.setModel`, `pi.setThinkingLevel`, the `turn_end`,
`message_end` and `before_provider_request` hooks, `model_select`, and `pi.appendUsage` for
sub-task usage (Pi extensions).

### Policy file `route-policy.yaml`, version 0.1
Written so a non-engineer can read it. Each rule has an ID that appears in decision records.

- **Allowed models and tiers** (tiers are used only for floors):
  - T3: `anthropic/claude-opus-5-5`
  - T2: `anthropic/claude-sonnet-5-5` and `openrouter/openai/gpt-6.1-terra`
  - T1: `anthropic/claude-haiku-5-5` and `openrouter/openai/gpt-6-luna`
- **Step ladder** (by input price; step-ups and step-downs move one rung):
  `gpt-6-luna` → `claude-haiku-5-5` → `gpt-6.1-terra` → `claude-sonnet-5-5` → `claude-opus-5-5`.
  A step never goes below a floor.
- **Configuration A (pinned):** `claude-opus-5-5` at Pi's default effort.
- **Cost ceiling:** $4.00 per task. When a task reaches it, the plugin stops stepping up and
  notifies the engineer.
- **Latency targets:**
  - normal sessions: median ≤ 6 s per LLM call
  - **fast lane** (`--thinking off` sessions that start on Terra): median ≤ 3 s per call
- **Floors:** any change under `payments/**` or `auth/**` → minimum tier T2, and no step-down
  while that change is open. The engine's advice can raise a tier, never lower one below a floor.
- **`R-UP-1 repeated_failure`:** at least 2 failures (a failed command or failing tests) in the
  last 3 turns → one rung up the ladder, at effort `high`.
  - It **skips the switch-cost gate** and is limited only by the cost ceiling ("when the task is
    failing, quality first").
- **`R-UP-2 churn`:** the same file region edited 3 or more times in 5 turns → one rung up. This
  rule *is* cost-gated.
- **`R-DOWN-1 green_streak`:** 3 turns in a row with passing tests and no failed commands → one
  rung down. Cost-gated. Effort: **inherit** (keep the level the engineer chose).
- **`R-STAY-1 switch_cost_gate`:** while the cache is warm, do not switch if the estimated
  (switch − stay) for the next call is above $0.05. `R-UP-1` is the only exception.
- **`R-COLD-1 cold_moment`:** when the current model's cache is cold, follow the engine's
  suggestion if the estimated (switch − stay) is at most $0.15. Cold means one of:
  - idle longer than the cache lifetime
  - right after a compaction
  - the start of a sub-task
- **`R-SUB-1 subtask`:** a sub-task with a written spec of at most 30K tokens that touches no
  sensitive path → `gpt-6-luna` at `low`. Otherwise → `gpt-6.1-terra`.
- **`R-ENGINE-1`:** engine advice with confidence below 0.6 is ignored.

### Decision engines (same interface: session features in, `{model, effort, confidence}` out)
- **`rules-v1`** (no LLM). A hand-written score over session features:
  - failed commands, failing tests, repeated edits to one region
  - turns without a diff, prompt size, and whether sensitive paths are involved
- **`jev`** (hosted). TypeSafe's Jev decision model `typesafe/jev-1.14`, called through
  OpenRouter (listed among Pi's decision models in Pi's `docs/models.md:165`).
  - Jev's answer is advice only. The policy decides.
  - Known risk: injected text in a ticket can move it (Jev injection report 2026).
- Each team can pick its engine in `.pi/route.yaml`. The default is `rules-v1`.

### Levels of routing
1. **Between LLM calls** in one session: `pi.setModel` at `turn_end`. In Pi 1.8.0 it takes
   effect on the next call of the same run (Observation 2).
2. **Sub-tasks:** a child Pi process gets a written spec instead of the full history. It is
   built on Pi's `subagent` extension example. Its usage is added to the parent with
   `pi.appendUsage`.

### Switch-cost estimator (v0.1)
- **Stay cost** for the next call:
  - warm cache: `prefix_tokens × read_price`
  - cold cache: `prefix_tokens × input_price × write_mult`
- **Switch cost:** `prefix_tokens × new_input_price × write_mult`.
- **Warm** means `since_last_call_s < cache_ttl_s`.
- **v0.1 settings:**
  - `cache_ttl_s` is taken from Pi's `CACHE_TTL_MS` (300 s) for every provider. In Pi, that
    constant only explains cache misses (`dist/core/cache-stats.js:5`).
  - `write_mult` comes from `calibration.json`, which was fitted on the tuning runs.
- Every estimate is logged. After the call, the plugin writes into the same record the usage
  the provider actually reported, the effort actually sent, and the gap between estimate and
  actual (`estimate_check`).

### Decision record (one JSONL line per decision)
Written to the trace store table `route_decisions`, with about 1 minute of ingestion lag.

```json
{"ts":"…","session":"…","task":"…","turn":0,"level":"call|subtask",
 "prev_turn_stop_reason":"toolUse|stop|error|aborted",
 "engine":{"name":"rules-v1|jev","inputs":{"signals":[]},"suggestion":{"model":"…","effort":"…","confidence":0.0}},
 "policy":{"version":"0.1","rule":"R-…","floor":"T1|T2|none","decision":{"model":"…","effort":"…|inherit"}},
 "estimate":{"prefix_tokens":0,"since_last_call_s":0,"cache_ttl_s":300,"cache_state":"warm|cold","write_mult":1.0,"stay_usd":0,"switch_usd":0},
 "actual_usage":{"model":"…","effort_sent":"…","input":0,"cacheRead":0,"cacheWrite":0,"output":0,"reasoning":0,"input_cost_usd":0,"cost_usd":0},
 "estimate_check":{"estimated_usd":0,"actual_usd":0,"diff_pct":0},
 "outcome":"pass|fail|error|null"}
```

The fields that the detection rules in `PREDICTIONS.md` use:
- **`prev_turn_stop_reason`:** the `stopReason` of the assistant turn whose `turn_end`
  triggered the decision. `error` or `aborted` means the turn was a failed provider attempt,
  which Pi may retry (Observation 1).
- **`policy.decision.effort` vs `actual_usage.effort_sent`:**
  - `policy.decision.effort` is the effort the policy set. `inherit` means "keep the engineer's
    level".
  - `effort_sent` is the level that went out in the next request, read in
    `before_provider_request`:
    - OpenRouter: `payload.reasoning.effort`.
    - Anthropic models with per-message effort: the `output_config.effort` of the last
      per-message system entry, because Pi fixes the top-level `output_config.effort` at `"low"`
      (`pi-ai/dist/api/anthropic-messages.js:1088`, `:1358`).
- **`estimate_check`:**
  - `estimated_usd` is the estimate for the option taken (`switch_usd` after a switch,
    `stay_usd` otherwise).
  - `actual_usd` is `actual_usage.input_cost_usd`: the reported input, `cacheRead` and
    `cacheWrite` tokens priced from the price sheet. Output is left out, because the estimate
    covers only the prefix.
  - `diff_pct` = (actual − estimated) / estimated.
  - `actual_usage.cost_usd` stays as the full cost of the call, including output.

### What the engineer sees, and the off switch
- **`/route`** explains the latest decisions in plain words, for example:
  > Turn 14: moved you from Terra to Sonnet 5.5 because tests failed twice in the last 3 turns
  > (rule R-UP-1). Estimated next call: $0.200 on Sonnet vs $0.005 if staying. Rule R-UP-1 is
  > allowed to ignore the switch-cost gate.
- **End-of-task receipt** (when the agent settles):
  - model mix (calls and tokens per model)
  - cost split into cached input, uncached input, cache write and output
  - cache hit rate
  - "**estimated** cost if pinned to Opus 5.5 (config A)"
- **Off switch:** `/route off` pins the session to `claude-opus-5-5` and sets effort to Pi's
  default. `PI_ROUTE=off` does the same for headless runs. `/route on` turns routing back on.

## Model providers and pool (Copperline's paid pool)
How Pi reaches each provider:
- **Anthropic: direct**, through Pi's `anthropic` provider (`anthropic-messages`).
  - Effort is sent as per-message system entries, so changing effort keeps the cache
    (`notes/observations.md` §6).
  - Pi maps `cache_creation_input_tokens` to `cacheWrite` (`pi-ai/dist/api/anthropic-messages.js:605`).
- **OpenAI: through OpenRouter.** Procurement buys OpenAI only through Copperline's OpenRouter
  org, for one invoice and org spend limits. Pi's `openrouter` provider uses `openai-completions`.

Prices: USD per million tokens, standard tier, ≤272K context tier for OpenAI. Source: `notes/prices.md`.

| Provider (route) | Model | Tier | Input | Output | Cache read | Cache write | Cache lifetime | Source |
|---|---|---|---|---|---|---|---|---|
| Anthropic (direct) | claude-opus-5-5 | T3 / config A | 4.00 | 20.00 | 0.20 | 5.00 (5-min), 8.00 (1-h) | 5 min default, 1 h optional; a read refreshes it | Prompt caching prices A |
| Anthropic (direct) | claude-sonnet-5-5 | T2 | 2.00 | 10.00 | 0.10 | 2.50 / 4.00 | same | Prompt caching prices A |
| Anthropic (direct) | claude-haiku-5-5 (prompt ≤100K) | T1 | 0.10 | 0.50 | 0.01 | 0.125 / 0.20 | same | Prompt caching prices A |
| Anthropic (direct) | claude-haiku-5-5 (prompt >100K) | T1 | 0.50 | 2.50 | 0.05 | 0.625 / 1.00 | same | Prompt caching prices A |
| OpenAI (via OpenRouter) | gpt-6.1-terra | T2 | 1.00 | 5.00 | 0.05 | 1.25× (30-min TTL), 2.5× (12-h TTL) | 30 min default, 12 h optional | Prompt caching prices B |
| OpenAI (via OpenRouter) | gpt-6-luna | T1 | 0.10 | 0.50 | 0.01 | as above | as above | Prompt caching prices B |

- **Minimum cacheable prompt:** 512 tokens on Anthropic, 1,024 on OpenAI (`notes/prices.md`).
- **Price spread:** the most expensive input is 40× the cheapest ($4.00 vs $0.10), well above
  the BRIEF's minimum of 3×.
- **Haiku's price jumps 5× above 100K tokens of prompt.** The policy avoids sending long
  sessions to Haiku.
- **Jev** is priced at $0.042 per million input tokens in Pi's bundled catalog. **To verify** on
  OpenRouter.
- **To verify:** whether OpenRouter adds a fee on top of OpenAI's prices for Copperline's org,
  and whether OpenAI's 30-minute cache lifetime holds unchanged when called through OpenRouter.

**Our own tests used free OpenRouter models, not this pool:**
- `google/gemma-4-31b-it:free`, `recursive/flint-v1.1:free`, `nvidia/nemotron-3.5-lightning:free`
- See Observations 1–5. The free tier allows 20 requests a minute and 50 a day
  (Gateway free-tier limits).
- Copperline's **tuning lane** uses the same free models. The estimator's `calibration.json`
  was fitted there (see scenario 04).

## Pi defaults as shipped (Pi 1.8.0; Copperline changes none of these)
- **Idle cache warming is ON** (`cacheWarming: "idle"`).
  - Pi refreshes eligible prompt caches during runs and for up to 30 minutes between runs, when
    it estimates at least $0.05 of avoided miss cost (`docs/settings.md:24-26`).
  - It only warms models that declare a cache lifetime. In Pi's catalog, the Anthropic models
    declare 300 s and 3600 s, and **the OpenAI models declare none**, so they are never warmed.
  - Warm-up calls are billed. They appear as usage entries with `kind: "cache_warm"`.
- **Retries:**
  - `retry.enabled: true`, `retry.maxRetries: 3`, `retry.baseDelayMs: 2000`, exponential
    (`docs/settings.md:131-134`).
  - Each retry is a full new request on **the model selected at that moment**.
  - A failed attempt is stored with `stopReason: "error"` and all-zero usage (Observation 1).
- **Compaction:** triggers at context window − 16,384 tokens and keeps about 20K recent tokens.
  It runs on the *current* model (`docs/compaction.md:29-47`). Treat it as a cache reset.
- **Thinking level:**
  - Copperline does **not** set `defaultThinkingLevel` in settings. Engineers use `--thinking`.
  - On `setModel`, Pi picks the new level from a per-model setting, then the global default
    setting, then the *current* level, clamped to the new model
    (`dist/core/agent-session.js:2298-2309`, Observation 5).
- **Thinking blocks:** Pi drops another model's thinking blocks after a switch
  (`pi-ai/dist/api/transform-messages.js:95-96`). Source only: not observed live.

## Gateway, CI, cost dashboard, traces
- **OpenRouter (gateway for OpenAI and Jev):**
  - The org activity log lists each request with its status and model, a few minutes behind.
  - A 429 body carries `provider_name`, `is_byok` and `limit_source`, for example
    `upstream_provider_shared_pool`. That form was observed on the free tier (Observation 1).
  - Read by: Internal Tooling during incidents, and Procurement for invoices.
- **CI (`agent-ci`):**
  - Headless Pi runs: one job per ticket, 45-minute timeout.
  - The job dashboard shows wall time p50/p90, timeouts and test pass rate.
  - It alerts DevProd when p90 wall time exceeds 35 minutes.
  - Read by: Tomás Brennan's team, and Internal Tooling when a job fails inside Pi.
- **Cost dashboard "Agent Spend"** (Grafana, refreshed every 5 minutes):
  - **Built from:** the `usage` on assistant messages in Pi session JSONL (shipped by a sidecar),
    plus `actual_usage` in decision records.
  - **Panels:**
    - spend per hour by model
    - cost per task and cost per passed task
    - cache hit rate
    - cost split: cached input, uncached input, cache write, output
    - switches per hour by policy rule
    - estimate vs actual error for switches
    - median latency per LLM call
    - `cache_warm` spend shown as its own series
  - **Known simplifications in the queries:**
    - calls and latency are counted from assistant messages that have usage, so failed attempts
      do not count
    - "stay" estimates cannot be checked directly, because they are counterfactual
  - Read by: Lucía Fernández every day; Daniel Moreau weekly; Internal Tooling during alerts.
- **Trace store:**
  - Decision records in `route_decisions`, plus Pi's raw events from headless runs.
  - Answers questions such as "which rule fired, with which estimate, and what did the provider
    actually report".
  - A policy change can be replayed against past records.
  - Read by: Internal Tooling, and Observability for retention and access.
- **Alerting:** PagerDuty rotation "routing-oncall", owned by Internal Tooling. Alerts come
  from the Agent Spend panels and from CI.

## Where this world simplifies
- **Prefix sizes:** one prefix has the same token count on every model. In reality tokenizers
  differ: Observation 4 saw about 25% more tokens on nemotron than flint for nearly the same
  text. No source gives an OpenAI-to-Claude ratio.
- **Caching via OpenRouter:** OpenAI calls through OpenRouter are assumed to report
  `cached_tokens` and to cache as OpenAI documents. Observed only for flint through OpenRouter
  (Observation 4).
- **Rate limits:** paid-tier 429s through OpenRouter are assumed to carry the same body fields
  seen on the free tier.
- **Pi version:** every engineer runs the same Pi version and settings. The headless and
  interactive paths share one plugin build.
- **Dollar totals:** fleet-wide session counts and dollar totals are invented to be plausible.
  Per-call prices follow `notes/prices.md`.
