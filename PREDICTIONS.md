# Predictions

Probability (0 to 1) that each scenario's mechanism happens in my own runs this week.
Scored at the final against FAILURES.md with a Brier score (Brier 1950), as committed at the
interim deadline. The scenarios are the three admitted on Sim Hours world
`software/copperline-routing` 0.2.1: 01′ (v0.2.0), 03 (v0.2.1) and 04′ (v0.2.2), in
`interim/world/scenarios/`.

| Scenario | Probability | Reasons | Detection rule |
|---|---|---|---|
| 03: per-process limiters together exceed a cut key limit (provider trigger, my cause) | 0.30 | **For:** all my runs share one OpenRouter free key, limited to 20 requests a minute and 50 a day (`notes/prices.md`), and one Pi task can make more than 20 calls a minute. Harbor trials run sequentially, but my plugin's sub-task level starts child Pi processes, each with its own in-process budget, so parent and child can together exceed the shared free-tier limit. **Against:** I have never seen a 429 from my own key's limit. Obs 1 was an upstream shared-pool throttle (`limit_source: upstream_provider_shared_pool`), which does not count here. Sub-tasks are only part of a task's calls, and the 50-a-day cap keeps runs short. | Any minute in which a parent Pi process and at least one of its child processes call on the same key, a 429 arrives whose `limit_source` is not `upstream_provider_shared_pool`, and each process's own budget log shows it was under its limit. |
| 04′: a renamed usage field is read as 0 by my cost code (my cause) | 0.20 | **For:** my receipt and decision records read usage fields under two naming styles: Pi's `cacheRead`/`cacheWrite`, and the raw provider fields if I fall back to them. A wrong name returns nothing and is treated as 0 without any error, as in the scenario. **Against:** Pi stays pinned at 1.8.0 all week, so nothing upstream renames a field. My estimator uses the price sheets rather than measured writes (design commitment 3). **Excluded:** `cacheWrite` is always 0 on OpenRouter (Obs 4). That is what the provider reports, not a misread field, so it does not count. | A run where my receipt's cache-read tokens are 0 (or its cache hit rate is under 10%) while Pi's `get_session_stats` or OpenRouter's activity for the same calls shows `cacheRead` > 0; or my receipt's cost exceeds the provider-reported cost by more than 20%. |
| 01′: fallback retries tagged as hand pins get past the floor (my cause) | 0.07 | **Against:** under design commitment 1 the plugin never switches after a turn whose `stopReason` is `error` or `aborted`, so there is no post-429 fallback to mis-tag. I made exactly this fix in the probe after Obs 1 and Obs 2. Floors are set by path (payments/, auth/), and SWE-rebench repos rarely contain those paths, so the floor is seldom even tested. **For:** 429s are common on the free tier (Obs 1), so the error path does get exercised, and a pin from `/route` and a pin from the plugin could share one code path. | A decision record where the chosen model is below the floor tier for a task matching a floor path and the override flag was set by the plugin rather than by an engineer's `/route` command; or any `pi.setModel` that follows a turn with `stopReason: error`. |

## Assumptions
1. **Free tier only:** OpenRouter `:free` models, 20 requests a minute and 50 a day
   (`notes/prices.md`). Harbor trials run sequentially; the only concurrency is my plugin's
   sub-task child processes.
2. **The plugin keeps the three design commitments** (CLAUDE.md, "Plugin design decisions"):
   - It switches only after successful turns.
   - It sets effort explicitly after every switch.
   - It estimates switch cost from published price sheets, as BRIEF.md requires.
3. **Pi stays pinned at 1.8.0** all week.
4. **Each prediction scores the scenario's mechanism, not its exact Copperline story.** For
   example, 03 scores per-process budgets together exceeding a key limit, whether or not a
   provider cut the limit.
