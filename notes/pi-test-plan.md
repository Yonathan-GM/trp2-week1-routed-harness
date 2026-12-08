# Pi switch and usage test: plan (approved 2026-12-08, with R3 dropped; see below)

> **Status 2026-12-08 07:27 UTC:** R1 ran and hit an upstream 429 three times (Pi's automatic retry, then my probe cancelled it). The script stopped as designed, so R2 and R4 have not run. 3 of 10 calls used. See notes/observations.md, Observation 1.
>
> **Rerun plan (approved 2026-12-08):**
> - **M1** is now `recursive/flint-v1.1:free` (262,144 ctx, tools, reasoning, from the live list at 07:18 UTC). It replaces `google/gemma-4-31b-it:free`.
> - M2 is unchanged.
> - R1 is skipped. R2's first request is the no-switch baseline.
> - R2's cap is raised to 4, so one automatic retry fits. R4 stays at 4. **At most 8 calls.**
> - The probe now switches only after a *successful* turn. In R1, failed attempts also fired `turn_end`, so a switch made after a 429 would have sent Pi's retry to M2.
> - **Thinking evidence without R1:** R2's turn 1 `content_types` shows whether M1 produced thinking. R2 request 2's `assistant_reasoning` shows whether it was replayed to M2.
> - Command: `scripts/run-pi-test.sh R2 R4`
>
> **Results 2026-12-08 07:34 UTC:** R2 and R4 ran with 6 calls, no 429s. 9 calls used today.
> - The switch reaches the next call (Obs. 2).
> - Cross-model thinking drop: not exercised, because flint emitted no thinking (Obs. 3).
> - Caching: flint reports `cacheRead` and never `cacheWrite`; nemotron reports neither (Obs. 4).
> - Thinking "off" was clamped to "minimal" and carried across the switch (Obs. 5).
> - See notes/observations.md.

- **Pi:** 1.8.0 in `trp2-pi:1.8.0` (`docker/Dockerfile`), started with `scripts/pi-shell.sh`.
- **Budget:** at most **15 LLM calls** in total. The free tier allows 20 per minute and
  50 per day (`notes/prices.md`).
- **Models:** two free OpenRouter chat models from different upstream vendors, both in Pi's
  bundled 1.8.0 catalog:
  - **M1** = `google/gemma-4-31b-it:free`
  - **M2** = `nvidia/nemotron-3.5-lightning:free`
  - Fallbacks, if the pre-flight check fails: `google/gemma-4-26b-a4b-it:free` and
    `nvidia/nemotron-3-ultra-550b-a55b:free`.

## Pre-flight results (2026-12-08, 0 LLM calls)
- The image `trp2-pi:1.8.0` builds, and `pi --version` prints `1.8.0`. The probe extension loads.
- Live `GET https://openrouter.ai/api/v1/models` (no key), 2026-12-08 07:18 UTC:
  - 471 models, 15 of them free.
  - M1 `google/gemma-4-31b-it:free`: ctx 262,144, tools yes, reasoning yes.
  - M2 `nvidia/nemotron-3.5-lightning:free`: ctx 1,000,000, tools yes, reasoning yes.
  - The smallest free model with tools is `openrouter/free` at 200,000. Next is
    `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` at 256,000.
  - The lowest compaction threshold among them is 200,000 − 16,384 = 183,616 tokens, so
    **R3 is dropped**.

## Pre-flight (0 LLM calls)
1. Start Docker Desktop, then `docker build -t trp2-pi:1.8.0 docker/`. Check that
   `pi --version` prints 1.8.0.
2. `curl -s https://openrouter.ai/api/v1/models` (no key). Check that M1 and M2 are listed
   and that `supported_parameters` includes `tools`. Record the result and the date.
3. `scripts/pi-shell.sh --list-models gemma-4-31b`. With the key, Pi reads `/models/user`,
   which is not a completion call. Check that Pi can see both models.

## Shared settings
- Every run uses `-e /opt/pi/extensions/switch-probe.ts` and
  `PROBE_MAX_REQUESTS` (a hard cap enforced at `turn_end`).
- Each run is also wrapped in `timeout 180`.
- Prompt **P** asks for two *sequential* tool turns:

  > Use the bash tool to run `echo step-one`. After you see its output, run
  > `echo step-two` in a separate bash call. Then reply with exactly DONE.

  That gives 3 calls when the model complies: tool, tool, final. A model that runs both
  commands in parallel gives 2.

## Runs

| Run | What it tests | How | Expected calls | Cap |
|---|---|---|---|---|
| R1 control | Baseline on M1, no switch | `--mode json P` on M1, `--thinking low` | 3 | 3 |
| R2 switch M1→M2 mid-run | (a) A `pi.setModel` call at the first `turn_end` reaches the **next request in the same run**; also whether M1's thinking is dropped from the payload after the switch | R1 plus `PROBE_SWITCH_TO=M2`, `--thinking low` | 3 | 3 |
| ~~R3~~ | Dropped. The user asked to replace it with a compaction-on-switch test only if a live free tool model has a window under ~41K (so compaction triggers below ~25K tokens). The smallest one has 200K (live list, 2026-12-08), so R3 was removed | — | 0 | 0 |
| R4 usage and caching | (b) What `cacheRead`, `cacheWrite`, `input` and `cost` Pi reports for a repeated prefix on one model, then after `set_model` | `--mode rpc`: prompt "Reply OK" on M1, the same again on M1, then `set_model` M2 and "Reply OK", then `get_session_stats` | 3 | 4 |
| Retry reserve | Only if one run fails for a reason that is not the test itself (429, malformed tool call) | rerun that one run | ≤2 | — |
| **Total** | | | **9 expected, 12 max** | |

## What counts as evidence

**(a) The switch takes effect on the next call.** In `logs/probe.jsonl` for R2:
- `switch_called ok=true` at turn 1
- the request at `n=2` has `payload_model = M2`
- the assistant message at turn 2 has `model = M2`
- the session JSONL has a `model_change` entry between the two assistant messages

If R2 shows this (one direction only, because R3 was dropped), record "a model change at `turn_end` reaches the next LLM call"
in DESIGN.md, citing these logs. If `payload_model` at n=2 is still M1, record that instead.
That would be a finding against the source reading in `notes/observations.md` §4.

**Thinking after the switch (R2).** R1 and R2 use `--thinking low`. The probe logs, for each
assistant message in the outgoing payload, which reasoning fields Pi sends back (`reasoning`,
`reasoning_content`, `reasoning_text`, `reasoning_details`, `reasoning_opaque`).
- Expected from `transform-messages.js:95-96`: in R1 request 2 (same model), M1's reasoning
  is present if M1 emitted any. In R2 request 2 (now M2), it is absent.
- If M1 emits no thinking at all, say so: the test then cannot tell either way.

**(b) Usage and caching.** From R4's `assistant` probe lines and `get_session_stats`:
- `input`, `cacheRead`, `cacheWrite`, `cost.total` and `cost.totalFromProvider` for each call
- whether call 2 shows `cacheRead > 0`, which depends on whether the free upstream caches at all
- whether call 3 (M2) shows `cacheRead = 0`, as expected after a model change

Free-tier upstreams may never report caching. In that case "Pi reports 0 / OpenRouter returns
no `cached_tokens` for model X" is still a real result. It also tells us caching has to be
measured on a paid model before the final.

**Also recorded:** prompt token counts (how big Pi's system prompt and tools are), the
thinking blocks in each answer's `content_types`, and wall time.

## Stop rules
- Stop everything on the first HTTP 429, or on any sign that we are over the daily limit.
- Never re-run automatically. Each retry from the reserve is listed in the results.
- If a model rejects tool calls, switch to its fallback and say so in the results.

## Results go to
- `notes/observations.md` as Observation 1 (and 2), with log excerpts.
- The raw logs stay in `logs/`, which git ignores.
