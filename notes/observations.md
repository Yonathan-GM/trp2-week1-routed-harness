# Things I observed myself (for Realism)

## Observed (live)

### Observation 1: free-tier upstream 429, and Pi's automatic retry uses up requests
- **Date:** 2026-12-08, 07:27:32–07:27:42 UTC
- **Setup:**
  - Pi 1.8.0 in `trp2-pi:1.8.0` (`docker/Dockerfile`), run through `scripts/run-pi-test.sh`.
  - Test R1: provider `openrouter`, model `google/gemma-4-31b-it:free`, `--thinking low`,
    `--mode json`.
  - Probe extension `switch-probe.ts` with `PROBE_MAX_REQUESTS=3`. Cache warming off.
- **What I did:** sent prompt P, which asks for two sequential bash tool turns, then DONE.
- **What I saw:**
  - All 3 requests came back with **HTTP 429 from the upstream provider**, not from my
    OpenRouter key's limit.
  - **Pi retried automatically.** Attempt 1 waited 2 s and attempt 2 waited 4 s, out of
    `maxAttempts: 3`. Each retry was a **full new request**: it fired
    `before_provider_request` again and started a new `agent_start`/`turn_start`.
  - My probe's budget cap cancelled the third retry.
  - Pi wrote a `context_edit` (`replacement: null`) that removes each failed attempt from
    the context.
  - Each failed assistant message is stored with `stopReason: "error"` and all-zero `usage`.
  - Raw logs: `logs/runs/R1/`, `logs/probe.jsonl`, `logs/sessions/2026-12-08T07-27-31-729Z_*.jsonl`
    (not committed).

  Log excerpt (`logs/probe.jsonl`, trimmed):
  ```
  {"t":"2026-12-08T07:27:32.205Z","run":"R1","event":"request","n":1,"turn":1,"payload_model":"google/gemma-4-31b-it:free","n_messages":2,"reasoning":{"effort":"low"},"payload_chars":5846}
  {"t":"2026-12-08T07:27:34.690Z","run":"R1","event":"assistant","turn":1,"model":"google/gemma-4-31b-it:free","stopReason":"error","usage":{"input":0,"output":0,"cacheRead":0,"cacheWrite":0,"totalTokens":0,"cost":{"total":0}}}
  {"t":"2026-12-08T07:27:36.718Z","run":"R1","event":"request","n":2,"turn":2,"payload_model":"google/gemma-4-31b-it:free","n_messages":2,...}
  {"t":"2026-12-08T07:27:41.565Z","run":"R1","event":"request","n":3,"turn":3,"payload_model":"google/gemma-4-31b-it:free","n_messages":2,...}
  {"t":"2026-12-08T07:27:42.443Z","run":"R1","event":"budget_abort","turn":3,"requests":3,"max":3}
  ```
  Log excerpt (`logs/runs/R1/events.jsonl`, `auto_retry_start`, trimmed):
  ```
  {"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":2000,"errorMessage":"429: {\"message\":\"Provider returned error\",\"code\":429,\"metadata\":{\"raw\":\"google/gemma-4-31b-it:free is temporarily rate-limited upstream. ...\",\"provider_name\":\"Google AI Studio\",\"is_byok\":false,\"provider_error_code\":\"429\",\"limit_source\":\"upstream_provider_shared_pool\", ...
  {"type":"auto_retry_start","attempt":2,"maxAttempts":3,"delayMs":4000, ... same 429 ...
  {"type":"auto_retry_end","success":false,"attempt":2,"finalError":"Retry cancelled"}
  ```
- **What this shows:**
  - The rate limit was hit by the **shared free pool upstream**
    (`limit_source: upstream_provider_shared_pool`, provider "Google AI Studio"). It was not
    my key's 20/min or 50/day limit, so a request budget alone does not protect a free-tier run.
  - **Every retry counts as a request.** A router or budget that counts "LLM calls" by
    successful responses will undercount attempts.
  - **Usage is all zeros on errors.** A cost dashboard built from `usage` shows the failed
    run as free and fast, while wall time still grows (about 10 s here). Possible seed for a
    provider-caused scenario.
  - Pi kept the **same model on every retry**. Retry does not fall back to another model.
  - Request 1 sent `reasoning: {"effort":"low"}` to OpenRouter, which confirms the
    `openrouter` thinking format (§2).
  - The empty-context request (system prompt, tools and one user message) was
    **5,846 payload characters**. That is a character count, not tokens: no response, so no
    `prompt_tokens`.
- **Not yet measured (to verify):**
  - Whether OpenRouter counts upstream-429 attempts against my key's 50/day.
  - Pi's retry policy from source: which errors it retries, and where the 2 s / 4 s backoff
    comes from.

### Not run yet
- **R2** (mid-run switch M1→M2, and thinking after the switch) and **R4** (usage and caching)
  did not run. `run-pi-test.sh` stopped after R1 at its rate-limit rule, as planned.
- **So "a model change reaches the next LLM call" is still supported by source only (§4).**
- 3 of the 10 budgeted calls were used. All were 429s.

---

# Pi source research (read-only, no API calls) — 2026-12-08

**Source read:** npm tarballs for `@earendil-works/pi-coding-agent@1.8.0`, `pi-ai@1.8.0`
and `pi-agent-core@1.8.0`. Each was downloaded with `npm view … dist.tarball` and checked against
npm's `dist.shasum`:
- coding-agent `510c76f32e26bfffe91f18b82f3dd3c036504b63`
- pi-ai `6f3fe857985aa52dd7fa96d4975a044785800f9b`
- agent-core `79bafe00fc36450ddb3ca3a567e3d48243f27c4d`

**What the line numbers point to:**
- `docs/…` paths are files inside the coding-agent package.
- `dist/…` paths are the **compiled JS** in the package that ships each file, so they are
  not line numbers in the GitHub `src/` tree.
- The upstream repo is `github.com/earendil-works/pi`, under `packages/coding-agent`,
  `packages/ai` and `packages/agent`.

Everything here was found by reading the docs and source. The live test in
`notes/pi-test-plan.md` checks the items marked **[verify live]**.

## 1. Version to pin
- **`@earendil-works/pi-coding-agent@1.8.0`**: the `latest` dist-tag, published 2026-12-03
  (`CHANGELOG.md`, "## [1.8.0] - 2026-12-03").
- There is also a `legacy-node20` tag at 0.74.2. We do not use it.
- Needs Node `>=22.19.0` (`package.json` `engines`).
- Its own packages are pinned exactly at 1.8.0 (`pi-ai`, `pi-agent-core`, `pi-tui`, …).
- The package's `scripts` are build-only. The upstream container guide installs it with
  `npm install -g --ignore-scripts` (`docs/containerization.md:36-47`).

## 2. Pointing Pi at OpenRouter and choosing a model
- **Credentials:** the `OPENROUTER_API_KEY` env var or `/login openrouter`
  (`docs/providers.md:46`, `:120-122`).
- **Model list:** with a key, Pi lists only the chat models that key may use. It gets
  them from OpenRouter's `/models/user` (`docs/providers.md:124`). That is a startup
  network call but **not an LLM call**.
- **Choosing a model:** `--provider openrouter --model <id>`. `--model` also accepts
  `provider/id` and a `:<thinking>` suffix (`docs/cli.md:60-73`).
- **Thinking level:** `--thinking off|minimal|low|medium|high|xhigh|max`. It is clamped
  to what the model supports (`docs/cli.md:71-72`).
- **Transport:** OpenRouter chat models go through the `openai-completions` API
  (bundled catalog `pi-ai/dist/providers/data/openrouter.json`).
  - Reasoning is sent as `reasoning.effort` (`docs/models-configuration.md:127`).
  - Pi sends an `x-session-id` session-affinity header to OpenRouter by default
    (`docs/models-configuration.md:140-141`).
  - Pi asks for usage on the stream with `stream_options.include_usage`
    (`pi-ai/dist/api/openai-completions.js:529`).
- **Free chat models in the bundled 1.8.0 catalog**, among others:
  - `google/gemma-4-31b-it:free`
  - `nvidia/nemotron-3.5-lightning:free`
  - `google/gemma-4-26b-a4b-it:free`
  - `nvidia/nemotron-3-ultra-550b-a55b:free`
  - `recursive/flint-v1.1:free`
  - `openrouter/free` (a router, so not useful for a switch test)
- **[verify live]** The bundled catalog may be stale. Also check that each chosen free
  model supports tool calls.
- **Non-interactive modes:**
  - `--print` (`-p`), `--mode json` (JSONL events to stdout) and `--mode rpc`
    (JSONL commands on stdin) (`docs/cli.md:47-50`).
  - RPC has `set_model` and `get_session_stats` (`docs/rpc-commands.md:210-226`, `:526-566`).
- **Paths:**
  - Session storage: `--session-dir` or `PI_CODING_AGENT_SESSION_DIR`.
  - Config dir: `PI_CODING_AGENT_DIR` (`docs/environment-variables.md:81-82`).

## 3. What Pi records about token usage, and where
- **Normalised `Usage` type** (`pi-ai/dist/types.d.ts:303-333`):
  - token counts: `input` (uncached), `output`, `cacheRead`, `cacheWrite`, `cacheWrite1h`
    (Anthropic only), `reasoning` (a subset of output), `totalTokens`
  - `cost` fields: `{input, output, cacheRead, cacheWrite, total}`
- **How OpenRouter / OpenAI-compatible usage is mapped**
  (`pi-ai/dist/api/openai-completions.js:1123-1157`):
  - `cacheRead` = `prompt_tokens_details.cached_tokens`, or `prompt_cache_hit_tokens`,
    or top-level `cached_tokens`.
  - `cacheWrite` = `prompt_tokens_details.cache_write_tokens`, defaulting to 0.
  - `input = prompt_tokens − cacheRead − cacheWrite`, so **`input` means uncached input only**.
  - Pi prices the call from its catalog. For OpenRouter models it then **replaces
    `cost.total` with OpenRouter's billed `usage.cost`** and sets `cost.totalFromProvider`
    (`pi-ai/dist/utils/openrouter-cost.js`, `applyOpenRouterReportedCost`).
  - So the per-bucket `cost.*` values come from the catalog, but `cost.total` can come from
    the provider. The two can disagree. That is a possible scenario seed ("usage that does
    not match the price sheet").
- **Where it is stored:**
  - **Session JSONL:** every assistant `message` entry carries `usage`
    (`docs/session-format.md:45`, `:91`).
  - **Usage entries** for work outside the context, such as `kind: "cache_warm"`
    (`docs/session-format.md:113-121`).
  - **Compaction and branch-summary entries** carry their own `usage`
    (`docs/session-format.md:135`, `:160`). Session totals include it.
- **Other ways to read it:**
  - `--mode json` streams `message_end` events that include `usage`.
  - An extension can read `event.message.usage` in `message_end` (`docs/extensions.md:752-780`).
  - RPC `get_session_stats` returns session totals and `contextUsage`
    (`docs/rpc-commands.md:526-566`).
- **How Pi detects cache misses** (`pi-coding-agent/dist/core/cache-stats.js`):
  - `CACHE_TTL_MS = 5 * 60 * 1000` is hard-coded and commented as "Anthropic's default
    cache TTL" (`:5`).
  - Each miss is tagged with `modelChanged` (`:39`) and `idleMs`.
  - Misses of 1024 tokens or less count as noise (`:7`).
  - So Pi uses one 5-minute TTL to explain misses on **every** provider. Check whether
    this mislabels misses for OpenAI. Do not take the OpenAI TTL from here: see
    `notes/prices.md`.
- **Cache warming is ON by default:**
  - Setting `cacheWarming: "idle"` warms the cache during runs and for up to 30 minutes
    between runs (`docs/settings.md:24-26`).
  - It runs only when the model declares a `promptCache` lifetime **and** Pi estimates at
    least $0.05 of avoided miss cost. So free models should never trigger it.
  - Warming calls are billed. They appear as `usage` entries with `kind: "cache_warm"`.
  - An extension can override the decision with `cache_warming_decision`
    (`docs/extensions.md:912-931`).
  - Possible scenario seed: idle warming quietly adds cost to the dashboard.

## 4. `/model` and `pi.setModel` mid-session
- **What `setModel` does** (`pi-coding-agent/dist/core/agent-session.js:2149-2166`):
  1. Checks authentication for the provider.
  2. Sets `this.agent.state.model`.
  3. Appends a `model_change` entry to the session.
  4. Re-applies the thinking level, clamped to the new model.
  5. Emits `model_select`.
  - `/model`, `Ctrl+P` cycling and `pi.setModel()` all fire `model_select`
    (`docs/extensions.md:402`, `:933-950`).
  - Restoring a session does **not** fire it.
- **Does a mid-run change reach the next LLM call?** The source says it should:
  - The agent loop snapshots `model` into its `config` once, when the run starts
    (`pi-agent-core/dist/agent.js:309`).
  - Before every turn after the first, the loop calls `prepareNextTurn` and takes its
    `model` (`pi-agent-core/dist/agent-loop.js:96-110`).
  - Before every request, it calls `prepareRequest` (`agent-loop.js:128-144`).
  - The coding agent's `prepareNextTurn` returns `model: this.agent.state.model`
    (`agent-session.js:634`). Its `prepareRequest` does the same (`agent-session.js:521`, `:527`).
  - So a `setModel` made between turns should be used on the **next LLM call in the
    same run**. **[verify live]**
  - A change made *while a response is streaming* cannot affect that response.
- **Side effects of a switch:**
  - **Compaction:** the next-turn compaction check uses the *current* model's context
    window (`agent-session.js:495-503`). Auto-compaction also runs on the current model
    (`agent-session.js:2657`).
  - So switching to a model with a smaller window can trigger compaction right away, and
    that compaction runs on the new model. Possible scenario seed.
  - **Compaction on switch is supported by the source only, not observed live.**
    - It could not be tested on the free tier. On 2026-12-08 the smallest live free OpenRouter
      model with tool support was `openrouter/free` at 200,000 tokens, which puts the
      compaction threshold at 183,616 (live `GET /api/v1/models`, 07:18 UTC).
    - Getting a session that large is not possible within 50 requests a day.
    - So test R3 was dropped (`notes/pi-test-plan.md`).
    - Any scenario that rests on this must cite the source lines above, not an observation.
- **Virtual models (for example `jev/auto`):**
  - `prepareRequest` can send a request to a different model than the selected one
    (`agent-session.js:530-540`).
  - The env vars `PI_PROVIDER` and `PI_MODEL` show the *selected* model, not the one the
    request was sent to (`docs/environment-variables.md:32`).

## 5. Compaction
- **When it triggers:** `contextTokens > contextWindow − reserveTokens`
  (`docs/compaction.md:29-37`).
  - `reserveTokens` defaults to 16384.
  - Pi checks between turns, after tool results are appended and before the next
    assistant response (`docs/compaction.md:39`). It also checks before a new user prompt.
  - It also triggers on a provider context-overflow error, or an early
    `stopReason: "length"`, as one compact-and-retry attempt (`:41`).
  - It can be triggered manually with `/compact [instructions]`.
- **How it works** (`docs/compaction.md:45-90`):
  - Walk back to keep about `keepRecentTokens` (default 20k) of recent messages.
  - Summarise everything older with an LLM call.
  - Append a `CompactionEntry`.
  - The next request is built as `system + summary + kept messages`.
  - **The message prefix changes, so the next call is a cache miss: treat it as a cache
    reset** (BRIEF "Context integrity").
- **Summary calls do not write to the cache** (`docs/compaction.md:23`). They add usage
  to session totals.
- **Extension hooks:** `session_before_compact` can cancel or customise a compaction.
  `session_compact` fires afterwards (`docs/extensions.md:401`).
- `contextUsage.tokens` is `null` right after a compaction, until the next response arrives
  (`docs/rpc-commands.md:566`).

## 6. Reasoning effort for Anthropic, and thinking blocks after a switch
- **Two different paths**, chosen per model by
  `compat.supportsMidConvoEffort` (`pi-ai/dist/api/anthropic-messages.js:1009`):
  - **Per-message effort.** Used when the flag is true and thinking is not off.
    - The top-level `output_config.effort` stays fixed at `"low"`, because it is "part of
      the cached prompt" (`:1077-1088`).
    - The real level goes in `role: "system"` messages carrying `output_config.effort`,
      before each historical assistant turn and at the end (`:1347-1358`).
    - Thinking is `{type:"adaptive", block_binding:{prefix_mismatch_behavior:"drop_block"}}`.
    - **Changing effort here should keep the cached prefix.**
  - **Top-level effort.** Used for adaptive models without the flag.
    - `params.output_config = { effort }` is sent at the top level (`:1094-1099`).
    - **Changing effort changes the prompt, so the cached message blocks are lost.**
    - This matches the Anthropic notes in `notes/prices.md`.
  - **Older models** use budget-based thinking: `{type:"enabled", budget_tokens}` (`:1101-1107`).
- **Which models use which path**, from the bundled `pi-ai/dist/providers/data/anthropic.json`:
  - Per-message: `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`,
    `claude-fable-5-2`, `claude-fable-5-1`, `claude-opus-5`.
  - Top-level: `claude-fable-5`, `claude-sonnet-5`, `claude-opus-4-6`/`4-7`/`4-8`,
    `claude-sonnet-4-6`.
  - Budget: `claude-opus-4-5`, `claude-haiku-4-5`.
  - **So whether an effort change breaks the cache depends on the model.**
- **Thinking blocks after a model switch** (`pi-ai/dist/api/transform-messages.js:84-130`):
  - An assistant turn counts as "same model" only if provider, api **and** model id all match.
  - **Thinking blocks from any other model are dropped** (`:95-96`). Signatures and
    encrypted reasoning only work with the model that produced them.
  - From another model, text blocks are rebuilt as plain text and `thoughtSignature` is
    removed from tool calls. Tool-call IDs are normalised for the target provider
    (`:113-125`).
  - **Switching back** to the original model keeps that model's own thinking blocks,
    because its stored messages still carry its provider, api and model id.
  - What this costs: the new model loses the earlier reasoning, and the message bytes
    change, so the cache is lost.

## Possible scenario seeds from this research (not yet observed)
1. Idle cache warming adds `cache_warm` cost that nobody on the dashboard expects (Pi).
2. Switching to a model with a smaller window triggers compaction right away, on the
   new model (Pi plus my plugin).
3. Pi's cache-miss explanation assumes a 5-minute TTL for every provider (Pi).
4. An effort change on a top-level-effort model loses the cache, while the same change
   on a per-message model keeps it (provider plus Pi).
5. OpenRouter's billed `cost.total` disagrees with Pi's catalog per-bucket costs (provider).

## To verify (live or in docs)
- [ ] A `setModel` between turns of one run reaches the next request (see test plan).
- [ ] Which free OpenRouter models are live today and support tool calls.
- [ ] Whether OpenRouter returns `prompt_tokens_details.cached_tokens` for the chosen free
      models (it may always be 0).
- [ ] Whether `usage.cost` is present and equals 0 for `:free` models.
- [ ] Check each `dist/` line number against the upstream `src/` before citing it in SOURCES.md.
