# routed-pi receipt (policy 1.2.0)

Calls: 88 · switches: 4 · cache hit rate: 94.2% · 429s: 7

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 66 | 113672 | 2521728 | 22260 | $0.01768 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 22 | 64650 | 398944 | 9399 | $0.05461 |

Cost at list prices: $0.07229 = uncached input $0.02224 + cached input $0.03655 + output $0.01350 (ceiling $0.10000).
Budget gate did not fire (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.26673. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 2.65 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
