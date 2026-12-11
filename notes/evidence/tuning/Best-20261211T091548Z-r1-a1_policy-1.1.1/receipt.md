# routed-pi receipt (policy 1.1.1)

Calls: 35 · switches: 4 · cache hit rate: 71.3% · 429s: 0

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 19 | 38176 | 103488 | 2641 | $0.00174 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 16 | 38806 | 87680 | 2907 | $0.02039 |

Cost at list prices: $0.02213 = uncached input $0.01260 + cached input $0.00578 + output $0.00375 (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.04122. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 2.80 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
