# routed-pi receipt (policy 1.0.0)

Calls: 46 · switches: 5 · cache hit rate: 74.8% · 429s: 0

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 16 | 57072 | 82368 | 4660 | $0.00230 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 30 | 103991 | 394560 | 6564 | $0.06275 |

Cost at list prices: $0.06505 = uncached input $0.03262 + cached input $0.02409 + output $0.00834 (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.09040. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. A pinned run would make different calls.
Median latency per call: 3.77 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
