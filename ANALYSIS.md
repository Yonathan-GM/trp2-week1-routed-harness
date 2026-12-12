# Post-freeze analysis (not in RESULTS)

This was written on 2026-12-12, after the held-out runs and the plugin freeze (7ad6e0c). It **replays committed decision records only**: there were no new runs or model calls, and nothing in `plugin/`, `policy/`, `harbor_ext/` or RESULTS.md changed.

Both rules below were **designed after seeing these traces**. They are hypotheses for the next policy version, not tested improvements. To test one, a new policy version would have to be run on tasks it was not designed on.

## 1. A cache-aware switch estimate (`scripts/replay_estimator.py`; KNOWN_GAPS G15, CLAIMS C16)

**The frozen estimator** prices every switch as a cold start on the target model: `P·input·cache_write_mult + E·output`.

**The replayed rule:**
- **When the target counts as warm:** one of its own answered calls ended within its `cache_lifetime_s` (600 s) before this call.
- **Then:** `min(P, its last prompt × its cache_coverage)` is priced at the cache-read price, and the rest at the input price.
- **Unchanged:** P and E are the logged values.

**What "actual" means:** the list-price cost of the call the switch decided. Where that call ended in a 429, the next answered call on the same model is used instead (marked in the table).

```
| task | call | rule | to | target warm (idle s) | cacheRead reported | old estimate $ | cache-aware $ | actual $ | old / actual | new / actual | note |
|---|---|---|---|---|---|---|---|---|---|---|---|
| copier-org__copier-2646 | 11 | step_up.turns_without_progress | nemotron-3-ultra-550b- | no | 0 | 0.007577 | 0.007577 | 0.007405 | 1.02 | 1.02 |  |
| copier-org__copier-2646 | 19 | step_down.clean_turns | nemotron-3.5-lightning | yes (26.0) | 23232 | 0.000716 | 0.000331 | 0.000308 | 2.32 | 1.07 |  |
| copier-org__copier-2646 | 22 | step_up.turns_without_progress | nemotron-3-ultra-550b- | yes (8.4) | 26304 | 0.009171 | 0.005544 | 0.002811 | 3.26 | 1.97 |  |
| copier-org__copier-2646 | 36 | step_down.clean_turns | nemotron-3.5-lightning | yes (261.2) | 29568 | 0.001022 | 0.000545 | 0.000238 | 4.30 | 2.29 |  |
| nesquena__hermes-webui-330_i | 11 | step_up.turns_without_progress | nemotron-3-ultra-550b- | no | 0 | 0.012581 | 0.012581 | 0.011286 | 1.11 | 1.11 |  |
| nesquena__hermes-webui-330_i | 47 | step_down.clean_turns | nemotron-3.5-lightning | yes (263.7) | 40128 | 0.001466 | 0.000816 | 0.000641 | 2.29 | 1.27 |  |
| olofk__fusesoc-776_interface | 11 | step_up.turns_without_progress | nemotron-3-ultra-550b- | no | 0 | 0.004964 | 0.004964 | 0.004512 | 1.10 | 1.10 |  |
| olofk__fusesoc-776_interface | 18 | step_down.clean_turns | nemotron-3.5-lightning | yes (126.2) | 14784 | 0.000554 | 0.000302 | 0.000303 | 1.83 | 1.00 |  |
| olofk__fusesoc-776_interface | 26 | step_up.turns_without_progress | nemotron-3-ultra-550b- | yes (29.5) | 0 | 0.007560 | 0.004814 | 0.002926 | 2.58 | 1.65 | 429; actual from retry (call 27) |
| olofk__fusesoc-776_interface | 47 | step_down.tests_pass_after_edit | nemotron-3.5-lightning | yes (145.1) | 23232 | 0.000694 | 0.000306 | 0.000264 | 2.64 | 1.16 |  |
| pyinfra-dev__pyinfra-1679_in | 20 | step_up.turns_without_progress | nemotron-3-ultra-550b- | no | 0 | 0.009230 | 0.009230 | 0.005759 | 1.60 | 1.60 |  |
| pyinfra-dev__pyinfra-1679_in | 53 | step_down.tests_pass_after_edit | nemotron-3.5-lightning | yes (196.2) | 29568 | 0.000655 | 0.000175 | 0.000344 | 1.90 | 0.51 |  |
| sigma67__ytmusicapi-909_inte | 11 | step_up.turns_without_progress | nemotron-3-ultra-550b- | no | 0 | 0.004858 | 0.004858 | 0.004284 | 1.13 | 1.13 |  |
| sigma67__ytmusicapi-909_inte | 32 | step_down.clean_turns | nemotron-3.5-lightning | yes (128.4) | 14784 | 0.000523 | 0.000286 | 0.000254 | 2.06 | 1.13 |  |
| sigma67__ytmusicapi-909_inte | 35 | step_up.turns_without_progress | nemotron-3-ultra-550b- | yes (19.7) | 0 | 0.008383 | 0.005817 | 0.003707 | 2.26 | 1.57 | 429; actual from retry (call 36) |
| sigma67__ytmusicapi-909_inte | 73 | budget.step_down | nemotron-3.5-lightning | yes (277.2) | 0 | 0.001072 | 0.000644 | 0.001093 | 0.98 | 0.59 |  |

target warm: 11 switches; old/actual 0.98–4.30 (median 2.29); cache-aware/actual 0.51–2.29 (median 1.16)

target cold: 5 switches; old/actual 1.02–1.60 (median 1.11); cache-aware/actual 1.02–1.60 (median 1.11)
```

**Reading:**
- **Warm targets (11 switches):** the median overestimate falls from 2.29× to 1.16×.
- **Why the counts differ from C16:** The two counts use different definitions. CLAIMS C16, DESIGN.md and KNOWN_GAPS G15 count 6 cold and 8 return switches by what NVIDIA reported on the switch call: cached tokens > 0 is a return switch, 0 is cold, and the 2 calls that ended in a 429 have no usage, so they are left out. This replay counts 5 cold and 11 warm switches by the 600 s idle rule, using the retry call's cost for the 429 calls. Three switches differ: fusesoc call 26 and ytmusicapi call 35 (both ended in a 429, so they appear only here) and ytmusicapi call 73 (idle 277 s, so warm by the rule, but NVIDIA reported 0 cached tokens, so cold in C16).
- **Two cases where the rule is wrong:**
  - **ytmusicapi call 73:** the target had been idle 277 s, within the 600 s lifetime, yet NVIDIA reported `cacheRead 0`. The rule underestimates there (0.59×), so the 600 s lower bound is not a guarantee.
  - **pyinfra call 53:** the rule assumes more cache than was served (0.51×).
- **Step-ups back to ultra stay about 1.6–2.0× high:** ultra's observed coverage of 0.54 is lower than what was served here.
- **Cold targets:** unchanged (median 1.11×).

So the rule removes most of the systematic overestimate. It is not reliable for any single call, and it fits the data it was made from.

## 2. A ceiling on actual spend (`scripts/replay_ceiling.py`; FAILURES F-h2)

**The frozen rule** refuses a step-up if spend + switch + 8 calls on ultra would cross the $0.10 ceiling.

**The replayed rule** refuses a step-up only if *actual* spend is already ≥ 80% of the ceiling ($0.08).

```
trace: traces/Best__copier-org__copier-2646.jsonl
ceiling $0.1; alternative rule: refuse a step-up only if actual spend >= 80% of it ($0.080)

| call | engine rule | actual spend $ | frozen projection $ | frozen rule | alternative rule |
|---|---|---|---|---|---|
| 39 | step_up.turns_without_progress | 0.0575 | 0.1158 | refused | allowed |
| 40 | step_up.turns_without_progress | 0.0577 | 0.1176 | refused | allowed |
| 41 | step_up.turns_without_progress | 0.0579 | 0.1190 | refused | allowed |
| 42 | step_up.turns_without_progress | 0.0582 | 0.1243 | refused | allowed |
| 43 | step_up.turns_without_progress | 0.0585 | 0.1226 | refused | allowed |
| 44 | step_up.turns_without_progress | 0.0587 | 0.1230 | refused | allowed |
| 45 | step_up.turns_without_progress | 0.0589 | 0.1276 | refused | allowed |
| 46 | step_up.turns_without_progress | 0.0592 | 0.1254 | refused | allowed |
| 47 | step_up.turns_without_progress | 0.0594 | 0.1278 | refused | allowed |
| 48 | step_up.failed_commands | 0.0597 | 0.1268 | refused | allowed |
| 49 | step_up.failed_commands | 0.0599 | 0.1273 | refused | allowed |
| 50 | step_up.failed_commands | 0.0602 | 0.1273 | refused | allowed |
| 51 | step_up.turns_without_progress | 0.0604 | 0.1279 | refused | allowed |
| 52 | step_up.turns_without_progress | 0.0607 | 0.1283 | refused | allowed |
| 53 | step_up.turns_without_progress | 0.0609 | 0.1286 | refused | allowed |
| 54 | step_up.turns_without_progress | 0.0611 | 0.1290 | refused | allowed |
| 55 | step_up.turns_without_progress | 0.0613 | 0.1295 | refused | allowed |
| 56 | step_up.failing_tests_repeat | 0.0615 | 0.1301 | refused | allowed |
| 57 | step_up.failing_tests_repeat | 0.0617 | 0.1305 | refused | allowed |
| 58 | step_up.failing_tests_repeat | 0.0620 | 0.1310 | refused | allowed |
| 59 | step_up.failing_tests_repeat | 0.0622 | 0.1315 | refused | allowed |
| 60 | step_up.failing_tests_repeat | 0.0624 | 0.1319 | refused | allowed |
| 66 | step_up.failed_commands | 0.0643 | 0.1495 | refused | allowed |
| 67 | step_up.failed_commands | 0.0647 | 0.1515 | refused | allowed |
| 68 | step_up.failed_commands | 0.0650 | 0.1541 | refused | allowed |
| 71 | step_up.failed_commands | 0.0660 | 0.1599 | refused | allowed |
| 72 | step_up.turns_without_progress | 0.0663 | 0.1600 | refused | allowed |
| 73 | step_up.turns_without_progress | 0.0668 | 0.1534 | refused | allowed |
| 74 | step_up.turns_without_progress | 0.0671 | 0.1440 | refused | allowed |
| 75 | step_up.turns_without_progress | 0.0675 | 0.1363 | refused | allowed |
| 76 | step_up.failed_commands | 0.0679 | 0.1277 | refused | allowed |

refused by the frozen rule: 31; the alternative rule would allow 31 of them.

first allowed step-up: call 39 (actual spend $0.0575).
  projected extra spend over the switch call + 8 ultra calls: $0.0583 (switch $0.0105 + ~$0.0060/call), i.e. task total ~$0.1158
  at that rate the budget gate (spend >= $0.1) would fire after ~5 ultra calls and step back down; the task had 50 calls left in the logged run.
  Later allowed rows are not counterfactuals: the trajectory would already differ.
```

**Reading:**
- **All 31 refusals** came while actual spend was $0.057–0.068, so the alternative rule would have allowed every one.
- **Only the first is a counterfactual** (call 39). After a step-up, the later records no longer describe what would have happened.
- **Using the plugin's own estimate** for call 39:
  - stepping up would have cost about $0.058 more over the next 9 calls;
  - the budget gate (still at $0.10) would have stepped back down after about 5 ultra calls.
- **What it would have bought:** roughly 6 ultra calls, not A's path. A solved copier on ultra alone, spending $0.281.
- **No claim is made about whether copier would have been solved.**
