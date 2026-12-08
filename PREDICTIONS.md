# Predictions

Probability (0 to 1) that each scenario happens in my own runs this week.
Scored at the final against FAILURES.md with a Brier score (Brier 1950), as committed at the
interim deadline. Scenarios are in `interim/world/scenarios/`.

| Scenario | Probability | Reasons | Detection rule |
|---|---|---|---|
| 03: throttled sub-tasks look free (provider) | 0.75 | It already happened on my first run (Observation 1). Unless paid credits arrive, my tuning and held-out runs use shared free pools with many calls, so it is very likely. Not higher because the final model pool is not yet confirmed. | A task with 3 or more calls showing stopReason: error and zero usage. |
| 04: estimator uses the wrong TTL and write multiplier (plugin) | 0.30 | My estimator uses published price sheets, as BRIEF.md requires, so the cache-write premium is covered. The remaining risk is the cache-lifetime assumption and comparing estimates against free-tier usage that never reports cache writes (Observation 4). | A routing decision where (a) the estimator's assumed cache state for the model it would stay on contradicts reported usage on that model's next call (assumed cold but cacheRead > 0, or assumed warm but cacheRead = 0 within the provider's documented cache lifetime), or (b) the estimate priced a cache write with no premium (`write_mult` 1.0) where the price sheet shows one. |
| 02: clamped effort carried across a switch (Pi) | 0.25 | I set effort explicitly after every switch, which blocks the mechanism seen in Observation 5. It could still happen if a switch path (for example sub-tasks) skips that step. | A call where the effort sent differs from the effort the policy set. |
| 01: a 429 counted as a failure; the retry goes to a cold model (plugin) | 0.15 | I only switch after successful turns, the same fix I made in the probe after finding this bug. 429s are common on free tiers, so there is exposure, but the guard should hold. | A decision record where a switch follows a turn with stopReason: error. |

Estimator misses with other causes (e.g. scenario 02's warm-cache switch-back) are logged in FAILURES.md as separate failures, not counted toward prediction 04.

## Assumptions
1. **The final model pool is not confirmed yet.** These probabilities assume my runs use the
   free tier (OpenRouter `:free` models: 20 requests a minute, 50 a day; `notes/prices.md`).
   Paid credits would lower the probability for 03, because upstream shared-pool 429s are a
   free-tier pattern (Obs 1).
2. **The plugin keeps three design commitments** (CLAUDE.md, "Plugin design decisions"):
   - It switches only after successful turns.
   - It sets effort explicitly after every switch.
   - It estimates switch cost from published price sheets, as BRIEF.md requires.
