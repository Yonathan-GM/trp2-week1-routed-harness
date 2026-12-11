# routed-pi receipt (policy 1.0.0)

Calls: 5 · switches: 1 · cache hit rate: 0.0% · 429s: 0

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 2 | 3371 | 0 | 160 | $0.00010 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 3 | 6585 | 0 | 231 | $0.00225 |

Cost at list prices: $0.00235 = uncached input $0.00206 + cached input $0.00000 + output $0.00029 (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.00346. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. A pinned run would make different calls.
Median latency per call: 2.06 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
