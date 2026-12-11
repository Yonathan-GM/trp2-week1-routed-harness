# routed-pi receipt (policy 1.2.0)

Calls: 50 · switches: 4 · cache hit rate: 86.6% · 429s: 11

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 22 | 50164 | 380160 | 5924 | $0.00375 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 28 | 57997 | 320032 | 6091 | $0.04391 |

Cost at list prices: $0.04766 = uncached input $0.01865 + cached input $0.02110 + output $0.00790 (ceiling $0.10000).
Sub-tasks: 2 child runs, $0.00594 (google/gemini-3.5-flash-lite ×1, nvidia/nvidia/nemotron-3.5-lightning-30b-a3b ×1).
Total including judge and sub-tasks: $0.05360.
Budget gate did not fire (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.08888. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 2.07 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
