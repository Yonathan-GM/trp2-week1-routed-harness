# routed-pi receipt (policy 1.2.0)

Calls: 63 · switches: 2 · cache hit rate: 92.3% · 429s: 16

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 27 | 81933 | 1237632 | 15388 | $0.00978 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 36 | 93178 | 863648 | 5533 | $0.08641 |

Cost at list prices: $0.09619 = uncached input $0.03000 + cached input $0.05801 + output $0.00818 (ceiling $0.10000).
Sub-tasks: 1 child runs, $0.00344 (google/gemini-3.5-flash-lite ×1).
Total including judge and sub-tasks: $0.09963.
Budget gate did not fire (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.20372. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 2.75 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
