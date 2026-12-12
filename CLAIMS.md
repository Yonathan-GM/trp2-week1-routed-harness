# Claims

Every claim below names the file it rests on and how strong it is.

**Limits that apply to all of them:**
- **Sample size:** held-out n = 5 tasks, **one run per configuration**. Nothing here is a significance claim or an estimate of a rate, and differences of one task are within run-to-run noise.
- **Costs:** list-price estimates. We paid $0 on free tiers (KNOWN_GAPS G4).
- **Run order:** the three configurations ran one after another, A 16:23–19:32, B 19:32–20:33 and Best 20:33–21:52 UTC on 2026-12-11. Free-tier load and rate limits may have differed between them.

**Strength scale:**
- **High:** a direct read of the run files; repeatable by the command given.
- **Medium:** measured, but it depends on one run or on conditions we did not control.
- **Low:** plausible from the files, but not shown.

## Results (held-out; RESULTS.md, `runs/results-draft.json`)

### C1. Best's list-price cost was 63% lower than A's on the five held-out ids
- **Claim:**
  - **Cost:** $0.3956 against $1.0812, counting every call in the counted attempts. Best's figure includes its sub-task calls.
  - **The 4 solvable ids:** $0.2815 against $0.8018 (65% lower).
- **Evidence:** `runs/<cfg>/…/agent/pi/sessions/*.jsonl` (provider-reported usage), priced by `scripts/collect_results.py` with `policy/routing-policy.json` (sources in `notes/prices.md`).
- **Strength: high** as arithmetic on these 15 runs. **Low** as a forecast: one run each, and costs are
  list prices for models we used for free. It is a measured comparison on the same ids, not the receipt's estimate (C10).

### C2. Best's cost per passed task was 27% lower than A's
- **Claim:** $0.3956 against $0.5406 per passed task, over all 5 ids.
- **Evidence:** as C1.
- **Strength: low.** It divides by 1 pass (Best) against 2 (A). One more or one fewer pass would change the sign. Report it next to C3, never alone.

### C3. Best passed fewer tasks than A: 1/5 against 2/5
- **Claim:**
  - **Passes:** Best passed fusesoc. A passed copier and fusesoc.
  - **The difference:** copier. Best ended it on the cheap model after the cost ceiling refused 31 step-ups (FAILURES F-h2).
- **Evidence:** `result.json` rewards, `traces/Best__copier-org__copier-2646.jsonl`.
- **Strength:**
  - **High** that it happened in these runs.
  - **Low** that Best has a lower pass rate in general (n = 5, a one-task difference).
  - **Low** that a step-up would have solved copier: A needed all 80 working turns and $0.281.

### C4. Best beat B on passes (1/5 against 0/5)
- **Claim:** B solved nothing. Best solved fusesoc, where it ran 28 of its 50 calls on ultra.
- **Evidence:** `result.json`; Best fusesoc `receipt.json` `model_mix`.
- **Strength:** high that it happened; low as a general claim (one task).

### C5. Per answered call, Best was faster than A (median 3.26 s against 5.15 s)
- **Claim:** this counts answered calls only. Failed 429 attempts are excluded: they return in 1–2 s with no tokens, and they make up 42% of A's calls.
- **Evidence:** `collect_results.py` (`median_answered_call_latency_s`), from session timestamps (request start to message end).
- **Strength: medium.**
  - **Likely cause:** Best ran 52% of its calls on lightning, which answered faster in every config.
  - **Caveats:** the runs were at different times, the latency is an upper bound that includes Pi overhead, and there is one run each.

### C6. Routing did not lower the cache hit rate
- **Claim:** cache hit was 0.923 for Best, 0.919 for A and 0.951 for B, despite 16 switches, each of which starts a cold cache.
- **Evidence:** RESULTS.md summary; `receipt.json` `cache_hit_rate` per trial.
- **Strength: medium.** Switches were few (2–4 per task) against 50–104 calls. NVIDIA's cache behaviour is observed, not documented (KNOWN_GAPS G5).

## The plugin did what it says (held-out Best traces)

### C7. The frozen plugin was loaded in every held-out Best trial
- **Claim:** every trace starts with `plugin_loaded`, which records:
  - plugin 0.3.0 and policy 1.2.0;
  - `build_info.git_commit` `dce4b21`, with `plugin_policy_dirty: false`;
  - every test switch `null`.
- **Evidence:** `traces/*.jsonl` line 1. `git diff --stat 7ad6e0c dce4b21 -- plugin policy harbor_ext/routed_pi.py` is empty.
- **Strength: high.**

### C8. The plugin never switched models after a failed turn (design decision 1)
- **Claim:** 0 of 16 switches followed a turn ending `error` or `aborted`, across 74 failed turns (all 429s).
- **Evidence:** `python3 -I tests/check_trace.py <trace> --heldout` passes 5/5; it also passed on the tuning traces it was run on (notes/evidence/tuning/).
- **Strength: high** for these runs. Retries after a 429 stayed on the model that had failed, as designed.

### C9. The budget gate fires and holds in a live run, but the ceiling is soft
- **Claim:**
  - **When it fired:** on ytmusicapi, spend reached $0.1027 at call 73.
  - **What it did:** the plugin stepped down and refused every step-up for the remaining 31 calls.
  - **Overshoot:** the task ended at $0.114, 14% over the $0.10 ceiling.
  - **The other 4 tasks:** they ended at $0.054–0.0996; the gate did not fire there.
- **Evidence:** ytmusicapi `receipt.json` `budget_gate`; `decisions.jsonl` calls 73–104 (`budget.step_down`, `budget.ceiling_reached`). `check_trace` "no step-up after the ceiling" passes.
- **Strength: medium.** It fired once. The behaviour also has unit tests (`tests/budget.test.ts`, `tests/router.test.ts`).

### C10. The receipt's "cost if pinned to A" estimate is not a reliable prediction of A
- **Claim:** per id, the receipt's estimate (Best's own calls repriced at ultra prices) against A's measured cost on the same id:

  | id | receipt estimate | A measured | error |
  |---|---|---|---|
  | copier | $0.2667 | $0.2814 | −5% |
  | hermes | $0.2037 | $0.1476 | +38% |
  | fusesoc | $0.0889 | $0.1927 | −54% |
  | pyinfra | $0.1456 | $0.1802 | −19% |
  | ytmusicapi | $0.2530 | $0.2794 | −9% |
  | **total** | **$0.9580** | **$1.0812** | **−11%** |

  On the tuning task it was −39% ($0.082 against $0.135, `notes/evidence/tuning/`). The estimate assumes
  Best's trajectory: a run pinned to A makes different calls and can carry a larger context.
- **Evidence:** `runs/Best/…/agent/router/receipt.json` (`estimated_cost_if_pinned_to_A_usd`); A's costs in
  `runs/results-draft.json`.
- **Strength:** **high** that the per-task error is large (−54% to +38%); **low** on its direction (4 of 5 under, n = 5).
  The receipt text labels it ESTIMATE and says it is not evidence of savings. Savings claims (C1) use the measured A runs.

### C11. Effort is set after every switch, but has no effect in this pool
- **Claim:** all 373 decision records have `effort_set` `medium` and `effort_sent` `null`. Pi sends no reasoning effort to NVIDIA models (KNOWN_GAPS G2). Design decision 2 is implemented and logged, but effort is not a routing lever here.
- **Evidence:** `traces/*.jsonl` (`effort_set`, `effort_sent`, `effort_transport.supportsReasoningEffort: false`).
- **Strength: high.**

### C12. Sub-tasks: the tool was used unprompted on held-out, but their value is unmeasured
- **Claim:**
  - **Use:** the main agent called `subtask` in 4 of 5 held-out Best trials (not copier), with no prompt beyond the tool's description.
  - **Answers:** all 4 got an answer: 3 from flash-lite, and 1 (fusesoc) from the lightning fallback after flash-lite timed out (FAILURES F-h5).
  - **Cost:** $0.028 list in total.
  - **Comparison with tuning:** Nemotron never called the tool in 3 earlier tuning runs.
- **Evidence:** `event: subtask` records in `traces/`.
- **Strength:** **high** for use and cost. **Not shown:** whether sub-tasks helped any task. No run without them on the same ids.

### C13. List-price costs include nothing for calls that ended in a 429
- **Claim:** every `stopReason: error` call in the 15 counted trials (all 429s, plus 2 connection timeouts) reports 0 input, cache and output tokens, so it is priced at $0. The rule: we price only what the provider reported.
- **Evidence:** the session files. A check over all counted trials found 0 tokens on every error call (FAILURES section 1, 04′).
- **Strength: high.** The catch: if a provider did bill failed attempts, we would not see it (KNOWN_GAPS G4).

### C14. The receipt's token counts equal Pi's session counts
- **Claim:** on all 5 held-out Best trials, the uncached, cached and output totals are identical in `receipt.json` and in the session-based totals.
- **Evidence:** `receipt.json` `tokens` against `runs/results-draft.json` (FAILURES section 1, 04′).
- **Strength: high.**

### C16. Switch estimates hold on cold switches and are too high on return switches
- **Claim:** this compares the switch estimate with the reported cost of the call that followed it (`estimate_check`):
  - **Cold switches:** on the 6 switches to a model with no live cache, the estimate was 0.98–1.13× the actual cost on 5, and 1.60× on 1 (the prefix was overestimated from characters).
  - **Return switches:** on the 8 switches back to a model used earlier in the task, NVIDIA still served 14.8k–40.1k cached tokens. The estimate assumes a cold cache, so it was 1.8–4.3× too high.
  - **Why ANALYSIS.md counts 5 cold + 11 warm:** The two counts use different definitions. CLAIMS C16, DESIGN.md and KNOWN_GAPS G15 count 6 cold and 8 return switches by what NVIDIA reported on the switch call: cached tokens > 0 is a return switch, 0 is cold, and the 2 calls that ended in a 429 have no usage, so they are left out. This replay counts 5 cold and 11 warm switches by the 600 s idle rule, using the retry call's cost for the 429 calls. Three switches differ: fusesoc call 26 and ytmusicapi call 35 (both ended in a 429, so they appear only here) and ytmusicapi call 73 (idle 277 s, so warm by the rule, but NVIDIA reported 0 cached tokens, so cold in C16).
  - **The other 2 switch calls:** they ended in a 429, so they have no usage.
- **Finding:** NVIDIA keeps a model's cache through a switch away and back. NVIDIA documents no cache behaviour, and our estimator does not model this (KNOWN_GAPS G15).
- **Evidence:** `traces/*.jsonl`, switch records (`estimate`, `usage`, `estimate_check`).
- **Strength: medium.** 14 switches, one provider, two models.
- **Post-freeze replay** (ANALYSIS.md section 1, `scripts/replay_estimator.py`): a cache-aware rule, designed after seeing these traces, brings the median overestimate on warm targets from 2.29× to 1.16×, but gets 2 of 11 wrong. It is a hypothesis, not a tested fix.

## Predictions

### C15. None of the three predicted failure mechanisms was detected; mean Brier 0.045
- **Claim:**
  - **Scores:** 01′ 0.0049, 03 0.09, 04′ 0.04. The rule was strict: every clause of the committed detection rule must hold.
  - **03 near-match:** on fusesoc, parent and child used one NVIDIA key in the same minute as a 429. Two clauses of the rule could not be checked: NVIDIA gives no `limit_source`, and no process has a per-process budget log. Read leniently, the mean would be 0.178.
  - **01′'s floor clause:** never exercised (no floor path edited).
- **Evidence:** FAILURES.md section 1, with exact timings.
- **Strength:** **high** for the scoring. **Low** as evidence of good foresight: the failures that did happen (F-h2 to F-h5, F-t1) were unpredicted.

## To verify (not claimed)
- Whether Best would have solved copier with a higher ceiling (needs a run; policy frozen).
- Whether any result holds across reruns: there is one run per configuration.
- Why sub-tasks time out (F-t4, F-h5): the child's event log is not kept.
- NVIDIA's real rate limits and cache lifetime: undocumented (KNOWN_GAPS G5, G6).
- Whether NVIDIA would bill failed attempts on a paid tier.
