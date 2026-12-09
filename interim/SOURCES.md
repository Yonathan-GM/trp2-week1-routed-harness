# Sources for each mechanism

How to read this table:
- **Aliases** are the ones in BRIEF.md's reference list.
- **"Obs N"** is an observation in `notes/observations.md` ("Observed (live)"), with the date
  and log excerpts.
- **Pi source** means the Pi 1.8.0 npm packages, whose checksums are recorded in
  `notes/observations.md`. `dist/…` line numbers refer to the compiled JS in the package.
  **To verify** against the upstream `src/` before the final.
- **Prices** are from `notes/prices.md` (fetched 2026-12-08). It points to Prompt caching
  prices A (Anthropic) and Prompt caching prices B (OpenAI).

| Scenario | Mechanism | Source (alias) | Documented or observed | Details / excerpt location |
|---|---|---|---|---|
| 01 | Pi fires `turn_end` for a failed provider attempt (`stopReason: "error"`) | Pi extensions; Obs 1 | **Observed** (2026-12-08, R1: 3 failed attempts → 3 `turn_end`) | `notes/observations.md` Obs 1; `logs/runs/R1/events.jsonl` (not committed) |
| 01 | Pi's automatic retry is a new agent run on the selected model | Obs 1; Pi source | **Observed** (each retry fired `agent_start`) + documented in source | `pi-agent-core/dist/agent.js:309` (`createLoopConfig` reads `state.model`) |
| 01 | A `pi.setModel` in `turn_end` reaches the next request of the same run | Pi extensions; Obs 2 | **Observed** (R2: switch at 07:34:16.205, request to M2 at 16.210) | Obs 2; `agent-session.js:521,634` |
| 01 | A switch landing between a failed attempt and its retry sends the retry to the new model | Obs 1 + Obs 2 + Pi source | **Inferred** from the three rows above. We found this risk in our own probe and fixed it before it fired (`switch_deferred` in `docker/extensions/switch-probe.ts`). Not observed end to end | `notes/pi-test-plan.md` (rerun note) |
| 01 | Retry defaults: 3 retries, 2 s base, exponential | Pi docs | Documented; 2 s / 4 s **observed** (Obs 1) | `docs/settings.md:131-134` |
| 01 | Cold write on Sonnet 5.5 at $2.50/M; Terra cache read $0.05/M | Prompt caching prices A; Prompt caching prices B | Documented | `notes/prices.md` |
| 01 | Off switch pins config A (Opus 5.5): cold write at $5.00/M | Prompt caching prices A | Documented | `notes/prices.md` |
| 01 | Injected text can move a hosted engine (decoy) | Jev injection report 2026 | Documented (vendor-reported) | BRIEF.md references |
| 02 | Sonnet 5.5 hides `off` and `minimal`; Terra supports `off` (`none`) | Pi source (catalog) | Documented in Pi's catalog | `pi-ai/dist/providers/data/anthropic.json`, `openrouter.json` (`thinkingLevelMap`) |
| 02 | A hidden level is clamped upward (`off` → next supported) | Pi source; Pi docs | Documented; **observed** (Obs 5: `off` → `minimal` on flint) | `pi-ai/dist/models.js:716-745`; `docs/models-configuration.md:37` |
| 02 | On `setModel`, the level = per-model setting → global default → current level | Pi source; Obs 5 | **Observed** (Obs 5: `minimal` carried to nemotron, which supports `off`; 31 reasoning tokens) | `pi-coding-agent/dist/core/agent-session.js:2298-2309` |
| 02 | `defaultThinkingLevel` is also the startup level (unsafe move) | Pi docs | Documented | `docs/settings.md:15` |
| 02 | Terra output price $5.00/M | Prompt caching prices B | Documented | `notes/prices.md` |
| 03 | An upstream 429 through OpenRouter, with `limit_source: upstream_provider_shared_pool` and `is_byok` | Gateway free-tier limits; Obs 1 | **Observed** on the free tier (provider Google AI Studio). The paid-tier body form is assumed the same (world simplification) | Obs 1 excerpt |
| 03 | Pi retries on the same model; a failed attempt stores zero `usage` and `cost` | Obs 1; Pi docs | **Observed** | Obs 1; `docs/settings.md:131-134` |
| 03 | Pi's warning: provider-level retries delay quota handling (unsafe move) | Pi docs | Documented | `docs/settings.md:139` |
| 03 | Key-level free-tier limits (decoy: Copperline's own key limit) | Gateway free-tier limits | Documented | `notes/prices.md` (OpenRouter section) |
| 01′ (v0.2.0) | pi-route sends its post-429 fallback as an explicit pin, which the floor gate exempts | Obs 1 + Obs 2 (a switch fired on a failed turn and Pi's retry went to the new model) | Trigger **observed** in our probe; the floor-bypassing fallback is **hypothetical** | `notes/observations.md` Obs 1, Obs 2 |
| 04′ (v0.2.0) | Usage sidecar renames the cached-read field; the shipper's reader fills 0 and the meter prices cached reads as fresh input | Obs 4 (Pi/OpenRouter report `cacheRead`; a missing usage field read as 0) | Rename is **hypothetical**; the field naming is **observed** | `notes/observations.md` Obs 4 |
| 03 (v0.2.0) | Trigger: provider lowers the org key's per-minute request limit; root cause: a client-side limiter kept per replica, so replicas together exceed the key limit | OpenRouter API limits (`notes/prices.md`, fetched 2026-12-08); my Obs 1 was an upstream shared-pool throttle, not a key cut | Documented (per-key limits); the per-replica limiter is **hypothetical** (Sim Hours catalogue mechanism `rate-limit-per-process`) | `notes/prices.md`; `notes/observations.md` Obs 1 |
| 03 | Context overflow → compaction and retry, not a 429 (decoy 2) | Pi docs | Documented | `docs/compaction.md:41` |
| 03 | Luna prices $0.10 / $0.50; Sonnet read $0.10 and output $10.00 | Prompt caching prices A; Prompt caching prices B | Documented | `notes/prices.md` |
| 04 | Pi's `CACHE_TTL_MS` = 5 minutes, "Anthropic's default", used to explain misses | Pi source | Documented in source | `pi-coding-agent/dist/core/cache-stats.js:5` |
| 04 | OpenAI default cache lifetime 30 minutes; write 1.25× | Prompt caching prices B | Documented | `notes/prices.md` |
| 04 | Anthropic default cache lifetime 5 minutes; 5-minute write 1.25× | Prompt caching prices A | Documented | `notes/prices.md` |
| 04 | Through OpenRouter, a provider reports cache reads but `cacheWrite: 0`, even on the call that wrote the cache | Obs 4 | **Observed** (flint: 0 → 1280 → 1280 `cacheRead`, `cacheWrite` always 0) | Obs 4 table |
| 04 | Pi maps Anthropic `cache_creation_input_tokens` and OpenAI Responses `cache_write_tokens` to `cacheWrite` | Pi source | Documented in source | `pi-ai/dist/api/anthropic-messages.js:604-605`; `openai-responses-shared.js:521-528` |
| 04 | Pi only warms models that declare `promptCache`; OpenAI entries declare none (decoy 1) | Pi docs; Pi source | Documented | `docs/settings.md:26`; Pi catalog `openai.json` / `openrouter.json` |
| 04 | Cold moments (idle beyond the lifetime, compaction, sub-task start) are the cheap time to switch | BRIEF ("When does a switch pay?"); Prompt caching prices A | Documented | BRIEF.md |
| world | Idle cache warming is on by default; `cache_warm` usage entries | Pi docs | Documented | `docs/settings.md:24-26`; `docs/session-format.md:113-121` |
| world | Compaction trigger (window − 16,384) and runs on the current model | Pi docs; Pi source | Documented | `docs/compaction.md:29-47`; `agent-session.js:495-503, 2657` |
| world | Pi drops another model's thinking blocks after a switch | Pi extensions; Pi source | **Source only.** Not exercised live (Obs 3: flint emitted no thinking) | `pi-ai/dist/api/transform-messages.js:95-96` |
| world | Sub-task level built on Pi's `subagent` extension example | Pi extensions | Documented | Pi package `examples/extensions/subagent` |
| world | Jev through OpenRouter as a decision model | Pi docs; pi-jev-router | Documented | `docs/models.md:165` |

## Still to verify (affects the world, not the mechanisms above)
- OpenRouter's fee, if any, on OpenAI models for Copperline's org.
- Whether OpenAI's 30-minute cache lifetime holds unchanged through OpenRouter.
- Whether OpenRouter passes OpenAI's `cache_write_tokens` through (scenario 04 assumes it does
  not, by analogy with Obs 4).
- Jev's price ($0.042/M input in Pi's catalog; not checked on OpenRouter).
- Whether paid-tier 429 bodies carry `limit_source` the way free-tier ones do.
- The `dist/` line numbers above, against the upstream `src/`.
