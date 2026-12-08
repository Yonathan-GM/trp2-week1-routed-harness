# World: Copperline agent platform

> Draft in markdown. Convert to the Sim Hours format when the authoring skill is released.

## Company and people
- Copperline: payments company, Toronto, 220 engineers.
- Engineers: <what work they run Pi on; which repos; sensitive paths payments/, auth/>
- Owners table:

| Component | Owner (role) | Where a responder looks |
|---|---|---|
| Pi + routing plugin | Internal tooling team | decision records, /route |
| Policy file | | |
| Provider accounts / billing | | |
| Gateway (if any) | | |
| CI | | |
| Cost dashboard | | |
| Trace store | | |

## The routing plugin (as designed)
- Policy file (version x.y): allowed models, cost ceiling per task, latency target,
  minimum tiers for sensitive paths, step-up / step-down / no-switch rules.
- Engine 1 (no LLM): <rules / session features / small model>
- Engine 2 (hosted): <Jev or alternative>
- Levels: between LLM calls; sub-tasks with a written spec.
- Switch-cost estimate: prefix size, cache warm/cold, prices incl. cache-write premium.
- Decision record (JSONL) fields: <list>
- /route command output: <example>
- End-of-task receipt: model mix, cost, cache hit rate, est. cost if pinned to A.
- Off switch: <command>

## Model providers and pool
| Provider | Model | Input $/MTok | Output $/MTok | Cache read | Cache write | Cache lifetime | Source |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

## Gateway, CI, cost dashboard, traces
<what each shows, refresh intervals, who reads it>
