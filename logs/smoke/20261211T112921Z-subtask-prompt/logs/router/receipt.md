# routed-pi receipt (policy 1.1.1)

Calls: 5 · switches: 0 · cache hit rate: 50.4% · 429s: 0

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 5 | 6240 | 6336 | 494 | $0.00024 |

Cost at list prices: $0.00024 = uncached input $0.00016 + cached input $0.00003 + output $0.00005 (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.00284. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 1.91 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
