# Results: A, B and Best on the held-out ids

**Held-out ids only** (`HELDOUT.md`, 5 ids). No tuning run appears here. Each configuration ran once on
each id: n = 5, one run each. These are counts, not estimates of a rate, and no difference below is
statistically tested.

| config | what it is |
|---|---|
| **A** | Pi 1.8.0 pinned to `nvidia/nemotron-3-ultra-550b-a55b` (strongest), default effort, `-n 1` |
| **B** | Pi 1.8.0 pinned to `nvidia/nemotron-3.5-lightning-30b-a3b` (cheapest), `-n 2` |
| **Best** | Pi 1.8.0 + routed-pi plugin **frozen at commit 7ad6e0c** (plugin 0.3.0, policy 1.2.0, rules engine), `-n 1`. Sub-tasks go to `google/gemini-3.5-flash-lite`, with lightning as the fallback |

**Same harness for all three:**
- Pi starts in the task repo (`harbor_ext/pi_in_repo.py`).
- Pi retry is set to 15 (maximum delay 60 s).
- The turn cap is **80 working turns**, where turns ending in an error do not count (`harbor_ext/turn_cap.ts`). Hard caps are 200 turns and 60 min.
- Harbor 0.28.0, dataset `swe-rebench/swe-rebench-leaderboard`.

Each Best trial's `plugin_loaded` record carries `build_info` (commit `dce4b21`, `plugin_policy_dirty: false`), and `git diff 7ad6e0c dce4b21 -- plugin policy harbor_ext/routed_pi.py` is empty.

**Costs are list-price estimates; we paid $0** (free tiers, KNOWN_GAPS G4):
- **Price source:** `policy/routing-policy.json` → `notes/prices.md`. The Nemotron rows are OpenRouter's list prices for the same models.
- **What is priced:** every assistant call in the Pi session, by the model that answered it.
- **Calls that ended in a 429:** these carry **0 tokens** in Pi's usage, so they add **$0**. Checked on all 15 counted trials: 0 tokens on every `stopReason: error` call. The rule: we price only what the provider reported, and on a 429 it reported nothing.
- **Best's sub-tasks:** the cost includes the sub-task calls ($0.028 over 5 trials; the split columns exclude them).

**How it was produced:** `python3 -I scripts/collect_results.py --root runs --configs A,B,Best --heldout`
→ `runs/results-draft.md` / `.json`. That script exits non-zero if an id or config is missing or a held-out Best trace has a test switch set. It exited 0.

## Summary

| config | ids | passed | list $ total | $ per passed task (uncached in / cached in / output) | cache hit | median s per LLM call, answered | same, incl. failed attempts | median wall per task | switches | 429 turns |
|---|---|---|---|---|---|---|---|---|---|---|
| A | all 5 | **2/5** | 1.0812 | 0.5406 (0.1523 / 0.3460 / 0.0423) | 0.919 | 5.15 | 3.03 | 1320 s | 0 | 220 |
| B | all 5 | **0/5** | 0.0729 | – (no pass) | 0.951 | 2.73 | 2.75 | 746 s | 0 | 0 |
| Best | all 5 | **1/5** | 0.3956 | 0.3956 (0.1208 / 0.2013 / 0.0454) + 0.0281 sub-tasks | 0.923 | 3.26 | 2.60 | 865 s | 16 | 74 |
| A | 4 solvable | 2/4 | 0.8018 | 0.4009 (0.1161 / 0.2512 / 0.0337) | 0.915 | 5.13 | 3.08 | 1254 s | 0 | 171 |
| B | 4 solvable | 0/4 | 0.0513 | – (no pass) | 0.948 | 2.56 | 2.57 | 784 s | 0 | 0 |
| Best | 4 solvable | 1/4 | 0.2815 | 0.2815 (0.0905 / 0.1385 / 0.0337) + 0.0188 sub-tasks | 0.923 | 2.97 | 2.48 | 826 s | 12 | 51 |

**About the columns:**
- **"4 solvable":** excludes `sigma67__ytmusicapi-909_interface`, whose oracle solution also fails in our setup (KNOWN_GAPS G9). It is reported in every "all 5" row.
- **Latency:**
  - It is measured from request start to message end in the Pi session (an upper bound on provider latency).
  - "Answered" leaves out failed attempts, which return in 1–2 s with no tokens: 429s, plus 2 connection timeouts.
  - A's median over all calls (3.03 s) is lower than its answered median (5.15 s) only because 42% of its calls (220 of 522) were fast 429s. Use the answered column to compare speed.
- **Cache hit:** cached input / all input tokens, over the agent's calls. Best's sub-task calls are excluded.
- **Switches:** model changes made by the plugin (Best only). A and B are pinned (checked with `scripts/check_pinned.py`: A 6/6 attempts, B 5/5).

## Where Best is worse than A, and where it is better

- **Passed tasks: Best < A.** Best passed 1/5 (fusesoc) and A passed 2/5 (copier, fusesoc). Best lost
  copier. It hit the 80-working-turn cap on the cheap model while the cost ceiling blocked step-ups
  (FAILURES F-h2).
- **Cost:**
  - Best cut list-price cost by **63%** against A ($0.40 vs $1.08 over the 5 ids).
  - Its cost per passed task was **27% lower** ($0.40 vs $0.54), but that rests on one pass against two.
  - On fusesoc, the one id both passed, Best cost $0.054 against A's $0.193.
- **Against B:**
  - Best beat B (0/5) on fusesoc.
  - B is far cheaper ($0.07) and solved nothing.
- **Latency:**
  - Best's answered median per call (3.26 s) is lower than A's (5.15 s), because Best ran about half its calls on lightning.
  - Best's median wall time per task (865 s) is lower than A's (1320 s), probably partly because A waited out more 429s (not separated out).
- **429s:** A had 220 turns that ended on a 429 against Best's 74. The free NVIDIA tier rate-limits ultra much more than lightning, and B (lightning only) had none. So A's wall time and turn use are worse than its model alone would give (FAILURES F-h1, KNOWN_GAPS G6).

## Per task (the attempt that counts)

W = working turns (the cap counts these). 429 = turns that ended on a 429 (retried by Pi). Cap = stopped by the 80-working-turn cap.

| id | config | status | reward | attempts | W | 429 | calls | list $ | wall s | switches |
|---|---|---|---|---|---|---|---|---|---|---|
| nesquena__hermes-webui-330_interface | A | completed | 0.0 | 2 | 35 | 24 | 60 | 0.1476 | 852 | 0 |
| | B | completed | 0.0 | 1 | 40 | 0 | 40 | 0.0148 | 626 | 0 |
| | Best | completed | 0.0 | 1 | 47 | 16 | 63 | 0.0996 | 787 | 2 |
| pyinfra-dev__pyinfra-1679_interface | A | completed | 0.0 | 1 | 61 | 56 | 117 | 0.1802 | 1188 | 0 |
| | B | completed | 0.0 | 1 | 80 cap | 0 | 81 | 0.0153 | 822 | 0 |
| | Best | completed | 0.0 | 2 | 51 | 17 | 68 | 0.0560 | 581 | 2 |
| copier-org__copier-2646 | A | completed | **1.0** | 1 | 80 cap | 59 | 140 | 0.2814 | 2008 | 0 |
| | B | completed | 0.0 | 1 | 80 cap | 0 | 82 | 0.0169 | 1093 | 0 |
| | Best | completed | 0.0 | 1 | 80 cap | 7 | 88 | 0.0723 | 1031 | 4 |
| olofk__fusesoc-776_interface | A | completed | **1.0** | 1 | 61 | 32 | 93 | 0.1927 | 1320 | 0 |
| | B | completed | 0.0 | 1 | 28 | 0 | 28 | 0.0043 | 746 | 0 |
| | Best | completed | **1.0** | 1 | 39 | 11 | 50 | 0.0536 | 865 | 4 |
| sigma67__ytmusicapi-909_interface (oracle fails, G9) | A | completed | 0.0 | 1 | 63 | 49 | 112 | 0.2794 | 1733 | 0 |
| | B | completed | 0.0 | 1 | 73 | 0 | 73 | 0.0216 | 513 | 0 |
| | Best | completed | 0.0 | 1 | 80 cap | 23 | 104 | 0.1141 | 897 | 4 |

**Notes on the per-task rows:**
- **Calls:** includes failed attempts (429s and 2 connection timeouts). Working turns + 429 turns + aborted/other = calls.
- **Best's list $:** includes its sub-task calls.
- **Token counts:** per trial in `runs/results-draft.md`.
- **Best routing:** the budget gate stepped Best down on ytmusicapi (`receipt.json` `budget_gate.fired: true`, 1 step-down, 31 calls held on the cheap model). It did not fire on the other 4.

**Per-trial evidence** is in `runs/<cfg>/<job>/<trial>/`:
- `result.json` (reward);
- `agent/pi/sessions/*.jsonl` (provider-reported usage per call);
- `agent/turn-counter.json` (turn counts).

Best also has `agent/router/receipt.json` / `receipt.md` (receipt), `agent/router/decisions.jsonl` (also in `traces/`) and `agent/router/429.jsonl`.

## Appendix: every attempt

**Counting rule** (set before the runs; KNOWN_GAPS G6):
- **Which trials are rerun:** a trial that ended on a 429, was cut short (`interrupted`), or failed before its first model call (`infra_failed`) is rerun once.
- **Which attempt counts:** the first attempt that ends normally. Others are never scored as pass or fail.
- **What happened here:** no trial was still `rate_limited` after its rerun, and no install failed twice.

| config | id | job | trial | status | reason | reward | W | 429 | wall s |
|---|---|---|---|---|---|---|---|---|---|
| A | copier-org__copier-2646 | A-20261211T162344Z-r1-a1 | copier-org__copier-2646__jroYAdF | completed | | 1.0 | 80 | 59 | 2008 |
| A | olofk__fusesoc-776_interface | A-20261211T162344Z-r1-a1 | olofk__fusesoc-776_interface__6fB5sCz | completed | | 1.0 | 61 | 32 | 1320 |
| A | pyinfra-dev__pyinfra-1679_interface | A-20261211T162344Z-r1-a1 | pyinfra-dev__pyinfra-1679_interf__Fhd7bSR | completed | | 0.0 | 61 | 56 | 1188 |
| A | nesquena__hermes-webui-330_interface | A-20261211T162344Z-r1-a1 | nesquena__hermes-webui-330_inter__FRnG8BL | **interrupted** (not counted) | PC went to sleep mid-trial; no verifier result (CancelledError) | – | 35 | 16 | 4164 |
| A | sigma67__ytmusicapi-909_interface | A-20261211T162344Z-r2-a1 | sigma67__ytmusicapi-909_interfac__Tw7drBn | completed | | 0.0 | 63 | 49 | 1733 |
| A | nesquena__hermes-webui-330_interface | A-20261211T191759Z-r1-a1 | nesquena__hermes-webui-330_inter__9AB3UUj | completed (rerun, counted) | | 0.0 | 35 | 24 | 852 |
| B | olofk__fusesoc-776_interface | B-20261211T193240Z-r1-a1 | olofk__fusesoc-776_interface__aJYg9gC | completed | | 0.0 | 28 | 0 | 746 |
| B | copier-org__copier-2646 | B-20261211T193240Z-r1-a1 | copier-org__copier-2646__Zhd76wi | completed | | 0.0 | 80 | 0 | 1093 |
| B | pyinfra-dev__pyinfra-1679_interface | B-20261211T193240Z-r1-a1 | pyinfra-dev__pyinfra-1679_interf__JGMpfgm | completed | | 0.0 | 80 | 0 | 822 |
| B | nesquena__hermes-webui-330_interface | B-20261211T193240Z-r1-a1 | nesquena__hermes-webui-330_inter__kxkt2zx | completed | | 0.0 | 40 | 0 | 626 |
| B | sigma67__ytmusicapi-909_interface | B-20261211T193240Z-r2-a1 | sigma67__ytmusicapi-909_interfac__BHPyHpu | completed | | 0.0 | 73 | 0 | 513 |
| Best | copier-org__copier-2646 | Best-20261211T203356Z-r1-a1 | copier-org__copier-2646__eiqtS4K | completed | | 0.0 | 80 | 7 | 1031 |
| Best | olofk__fusesoc-776_interface | Best-20261211T203356Z-r1-a1 | olofk__fusesoc-776_interface__tLBnsvN | completed | | 1.0 | 39 | 11 | 865 |
| Best | pyinfra-dev__pyinfra-1679_interface | Best-20261211T203356Z-r1-a1 | pyinfra-dev__pyinfra-1679_interf__2TNh3Ep | **infra_failed** (not counted) | AgentSetupTimeoutError before the first model call (slow network during Pi install) | – | 0 | 0 | 370 |
| Best | nesquena__hermes-webui-330_interface | Best-20261211T203356Z-r1-a1 | nesquena__hermes-webui-330_inter__SvHFDb4 | completed | | 0.0 | 47 | 16 | 787 |
| Best | sigma67__ytmusicapi-909_interface | Best-20261211T203356Z-r2-a1 | sigma67__ytmusicapi-909_interfac__kKBAQVh | completed | | 0.0 | 80 | 23 | 897 |
| Best | pyinfra-dev__pyinfra-1679_interface | Best-20261211T203356Z-r3-a2 | pyinfra-dev__pyinfra-1679_interf__5hoUdXE | completed (rerun, counted) | | 0.0 | 51 | 17 | 581 |

**Earlier held-out attempts with a different harness** (never counted; evidence only):
- **`runs/A-retry3/`:** Pi's default 3 retries; every A trial ended on a 429 (FAILURES F-h0).
- **`runs/A-turncap429/`:** Harbor's own turn cap counted 429 turns; stopped by plan change (F-h1).
- **`runs/A-infra-github/`:** github.com was unreachable during the Pi install, so 2 trials were `infra_failed` and 2 were cancelled. The install method was then changed to nvm `METHOD=script` for all configs.

All three harness changes were made before any counted trial and apply to A, B and Best alike.
