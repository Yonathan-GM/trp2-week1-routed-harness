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

### Rerun setup (applies to Observations 2–5)
- **Date:** 2026-12-08, 07:34:03–07:34:24 UTC.
- **Command:** `scripts/run-pi-test.sh R2 R4`.
- **Models:** M1 = `recursive/flint-v1.1:free` (replaces gemma after Observation 1),
  M2 = `nvidia/nemotron-3.5-lightning:free`.
- **Settings:** Pi 1.8.0, probe extension, cache warming off.
- **Calls:** 6 in total (R2: 3, R4: 3). No 429s, no retries, empty stderr.
- **Calls used today:** 9 (3 in R1 + 6 here).
- **Raw logs** (not committed): `logs/probe.jsonl`, `logs/runs/R2/`, `logs/runs/R4/`, and these sessions:
  - R2: `logs/sessions/2026-12-08T07-34-03-461Z_*.jsonl`
  - R4: `logs/sessions/2026-12-08T07-34-20-436Z_*.jsonl`

### Observation 2: a `pi.setModel` call mid-run reaches the next LLM call in the same run
- **What I did (R2):**
  - Started on M1 with `--thinking low` and prompt P (two sequential bash calls, then DONE).
  - The probe called `pi.setModel(M2)` at the first successful `turn_end`.
- **What I saw:**
  - **One agent run** (1 `agent_start`, 3 `turn_start`/`turn_end`, 1 `agent_settled`).
  - Turn 1 was answered by M1.
  - The switch happened 26 ms after turn 1's message ended.
  - The **very next request** (`n=2`, 5 ms later) sent `model: nvidia/nemotron-3.5-lightning:free`.
  - M2 answered turns 2 and 3 and finished the task.
  - The session file holds a `model_change` entry between the first tool result and the next
    assistant message.
  ```
  {"t":"2026-12-08T07:34:03.842Z","run":"R2","event":"request","n":1,"turn":1,"payload_model":"recursive/flint-v1.1:free","n_messages":2,"reasoning":{"effort":"low"}}
  {"t":"2026-12-08T07:34:16.179Z","run":"R2","event":"assistant","turn":1,"model":"recursive/flint-v1.1:free","stopReason":"toolUse","usage":{"input":1354,"output":25,"cacheRead":0,"cacheWrite":0,"reasoning":0},"content_types":["text","toolCall"]}
  {"t":"2026-12-08T07:34:16.204Z","run":"R2","event":"model_select","turn":1,"from":"openrouter/recursive/flint-v1.1:free","to":"openrouter/nvidia/nemotron-3.5-lightning:free","source":"set"}
  {"t":"2026-12-08T07:34:16.205Z","run":"R2","event":"switch_called","turn":1,"target":"nvidia/nemotron-3.5-lightning:free","ok":true}
  {"t":"2026-12-08T07:34:16.210Z","run":"R2","event":"request","n":2,"turn":2,"payload_model":"nvidia/nemotron-3.5-lightning:free","n_messages":4,"reasoning":{"effort":"low"}}
  {"t":"2026-12-08T07:34:18.328Z","run":"R2","event":"assistant","turn":2,"model":"nvidia/nemotron-3.5-lightning:free","stopReason":"toolUse", ...}
  ```
  Session entry order (R2):
  ```
  model_change (flint) → thinking_level_change (low) → system → user → assistant (flint, toolUse)
  → toolResult → model_change (nemotron) → assistant (nemotron, toolUse) → toolResult → assistant (nemotron, stop)
  ```
- **Conclusion for DESIGN.md:** in Pi 1.8.0, a model change made in `turn_end` takes effect on
  the next LLM call of the same run. This matches the source reading in §4.
- **Limits:**
  - Tested in one direction only (R3 was dropped), on one pair of models, through `turn_end`.
  - Not tested: `/model` typed by a user while a response is streaming.

### Observation 3: thinking after the switch: same-model replay seen, cross-model drop not testable here
- **R2, turn 1:**
  - M1 (flint) emitted **no thinking** (`content_types: ["text","toolCall"]`, `reasoning: 0`),
    even at `--thinking low`.
  - So request 2 to M2 had nothing of M1's to drop (`assistant_reasoning: [{}]`).
  - **The cross-model drop (`transform-messages.js:95-96`) was not exercised.** That claim is
    still supported by source only.
- **Same-model replay was observed:**
  - M2 emitted thinking in turn 2 (`["thinking","toolCall"]`, 27 reasoning tokens).
  - Request 3, still on M2, sent that thinking back as `reasoning_details` (172 chars) on
    M2's own assistant message.
  - The flint message beside it had no reasoning fields.
  ```
  {"t":"2026-12-08T07:34:18.346Z","run":"R2","event":"request","n":3,"turn":3,"payload_model":"nvidia/nemotron-3.5-lightning:free","n_messages":6,"assistant_reasoning":[{},{"reasoning_details":172}]}
  ```
- **To test the drop properly:**
  - Start on a model that emits thinking (M2 does) and switch to another model.
  - Then check that request 2 has no `reasoning_details` on the first assistant message.
  - Cost: 2–3 calls, if you want it for SOURCES.md.

### Observation 4: usage and caching as Pi records them on the free tier
- **What I did (R4):**
  - One RPC session: "Reply with exactly OK." twice on M1.
  - Then `set_model` M2 and the same prompt once more.
  - Then `get_session_stats`.

| Call | Model | `input` (uncached) | `cacheRead` | `cacheWrite` | `output` | `reasoning` | `cost.total` (`totalFromProvider`) |
|---|---|---|---|---|---|---|---|
| R4-1 | flint | 44 | **1280** | 0 | 2 | 0 | 0 (true) |
| R4-2 | flint | 52 | **1280** | 0 | 2 | 0 | 0 (true) |
| R4-3 | nemotron (after switch) | 1684 | **0** | 0 | 34 | 31 | 0 (true) |
| R2-1 | flint | 1354 | 0 | 0 | 25 | 0 | 0 (true) |
| R2-2 | nemotron | 1740 | 0 | 0 | 65 | 27 | 0 (true) |
| R2-3 | nemotron | 1824 | 0 | 0 | 42 | 38 | 0 (true) |

`get_session_stats` (R4): `input 1780, output 38, cacheRead 2560, cacheWrite 0, total 4378, cost 0`.
That is a cache hit rate of 2560 / (2560 + 1780) = **59%** for the session.

- **What this shows:**
  - **flint's upstream caches, and the cache was shared across Pi sessions.**
    - R4-1 was the **first call of a new session and a new process**, with a different
      `x-session-id`, yet it read 1280 cached tokens.
    - The only earlier flint call with the same system prompt and tools was R2-1, 17 s before.
    - So the prefix written there was reused. That is my inference: the response does not
      say where a cache entry came from.
  - **Writes are invisible.** R2-1 must have written that cache entry, but it reported
    `cacheWrite: 0`, as did every other call. A switch-cost estimate that relies on reported
    `cacheWrite` for this provider will show the write premium as zero.
  - **The hit is coarse:** exactly 1280 tokens in R4-1 and R4-2, even though the prompt grew
    by about 8 tokens. That fits block-granular prefix caching. The block size is not documented
    here: **to verify**.
  - **nemotron never reported a cache hit**, not even on a same-model repeat (R2-2 → R2-3,
    with a growing prefix). So R4-3's `cacheRead: 0` after the switch **cannot be blamed on the
    switch alone**: this upstream reports no caching at all on the free tier.
    - A switch-induced miss would need to be shown on a model pair that both cache.
  - **Cost:** every call has `cost.total = 0` with `totalFromProvider: true`, so OpenRouter
    reported a billed cost of 0 and Pi used it. The per-bucket `cost.*` values are also 0,
    from the catalog price of 0.
  - **Token counts differ by model for the same text.**
    - flint: R4-1 prompt = 44 + 1280 = 1324 tokens.
    - nemotron: R4-3 prompt = 1684 tokens, which is the same prefix plus 2 short turns
      (about 20 tokens).
    - Roughly **+25% tokens on nemotron** for nearly identical content. Rough estimate: the
      content is not identical.
  - **Latency:** flint R2-1 took 12.3 s (cold); the other flint calls took 1.1 s. nemotron took
    0.7–2.1 s.

### Observation 5: asking for "off" thinking became "minimal", and stayed "minimal" after the switch
- **What I did:** R4 started with `--thinking off`.
- **What I saw:**
  - The session recorded `thinking_level_change: "minimal"`.
  - All three requests sent `reasoning: {"effort":"minimal"}`, **including R4-3 to nemotron**.
  - nemotron then produced 31 reasoning tokens for "OK".
  ```
  {"type":"thinking_level_change",...,"timestamp":"2026-12-08T07:34:20.777Z","thinkingLevel":"minimal"}
  {"t":"2026-12-08T07:34:20.835Z","run":"R4","event":"request","n":1,"payload_model":"recursive/flint-v1.1:free","reasoning":{"effort":"minimal"}}
  {"t":"2026-12-08T07:34:23.127Z","run":"R4","event":"request","n":3,"payload_model":"nvidia/nemotron-3.5-lightning:free","reasoning":{"effort":"minimal"}}
  {"t":"2026-12-08T07:34:23.817Z","run":"R4","event":"assistant","turn":3,"model":"nvidia/nemotron-3.5-lightning:free","usage":{...,"output":34,"reasoning":31}}
  ```
- **Mechanism, from the source:**
  - Pi's catalog gives flint `thinkingLevelMap: {"off": null}`
    (`pi-ai/dist/providers/data/openrouter.json`). `null` hides a level
    (`docs/models-configuration.md:37`).
  - `clampThinkingLevel` moves "off" up to the next supported level, "minimal"
    (`pi-ai/dist/models.js:716-745`).
  - On `setModel`, the new level comes from `_getThinkingLevelForModelSwitch`
    (`pi-coding-agent/dist/core/agent-session.js:2298-2309`). It uses a per-model setting, then
    the global default setting, then **the current, already clamped level**.
  - `--thinking off` is not saved as a default, so "minimal" carried over to nemotron, which
    supports "off" (its catalog entry has no `thinkingLevelMap`).
- **Why it matters for routing:**
  - A switch can quietly **raise** effort above what was asked for.
  - Here the cost was 31 extra output tokens on a one-word reply.
  - A router that sets effort must set it explicitly after every `setModel`, and should log the
    level actually sent (`payload.reasoning`), not the level it asked for.
  - This is a candidate for a Pi-caused scenario based on behaviour I observed myself.

### Observation 6 (final week, 2026-12-11): Pi sends no reasoning effort to NVIDIA at all
- **Source:** `pi-ai/dist/api/openai-completions.js:1233` sets
  `supportsReasoningEffort: … && !isNvidia && …`. The bundled `providers/data/nvidia.json` gives both
  `nvidia/nemotron-3.5-lightning-30b-a3b` and `nvidia/nemotron-3-ultra-550b-a55b`
  `compat.supportsReasoningEffort: false` and no `thinkingFormat`. With that compat, none of the
  effort branches (`:566-661`) adds a field to the request.
- **Live:** the smoke runs (`logs/smoke/20261211T082940Z/logs/router/decisions.jsonl`) logged every
  outgoing payload in `before_provider_request`. After `setThinkingLevel("medium")` the payload had no
  `reasoning_effort`, `reasoning`, `thinking`, `enable_thinking` or `chat_template_kwargs`, yet the
  responses still reported `reasoning_tokens`. So the models reason at the provider's default.
- **What it means:**
  - "Default effort" for configuration A, and every effort the plugin sets for NVIDIA tiers, changes
    Pi's bookkeeping only, not the request.
  - On this pool, "change effort instead of model" (BRIEF, Auto routers) is not available.
  - Design decision 2 is still kept (set and log), and the trace records
    `effort_transport.supportsReasoningEffort=false` so nobody reads `effort_set` as what the provider got.
  - Gemini sub-tasks do carry effort (google provider).

### Observation 7 (final week, 2026-12-11): Harbor's SWE-rebench task starts Pi in `/`, the repo is in `/testbed`
- **Image:** the task image `tobymao__sqlglot-4696…env-main` has `WorkingDir=/`, and the repository is at
  `/testbed` (`docker inspect`, `docker run … pwd; ls -d /testbed`).
- **Instruction:** the task instruction is the GitHub issue text only (893 chars) and never names `/testbed`.
- **Pi:** Harbor's Pi adapter runs `pi` without a working directory, so the session header says `"cwd":"/"`.
- **What happened in the tuning run** (`tuning-runs/pi-nvidia-lightning-sqlglot-4696/`, config-B-like):
  - Nemotron lightning ran `pip install sqlglot` (from PyPI, 30.40.0).
  - It debugged that copy in `/opt/conda/lib/python3.12/site-packages`.
  - It never edited `/testbed`: 0 edit or write tool calls.
  - Reward 0 after 40 turns.
- **Effect:** this handicaps A, B and Best alike. It is a property of the harness and task packaging,
  not of routing. Whether to point Pi at `/testbed` is a decision for all three configs together.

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
    same run**. **Confirmed live:** Observation 2 (R2, 2026-12-08).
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

## Possible scenario seeds (1–5 from source only; 6–8 observed)
1. Idle cache warming adds `cache_warm` cost that nobody on the dashboard expects (Pi).
2. Switching to a model with a smaller window triggers compaction right away, on the
   new model (Pi plus my plugin).
3. Pi's cache-miss explanation assumes a 5-minute TTL for every provider (Pi).
4. An effort change on a top-level-effort model loses the cache, while the same change
   on a per-message model keeps it (provider plus Pi).
5. OpenRouter's billed `cost.total` disagrees with Pi's catalog per-bucket costs (provider).

**Seeds now based on observed behaviour:**

6. *(observed, Observation 5)* A switch carries a clamped thinking level to the next model,
   so effort goes up silently (Pi).
7. *(observed, Observation 4)* The provider caches but reports `cacheWrite: 0`, so a
   switch-cost estimate sees no write premium (provider).
8. *(observed, Observation 1)* An upstream 429 on the free tier is retried on the same model,
   and failed attempts record zero usage (Pi plus provider).

## To verify (live or in docs)
- [x] A `setModel` between turns of one run reaches the next request: yes (Observation 2).
- [x] Which free OpenRouter models are live today and support tool calls: see the pre-flight
      check in `notes/pi-test-plan.md`.
- [x] Whether OpenRouter returns `cached_tokens` for the chosen free models: flint yes
      (1280), nemotron never (Observation 4).
- [x] Whether `usage.cost` is present and equals 0 for `:free` models: yes, with
      `totalFromProvider: true`.
- [ ] Cross-model thinking drop, live: not exercised, because flint emitted no thinking
      (Observation 3).
- [ ] Whether the 1280-token cache hit is block-granular, and the block size.
- [ ] Whether OpenRouter counts upstream-429 attempts against the 50/day limit.
- [ ] Check each `dist/` line number against the upstream `src/` before citing it in SOURCES.md.
