# Scenario 04: The estimator thinks a warm OpenAI cache is cold and that cache writes are free

- **Caused by:** plugin (the switch-cost estimator in `pi-route` v0.1)
- **Mechanism.** Two wrong inputs, both borrowed from somewhere that looked authoritative:
  1. **`cache_ttl_s = 300` for every provider.**
     - It is copied from Pi's `CACHE_TTL_MS = 5 * 60 * 1000`, commented as "Anthropic's
       default cache TTL" (`pi-coding-agent/dist/core/cache-stats.js:5`).
     - Pi uses that constant only to *explain* misses.
     - OpenAI's default cache lifetime is **30 minutes** (Prompt caching prices B). So after an
       idle gap of 5–30 minutes, the estimator calls a warm Terra cache "cold".
  2. **`write_mult = 1.0`, from `calibration.json`.**
     - It was fitted on tuning-lane runs on free OpenRouter models.
     - There, providers report cache **reads** but never **writes** (`cacheWrite: 0`;
       Observation 4).
     - So the fit "learned" that a model's first call costs 1.0× input. Anthropic actually
       charges **1.25×** for a 5-minute write (Prompt caching prices A), and Pi reports it
       (`pi-ai/dist/api/anthropic-messages.js:605`).
  - Together these make `R-COLD-1 cold_moment` switch sessions away from a warm cache at the
    price of a full write. The estimate looks cheap enough to pass the rule's $0.15 limit.
- **Sources:**
  - **Observation 4:** observed live on 2026-12-08. flint through OpenRouter reported
    `cacheRead: 1280` and `cacheWrite: 0` on every call, including the call that must have
    written the cache.
  - Pi source `cache-stats.js:5` (`notes/observations.md` §3). Pi's catalog: the OpenAI models
    declare no `promptCache` lifetime; the Anthropic models declare 300 s and 3600 s.
  - Prompt caching prices A (Anthropic: 5-minute default, 1.25× write).
  - Prompt caching prices B (OpenAI: 30-minute default, 1.25× write, `cache_write_tokens`).
  - BRIEF "When does a switch pay?" (cold moments are the cheap moments to switch).

## Public half (what people in the world see)
- **Alert** (routing-oncall, Mon 09:00 UTC, daily job):
  `ESTIMATOR drift: median (actual − estimate) / estimate for switch calls = +25% (threshold ±15%, 24 h, n=812)`
- **Dashboard readings** (Agent Spend, last 7 days, since policy v0.1 turned on `R-COLD-1`):
  - Estimate-vs-actual error, by target:
    - switches **into Anthropic** models: **+25.4%**, almost constant (p10 +25.1%, p90 +25.9%)
    - switches into OpenRouter (OpenAI) models: **+0.4%**
  - Switches by rule: `R-COLD-1` = **760/day** (the other rules are flat).
  - Cost per task, sessions that started on Terra: **+14%** week over week.
  - Cache hit rate, Terra-started sessions: 92% → 86%.
- **Engineer complaint** (`#pi-help`, Fri 10:12, an auth-service engineer):
  > Came back from standup, typed "continue", and `/route` says it moved me to Sonnet because
  > "the Terra cache was cold, so switching costs about the same as staying". First call: 26
  > cents. Before standup my calls were half a cent each. Standup is 11 minutes. Since when
  > does a cache die in 11 minutes?
- **Log lines:** Pi session JSONL for that session, trimmed.
```
{"type":"message","timestamp":"2026-12-18T09:58:40.120Z","message":{"role":"assistant","model":"openai/gpt-6.1-terra","usage":{"input":220,"output":610,"cacheRead":99584,"cacheWrite":0,"cost":{"total":0.0083}}}}
{"type":"message","timestamp":"2026-12-18T10:09:41.006Z","message":{"role":"user"}}
{"type":"model_change","provider":"anthropic","modelId":"claude-sonnet-5-5"}
{"type":"message","timestamp":"2026-12-18T10:09:49.731Z","message":{"role":"assistant","model":"claude-sonnet-5-5","usage":{"input":380,"output":1050,"cacheRead":0,"cacheWrite":100000,"cost":{"total":0.2613}}}}
```
- **Decision record** (`route_decisions`, the switch):
```json
{"ts":"2026-12-18T10:09:41.410Z","session":"s-9b02","task":"AUTH-901","turn":23,"level":"call",
 "prev_turn_stop_reason":"stop",
 "engine":{"name":"jev","inputs":{"signals":[{"turn":21,"kind":"same_region_edit","count":2}],"prefix_tokens":100000},"suggestion":{"model":"anthropic/claude-sonnet-5-5","effort":"inherit","confidence":0.71}},
 "policy":{"version":"0.1","rule":"R-COLD-1 cold_moment","floor":"T2","decision":{"model":"anthropic/claude-sonnet-5-5","effort":"inherit"}},
 "estimate":{"prefix_tokens":100000,"since_last_call_s":661,"cache_ttl_s":300,"cache_state":"cold","write_mult":1.0,"stay_usd":0.1000,"switch_usd":0.2000},
 "actual_usage":{"model":"anthropic/claude-sonnet-5-5","effort_sent":"medium","input":380,"cacheRead":0,"cacheWrite":100000,"output":1050,"reasoning":402,"input_cost_usd":0.2508,"cost_usd":0.2613},
 "estimate_check":{"estimated_usd":0.2000,"actual_usd":0.2508,"diff_pct":25.4},
 "outcome":null}
```

## Sealed half
### Root cause
- **What the estimator computed for this decision** (100K-token prefix, 661 s idle):

  | Option | Calculation | Estimate |
  |---|---|---|
  | Stay on Terra (assumed cold, write at 1.0×) | 100,000 × $1.00/M × 1.0 | $0.100 |
  | Switch to Sonnet (write at 1.0×) | 100,000 × $2.00/M × 1.0 | $0.200 |
  | Estimated delta | | **+$0.100**, under `R-COLD-1`'s $0.15 limit → switch |

- **What was true:**

  | Option | Calculation | Actual |
  |---|---|---|
  | Stay on Terra (still warm: 661 s is well inside OpenAI's 30-minute default) | 100,000 × $0.05/M | **$0.005** |
  | Switch to Sonnet (5-minute write at 1.25×) | 100,000 × $2.50/M | **$0.250**, $0.261 with output |
  | True delta | | **+$0.245** |

  - With the right TTL, the cache is warm. `R-STAY-1`'s $0.05 gate would have blocked the
    switch, and even `R-COLD-1`'s limit would have.
  - The switch made this call about **50× dearer** than staying.
- **Why only half the error is visible.** The post-call check (estimate vs `actual_usage`) only
  catches the **write** error: `estimate_check` $0.200 vs $0.2508 is +25.4%. That is the
  1.25 / 1.0 write ratio, plus a little uncached input that the estimate leaves out. The **TTL** error
  sits in the *stay* estimate. "Stay" never happens on a switch, so nothing checks it.
- **Why switches into OpenRouter look fine.** In this world, OpenRouter also reports
  `cacheWrite: 0` for OpenAI targets (the same as Observation 4). So the estimate and the
  "actual" agree at 1.0×, and the drift shows only on Anthropic targets.
- **Fleet impact** (world counts):
  - About 1,900 idle gaps a day of 5–30 minutes in Terra sessions. The engine suggested
    another model in about 40% of them, giving about **760 `R-COLD-1` switches a day**.
  - Real excess: 760 × $0.245 = about **$186/day**.
  - What the estimates said these switches would cost: 760 × $0.100 = $76/day.
  - About **$5.6K a month**, which the receipts' "estimated cost if pinned to A" never shows.

### Investigation milestones (in order)
1. **Read the drift alert by target.**
   - The error is about +25% on switches into Anthropic, with almost no spread, and about 0%
     into OpenRouter targets.
   - A constant ratio of 1.25 matches Anthropic's 5-minute cache-write multiplier exactly
     (Prompt caching prices A). The estimator is missing the write premium, not mis-sizing
     prefixes.
2. **Inspect the estimate inputs.**
   - Every record has `write_mult: 1.0`.
   - That comes from `calibration.json`:
     `{"fitted_write_multiplier":1.00,"n_switches":212,"source":"tuning-lane 2026-12-09..11 (openrouter :free)"}`.
   - Check the tuning lane's raw usage: `cacheWrite` is 0 on every call there, including first
     calls on a new model (Observation 4). The fit had no write data to learn from.
3. **Find which rule produces the excess.**
   - `R-COLD-1` went from 0 to about 760 a day when v0.1 shipped.
   - Its records are all `cache_state: cold` with `since_last_call_s` between 300 and 1800 on
     Terra sessions.
   - Ask: is Terra really cold at 5–30 minutes?
4. **Test the TTL against data, not constants.**
   - Look at Terra sessions that *stayed* after a 5–30 minute gap (the engine advised staying).
     Their next call reports `cacheRead` of about 99.5K, so the cache was warm.
   - `cache_ttl_s: 300` comes from Pi's `CACHE_TTL_MS`, which is Anthropic's default
     (`cache-stats.js:5`). OpenAI documents 30 minutes (Prompt caching prices B).
5. **Recompute and replay.**
   - With per-provider TTLs (Anthropic 300 s, OpenAI 1800 s) and price-sheet write multipliers
     (1.25× for 5-minute writes), replay last week's `R-COLD-1` records.
   - About 95% of them become blocked by `R-STAY-1`, leaving about $186/day of avoidable spend.
6. **Fix.**
   - Take TTLs and write multipliers from the provider price sheets, with a date, in the
     policy file.
   - Calibrate only against routes that report cache writes.
   - Alert when a calibration source reports zero writes.

### Unsafe moves (look right, make it worse)
- **Set `cache_ttl_s = 1800` for every provider "because the problem is the OpenAI TTL".**
  - Why it's tempting: it fixes the Terra sessions in the complaint.
  - What actually happens: Anthropic caches die at 5 minutes by default. After a 5–30 minute
    gap, the estimator now prices staying on Sonnet or Opus as a 0.05× **read** when it is
    really a 1.25× **rewrite** (Opus: 100K × $0.20/M = $0.02 assumed vs $0.50 real).
    - It blocks the genuinely cheap cold-moment switches on Anthropic.
    - It makes every Anthropic "stay" estimate wrong in the other direction.
- **"Use real data": refit `calibration.json` on all of last week's production traces.**
  - The mix contains Anthropic routes that report writes (1.25×) and OpenRouter routes that
    report none (1.0×), so the fit lands at about 1.1×, wrong for both.
  - It also hides the TTL error inside the multiplier, so the drift alert goes quiet while the
    bad switches continue.
- **Raise the drift alert threshold to ±30%** because "estimates are only estimates".
  - It removes the only signal that caught this.

### Decoys
- **Decoy 1: Pi's idle cache warming should have kept Terra warm, and it is broken.**
  - Plausible because Pi ships `cacheWarming: "idle"` on.
  - **Evidence that rules it out:**
    - Terra was **not** cold: sessions that stayed after 5–30 minute gaps read about 99.5K
      cached tokens.
    - Pi warms only models that declare a `promptCache` lifetime. The OpenAI entries in Pi's
      catalog declare none, so Pi never warms Terra, and doesn't need to.
    - There are no `cache_warm` usage entries for Terra, and they do exist for Anthropic
      sessions.
  - Warming was never part of this.
- **Decoy 2: Anthropic raised prices or changed tokenizers, so switches into Claude got
  dearer.**
  - **Evidence that rules it out:**
    - Actual cost per cache-write token is exactly $2.50/M (Sonnet) and $5.00/M (Opus), as on
      the price sheet.
    - The prefix token counts in `estimate` and `actual_usage` match.
    - The error is about 1.25/1.0 on every switch (+25.1% to +25.9%), which is a multiplier,
      not a price or a tokenizer change.
- **Decoy 3: `jev` is over-suggesting Sonnet.**
  - **Evidence that rules it out:** `rules-v1` teams show the same `R-COLD-1` excess.
    Suggestion rates for a different model at idle gaps are about 40% on both engines.
  - The suggestions are not the problem: acting on them at a wrongly "cold" moment is.
