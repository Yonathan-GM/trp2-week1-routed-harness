# routed-pi receipt (policy 1.1.0)

Calls: 57 · switches: 6 · cache hit rate: 83.9% · 429s: 0

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 45 | 56641 | 416064 | 8121 | $0.00431 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 12 | 37360 | 74528 | 1299 | $0.01724 |

Cost at list prices: $0.02155 = uncached input $0.01262 + cached input $0.00655 + output $0.00237 (ceiling $0.10000).
Routing overhead (judge calls): 32 calls, $0.00521.
Total including judge and sub-tasks: $0.02676.
**Estimate**, cost if pinned to configuration A's model: $0.06894. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 2.16 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
