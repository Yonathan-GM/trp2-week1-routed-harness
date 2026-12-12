# Memo: should Copperline turn on model routing?

**To:** VP of Engineering, Copperline  ·  **From:** tooling team  ·  **Date:** 2026-12-12

## Recommendation
**Don't make routing the default yet.** Run it as an **opt-in pilot**, with the three fixes below, on at
least 30 of our own tasks, each run more than once, before deciding. On the five held-out tasks, routing cut cost sharply but solved one task fewer than the strong model alone. Five tasks are too few to tell a real quality loss from luck.

**Confidence:**
- **High** that the router does what it says, is readable, and switches off cleanly.
- **Low** on whether it pays for us: one run per setup, five tasks.

## What we built
- **The router:** a plugin for Pi, our coding agent, that picks a model before every step. Every task starts on a cheap model. It moves to the strong model when the work goes badly (failing commands or tests, the same file edited again and again, no progress), and back down when things go well.
- **The rules:** all of them sit in one readable file (POLICY.md). The file sets which models are allowed, a cost limit per task, and files that always get the strong model.
- **Sub-tasks:** small side questions ("where is X defined?") go to a separate helper with a short written brief.

## What it saved and what it cost (5 shared held-out tasks, list prices)

| | strong model only (A) | router (Best) | cheap model only (B) |
|---|---|---|---|
| tasks solved | **2 of 5** | **1 of 5** | 0 of 5 |
| cost for all 5 tasks | $1.08 | **$0.40 (63% cheaper)** | $0.07 |
| cost per solved task | $0.54 | **$0.40 (27% lower)** | – |
| median time per task | 22 min | 14 min | 12 min |

- **Saved:** 63% of the cost. It was also faster, partly because the strong model kept hitting the free tier's rate limits.
- **Cost:** one failed task. The router lost a task the strong model solved. It used up its step budget on the cheap model, because the per-task cost limit ($0.10) blocked the move up. The strong model needed $0.28 to solve that task.
- **The 27% lower cost per solved task rests on one success against two, so don't lean on it.**
- **The cheap model alone** solved nothing.
- **What the figures are:** list-price estimates. We ran on free tiers and paid $0.

## What we would change before a pilot
1. **Scale the cost limit to the task**, or allow a move up while actual spend is well under the limit. On the failed task the single $0.10 limit refused 31 requests for the strong model. We can't prove the strong model would have solved it from there.
2. **Stop the round trips.** In 3 of 5 tasks the router moved down after a calm stretch, then back up a few steps later. That is churn with no gain.
3. **Count steps the same way as the agent's step limit.** The router counted failed (rate-limited) attempts as steps, so it stopped switching too early near the end.

## What an engineer sees
- **A one-line record per decision:** which model and why, plus the estimated cost of staying against switching.
- **`/route`:** explains the latest decisions in plain words.
- **A receipt at the end of each task:** model mix, cost, cache use, and an estimate of the cost on the strong model alone. That estimate was off by −54% to +38% per task, so it is labelled as an estimate and is not proof of savings.

## How to turn it off
Type **`/route off`** in a session, or start Pi with **`ROUTER_MODE=off`**, or set `"enabled": false` in
the policy file. Pi then returns to the strong model (A's setup) and makes no more switches.

Evidence: RESULTS.md (figures), FAILURES.md (what went wrong), CLAIMS.md and KNOWN_GAPS.md (limits).
