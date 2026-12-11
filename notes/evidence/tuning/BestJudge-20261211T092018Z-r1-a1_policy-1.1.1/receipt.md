# routed-pi receipt (policy 1.1.1)

Calls: 43 · switches: 4 · cache hit rate: 78.8% · 429s: 0

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 35 | 47614 | 240768 | 6050 | $0.00300 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 8 | 25369 | 30688 | 1063 | $0.01073 |

Cost at list prices: $0.01373 = uncached input $0.00880 + cached input $0.00305 + output $0.00188 (ceiling $0.10000).
Routing overhead (judge calls): 12 calls, $0.00253.
Total including judge and sub-tasks: $0.01626.
**Estimate**, cost if pinned to configuration A's model: $0.04672. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 2.15 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
