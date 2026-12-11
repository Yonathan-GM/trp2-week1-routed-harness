# routed-pi receipt (policy 1.1.1)

Calls: 56 · switches: 1 · cache hit rate: 91.5% · 429s: 0

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 5 | 13095 | 14784 | 531 | $0.00045 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 51 | 195537 | 2244608 | 10055 | $0.20540 |

Cost at list prices: $0.20586 = uncached input $0.05899 + cached input $0.13475 + output $0.01212 (ceiling $0.10000).
Sub-tasks: 1 child runs, $0.00604 (google/gemini-3.5-flash-lite ×1).
Total including judge and sub-tasks: $0.21190.
**Estimate**, cost if pinned to configuration A's model: $0.21086. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 4.64 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
