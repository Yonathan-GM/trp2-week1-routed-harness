# routed-pi receipt (policy 1.0.0)

Calls: 59 · switches: 6 · cache hit rate: 81.0% · 429s: 0

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 27 | 45106 | 278784 | 5792 | $0.00310 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 32 | 80989 | 258656 | 4073 | $0.04470 |

Cost at list prices: $0.04780 = uncached input $0.02542 + cached input $0.01691 + output $0.00547 (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.08191. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. A pinned run would make different calls.
Median latency per call: 2.73 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
