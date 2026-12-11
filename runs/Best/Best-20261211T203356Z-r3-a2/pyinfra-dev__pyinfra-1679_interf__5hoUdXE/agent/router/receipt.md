# routed-pi receipt (policy 1.2.0)

Calls: 68 · switches: 2 · cache hit rate: 91.1% · 429s: 17

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 35 | 72643 | 1049664 | 19418 | $0.00901 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 33 | 59248 | 293728 | 1804 | $0.03756 |

Cost at list prices: $0.04657 = uncached input $0.01959 + cached input $0.02287 + output $0.00411 (ceiling $0.10000).
Sub-tasks: 1 child runs, $0.00941 (google/gemini-3.5-flash-lite ×1).
Total including judge and sub-tasks: $0.05597.
Budget gate did not fire (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.14564. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 2.14 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
