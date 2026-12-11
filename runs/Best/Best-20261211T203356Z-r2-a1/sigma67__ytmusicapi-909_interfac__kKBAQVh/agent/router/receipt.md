# routed-pi receipt (policy 1.2.0)

Calls: 104 · switches: 4 · cache hit rate: 92.4% · 429s: 23

| model | calls | uncached in | cached in | out | list-price cost |
|---|---|---|---|---|---|
| nvidia/nvidia/nemotron-3.5-lightning-30b-a3b | 45 | 124473 | 1717056 | 17726 | $0.01347 |
| nvidia/nvidia/nemotron-3-ultra-550b-a55b | 59 | 90571 | 903104 | 8311 | $0.09133 |

Cost at list prices: $0.10480 = uncached input $0.03028 + cached input $0.06277 + output $0.01175 (ceiling $0.10000).
Sub-tasks: 1 child runs, $0.00927 (google/gemini-3.5-flash-lite ×1).
Total including judge and sub-tasks: $0.11407.
Budget gate FIRED at call 73 (spend reached the $0.10000 ceiling): 1 forced step-down(s), 31 call(s) held on the cheap tier, 0 overridden by a floor.
**Estimate**, cost if pinned to configuration A's model: $0.25297. ESTIMATE: the same calls with the same token counts repriced at nvidia/nvidia/nemotron-3-ultra-550b-a55b list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate $0.082, measured A $0.135; CLAIMS.md). Not evidence of savings.
Median latency per call: 3.45 s (target 6 s, met).
List prices from the policy file; we paid $0 on free tiers.
