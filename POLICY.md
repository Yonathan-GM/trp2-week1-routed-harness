# Routing policy, version 1.2.0 (2026-12-11)

This page explains, in plain words, how the routed-pi plugin chooses a model for each step of a
coding task. The plugin reads every number from one file, `policy/routing-policy.json`; nothing is
built into the code. Change that file to change the behaviour, and raise its `version`.

## The models it may use

| Role | Model | Used for | List price per 1M tokens (input / cached input / output) |
|---|---|---|---|
| Cheap (tier 0) | NVIDIA `nemotron-3.5-lightning-30b-a3b` | where every task starts | $0.025 / $0.005 / $0.10 |
| Strong (tier 1) | NVIDIA `nemotron-3-ultra-550b-a55b` | when the work gets hard | $0.30 / $0.06 / $1.20 |
| Helper | Google `gemini-3.5-flash-lite` | small side jobs ("sub-tasks") only, with a fresh, short brief | $0.30 / $0.03 / $2.50 |
| Judge | NVIDIA `nemotron-3.5-lightning-30b-a3b` | answers routing questions, only when the llm-judge engine is chosen | as the cheap tier |

- Both tiers think at **medium** effort. The plugin sets the effort again every time it changes
  model, so the strong model never inherits a setting from the cheap one.
- We run on free tiers and pay $0. The prices are the published list prices (sources and dates in
  the policy file and `notes/prices.md`). Every cost the plugin shows is an estimate at those prices.

## Limits

- **Cost ceiling: $0.10 per task** (at list prices). The spend counts every model call made for
  the task: the agent's, the judge's and the helpers'.
  - **Before the ceiling:** the plugin refuses to move up to the strong model if that would take
    the task's projected cost over the ceiling.
  - **At the ceiling (the budget gate):** once the spend reaches the ceiling, the plugin moves back
    to the cheap model at once. It skips the "pays for itself" check and the waiting rules, and it
    allows no further move up.
  - **Exceptions:** a protected-file step still gets the strong model, even over the ceiling. The
    record then says `budget_gate_overridden_by_floor`. And it still never switches right after a
    failed step.
  - **Where you see it:** every decision record shows the spend so far, the ceiling and whether the
    gate fired. The receipt says when it fired.
  - **Why it exists:** in a tuning run the plugin moved up at the 6th call, never came back down,
    and the task cost $0.21 against the $0.10 ceiling.
- **Latency target: 6 seconds** (median per model call). This is reported on every receipt. It is
  **not** used to switch models.
- **Turn budget: 80 turns** per task (Harbor's `max_turns`).

## Protected files (minimum tier)

Edits to these files always use the **strong** model:
`setup.py`, `setup.cfg`, `pyproject.toml`, `requirements*.txt`, `tox.ini`, `noxfile.py`, any
`conftest.py`, anything under `migrations/` or `.github/`, `*.lock`, `Makefile`.

- **Why:** a wrong change there breaks the whole build or test run, not just one function.
- **What happens:** if the cheap model tries such an edit, the plugin stops the edit before it
  happens and switches to the strong model. The strong model then makes the edit again.
- **How long:** the plugin then stays on the strong model for at least 3 more turns.
- **Nothing can override this:** no routing engine can place an edit to these files below the
  strong model.

## When it moves up to the strong model

The plugin moves up when any one of these is true:

1. **Commands keep failing:** 3 or more failed commands in the last 6 turns. Searches that simply
   find nothing (`grep`, `rg`, `find`, `ls`, …) do not count.
2. **Tests keep failing:** the tests failed on 2 or more runs in a row.
3. **Going round in circles:** the same file has been edited 4 or more times.
4. **No progress:** 10 or more turns with no successful edit and no improvement in the tests.

## When it moves back down to the cheap model

It moves back down when either of these is true:

1. **The fix works:** the tests pass after an edit.
2. **Things are calm:** 5 turns in a row on the strong model with no failed command and no failing
   test.

…and **only if the move pays for itself**. Changing model throws away the provider's cache of the
conversation so far, so the first call on the new model costs more. The plugin moves down only if
the cheaper model's lower price wins that cost back within the next 8 calls (or the calls left,
if fewer). See "How a switch is priced".

## When it never switches

- **Right after a failed step.** It never switches after a step that ended in an error or was cut
  off. Otherwise the automatic retry of that step would go to the new model. This rule has no
  exceptions, not even for protected files.
- **Straight after a switch.** It waits at least 3 turns after a switch before switching again.
  Protected files are the exception.
- **Near the end.** It makes no switch in the last 4 turns of the budget. Protected files are the
  exception.

## How a decision is made, in order

1. Did the last step fail? → stay.
   - Has the task reached its cost ceiling? → cheap model (protected files excepted), and stop here.
2. The routing engine gives its answer (see below).
3. Protected file rule: the answer is raised to the strong model if a protected file is involved.
4. Same model as now? → stay.
5. Raised by a protected file? → switch now.
6. Switched less than 3 turns ago, or in the last 4 turns? → stay.
7. Moving down but it would not pay back? → stay.
8. Moving up but it would break the cost ceiling? → stay.
9. Otherwise → switch, and set the effort for the new model.

## The routing engines

An engine only gives an answer; steps 1 and 3–9 above are applied after it, whatever it says.
- **rules** (the default, and the one used for the reported "Best" runs): the move-up and move-down
  conditions above, with no AI model involved.
- **llm-judge**: a second engine that asks the cheap model which tier should take the next step.
  - **What it sees:** a short summary of the same signals the rules use, plus the commands and
    (shortened) outputs of the last 2 steps. It does not see the task text.
  - **When it is asked:** only when something happens or every 4 steps. "Something happens" means
    a warning sign rises to a new level since the judge was last asked (half its limit, then the
    full limit), or tests pass after an edit. It is never asked right after a failed step.
  - **How it answers:** `{"tier", "confidence", "reason"}`. An answer that can't be read, an error,
    a timeout, or a switch asked for with confidence below 0.6 all mean "stay".
  - **What it costs:** its own model calls are counted as routing overhead on the receipt, and
    count toward the cost limit.
  - **Can it be talked into something?** Text in the command output could sway it. It can still
    only pick between the two tiers, and the protected-file rule and the payback check are applied
    after it.
  - **Where it's used:** compared on tuning tasks only. The reported "Best" runs use **rules**.

## How a switch is priced

Before every decision the plugin estimates the cost of the next call two ways, and writes both to
the decision record:
- **stay**: the next call on the current model, using the provider's cache if it is still fresh.
  The NVIDIA cache was still fresh after 10 minutes in our own test (2026-12-11; NVIDIA publishes no
  figure), so the plugin treats it as fresh for 10 minutes. On a repeat it served 79% of the prompt
  from cache on the cheap model and 54% on the strong model.
- **switch**: the next call on the other model, starting with an empty cache.

Changing model is only worth it when the cheaper calls that follow make up the difference. After
the call, the record also holds the provider's actual token counts, so each estimate can be
checked. The plugin never uses Pi's internal cache timer or price table for this.

## Sub-tasks (the second level of routing)

The main agent has one extra tool, `subtask`, for read-only investigations ("where is X defined?").
- **The brief:** the agent writes a short brief (goal, files to start from, facts, the answer it
  wants).
- **The helper:** the plugin starts a fresh helper with **only that brief** and the repository on
  disk. The helper gets none of the conversation, no extra instructions and no plugins, and it can
  only read: `read`, `grep`, `find`, `ls`.
- **Which model:** the helper runs on Google `gemini-3.5-flash-lite`. If that fails (error, rate
  limit, no answer, 4-minute timeout), it is retried once on the cheap NVIDIA model.
- **Why another model is cheap here:** a helper starts with an empty cache anyway, so routing it
  to another model costs no cache refill.
- **What the agent gets back:** the helper's answer, at most 6,000 characters. Every helper run
  is recorded with its model, tokens and cost.
- **When routing is off:** the helper runs on the pinned strong model instead.

## What the engineer sees, and how to turn it off

- **One record per model call** in `decisions.jsonl`: what the engine saw and said, which rule
  decided, the two cost estimates, the effort sent, and the provider's reported usage.
- **A receipt at the end of each task** (`receipt.md`): models used, cost at list prices, cache hit
  rate, switches, and an **estimate** of what the same calls would have cost on configuration A's
  model.
- **`/route`** explains the latest decisions in plain words.
- **To turn routing off:** use `/route off`, or start with `ROUTER_MODE=off`, or set
  `"enabled": false` in the policy file. Pi then stays on the strong model at medium effort and no
  longer switches. `/route on` turns routing back on.
