# routed-pi receipt (policy 1.1.0)

Calls: 5 · switches: 0 · cache hit rate: 41.7% · 429s: 0

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 5 | 5916 | 4224 | 441 | $0.00021 |

Cost at list prices: $0.00021 = uncached input $0.00015 + cached input $0.00002 + output $0.00004 (ceiling $0.10000).
Routing overhead (judge calls): 1 calls, $0.00009; total including overhead $0.00030.
**Estimate**, cost if pinned to configuration A's model: $0.00256. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 1.21 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
