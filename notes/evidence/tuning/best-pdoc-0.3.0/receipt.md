# routed-pi receipt (policy 1.2.0)

Calls: 63 · switches: 1 · cache hit rate: 85.5% · 429s: 18

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 10 | 13282 | 27456 | 735 | $0.00054 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 53 | 116417 | 736512 | 3966 | $0.08388 |

Cost at list prices: $0.08442 = uncached input $0.03526 + cached input $0.04433 + output $0.00483 (ceiling $0.10000).
Sub-tasks: 2 child runs, $0.00296 (google/gemini-3.5-flash-lite ×1, nvidia/nvidia/nemotron-3.5-lightning-30b-a3b ×1).
Total including judge and sub-tasks: $0.08737.
Budget gate did not fire (ceiling $0.10000).
**Estimate**, cost if pinned to configuration A's model: $0.09039. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 2.22 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
