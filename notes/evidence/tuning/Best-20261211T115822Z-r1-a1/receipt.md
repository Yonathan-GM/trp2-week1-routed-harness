# routed-pi receipt (policy 1.1.1)

Calls: 64 · switches: 6 · cache hit rate: 84.2% · 429s: 0

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 41 | 71800 | 553344 | 8673 | $0.00543 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 23 | 64554 | 175360 | 3281 | $0.03382 |

Cost at list prices: $0.03925 = uncached input $0.02116 + cached input $0.01329 + output $0.00480 (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.09897. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 2.96 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
