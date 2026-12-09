# Sources for each mechanism

How to read this file:
- **Aliases** are the ones in BRIEF.md's reference list.
- **"Obs N"** is an observation in `notes/observations.md` ("Observed (live)", 2026-12-08). The raw
  log lines behind each one are in `notes/logs-excerpts/``obsN-*.md` (trimmed, checked for keys).
- **Pi source** means the Pi 1.8.0 npm packages, whose checksums are recorded in
  `notes/observations.md`. `dist/…` line numbers refer to the compiled JS in the package.
  **To verify** against the upstream `src/` before the final.
- **Prices** are from `notes/prices.md` (fetched 2026-12-08). It points to Prompt caching
  prices A (Anthropic) and Prompt caching prices B (OpenAI).
- **Hypothetical** means the mechanism is a Sim Hours catalogue fault used to model the story;
  nobody has observed it at Copperline or in my runs.

## Final scenarios (as saved in Sim Hours on world `software/copperline-routing` 0.2.1)

### 01′ `s01-fallback-below-floor`: fallback retries tagged as hand pins get past the floor gate

**Cause: my plugin.** pi-route's post-429 fallback sends its retry as an explicit pin, which the
floor gate exempts.

| Scenario | Mechanism | Source (alias) | Documented or observed | Details / excerpt location |
|---|---|---|---|---|
| 01′ | Pi fires `turn_end` for a failed provider attempt (`stopReason: "error"`) | Pi extensions; Obs 1 | **Observed** (R1: 3 failed attempts → 3 `turn_end`) | Obs 1; `notes/logs-excerpts/``obs1-upstream-429-retries.md` |
| 01′ | Pi's automatic retry is a new agent run on the selected model | Obs 1; Pi source | **Observed** (each retry fired `agent_start`) + documented in source | `pi-agent-core/dist/agent.js:309`; `notes/logs-excerpts/``obs1-upstream-429-retries.md` |
| 01′ | A `pi.setModel` in `turn_end` reaches the next request of the same run | Pi extensions; Obs 2 | **Observed** (R2: switch at 07:34:16.205, request to M2 at 16.210) | Obs 2; `notes/logs-excerpts/``obs2-setmodel-next-request.md`; `agent-session.js:521,634` |
| 01′ | Why a plugin would pin its fallback: a switch between a failed attempt and Pi's retry sends the retry to an unplanned model | Obs 1 + Obs 2 + Pi source | **Inferred** from the rows above; found and fixed in my own probe (`switch_deferred` in `docker/extensions/switch-probe.ts`) | `notes/pi-test-plan.md` (rerun note) |
| 01′ | Retry defaults: 3 retries, 2 s base, exponential | Pi docs | Documented; 2 s / 4 s **observed** (Obs 1) | `docs/settings.md:131-134` |
| 01′ | The fallback is tagged like a hand pin and bypasses a gate that holds only router traffic | Sim Hours `gate-bypassed-by-mislabelled-source` | **Hypothetical** | world 0.2.1 `floor-gate`; `interim/world/scenarios/s01-fallback-below-floor/sealed.yaml` |

### 03 `s03-throttled-subtasks-look-free`: sub-tasks fail on 429s while spend looks lower

**Cause: provider trigger + Pi behaviour, with Copperline's dispatcher as the fixable part.**
- **Trigger (provider):** OpenRouter cuts the org key's per-minute request limit.
- **Why it looks free (Pi):** failed attempts are retried on the same model and logged with zero
  usage and $0 cost (Obs 1), so Agent Spend falls.
- **Fixable part (Copperline):** the agent-ci dispatcher keeps its limiter per replica, so 4
  replicas together exceed the cut limit.

| Scenario | Mechanism | Source (alias) | Documented or observed | Details / excerpt location |
|---|---|---|---|---|
| 03 | Provider sets a per-key request limit (trigger: the limit is cut) | Gateway free-tier limits | Documented (per-key limits, OpenRouter "API limits" page). The cut itself is invented for the story | `notes/prices.md` (OpenRouter section, fetched 2026-12-08) |
| 03 | Pi retries a 429 on the same model; a failed attempt stores zero `usage` and `cost` | Obs 1; Pi docs | **Observed** | Obs 1; `notes/logs-excerpts/``obs1-upstream-429-retries.md`; `docs/settings.md:131-134` |
| 03 | 429 body through OpenRouter | Obs 1 | **Observed** on the free tier as an *upstream shared-pool* throttle (`limit_source: upstream_provider_shared_pool`, Google AI Studio), not a key cut. Paid-tier bodies assumed similar (world simplification) | `notes/logs-excerpts/``obs1-upstream-429-retries.md` |
| 03 | A client-side limiter kept per replica: replicas together exceed the key limit | Sim Hours `rate-limit-per-process` | **Hypothetical** | world 0.2.1 `ci-dispatcher`; `interim/world/scenarios/s03-throttled-subtasks-look-free/sealed.yaml` |
| 03 | Pi's warning: provider-level retries delay quota handling | Pi docs | Documented | `docs/settings.md:139` |
| 03 | Luna $0.10 / $0.50, Terra $1.00 / $5.00 per M tokens | Prompt caching prices B | Documented | `notes/prices.md` |

### 04′ `s04-meter-reads-cache-as-zero`: Agent Spend jumps fourfold

**Cause: the usage sidecar renames a field and the shipper reads it wrongly.** Sidecar r2.4
renames the cached-read field in schema v2; the usage shipper still decodes v1 and fills 0, so
the meter prices cached reads as fresh input. Not caused by the plugin, Pi or the provider.

| Scenario | Mechanism | Source (alias) | Documented or observed | Details / excerpt location |
|---|---|---|---|---|
| 04′ | Pi reports cached input as `cacheRead` (the name the sidecar adopts) | Obs 4; Pi source | **Observed** | Obs 4; `notes/logs-excerpts/``obs4-usage-cache.md` |
| 04′ | Through OpenRouter, cache reads are reported but `cacheWrite` is always 0 (a usage field that silently reads 0) | Obs 4 | **Observed** (flint: `cacheRead` 0 → 1280 → 1280, `cacheWrite` always 0) | Obs 4 table; `notes/logs-excerpts/``obs4-usage-cache.md` |
| 04′ | A reader pinned to the old schema fills a default for the renamed field | Sim Hours `renamed-field-read-as-default` | **Hypothetical** (the rename at Copperline is invented) | world 0.2.1 `usage-shipper`; `interim/world/scenarios/s04-meter-reads-cache-as-zero/sealed.yaml` |
| 04′ | Cached input priced at a fraction of the input price | Prompt caching prices B | Documented | `notes/prices.md` |

## World

| Scenario | Mechanism | Source (alias) | Documented or observed | Details / excerpt location |
|---|---|---|---|---|
| world | Idle cache warming is on by default; `cache_warm` usage entries | Pi docs | Documented | `docs/settings.md:24-26`; `docs/session-format.md:113-121` |
| world | Compaction trigger (window − 16,384) and runs on the current model | Pi docs; Pi source | Documented | `docs/compaction.md:29-47`; `agent-session.js:495-503, 2657` |
| world | Pi drops another model's thinking blocks after a switch | Pi extensions; Pi source | **Source only.** Not exercised live (Obs 3: flint emitted no thinking) | `pi-ai/dist/api/transform-messages.js:95-96` |
| world | Sub-task level built on Pi's `subagent` extension example | Pi extensions | Documented | Pi package `examples/extensions/subagent` |
| world | Jev through OpenRouter as a decision model | Pi docs; pi-jev-router | Documented | `docs/models.md:165` |
| world | Floor gate holds only router-chosen review/plan work; hand pins pass (0.2.1) | My design for 01′ | Simplification | `interim/world/world.v2-0.2.1.json` (`floor-gate`) |

## Earlier drafts

Rows for the scenarios as drafted on 2026-12-08 (`interim/notes/scenarios/`). They are not what
Sim Hours uses: 01 and 04 changed mechanism when moved onto built-in units (01′, 04′), 02 was
dropped, and 03's root cause moved to the dispatcher. Kept because the drafts cite them.

| Scenario | Mechanism | Source (alias) | Documented or observed | Details / excerpt location |
|---|---|---|---|---|
| 01 | Pi fires `turn_end` for a failed provider attempt (`stopReason: "error"`) | Pi extensions; Obs 1 | **Observed** (2026-12-08, R1: 3 failed attempts → 3 `turn_end`) | `notes/observations.md` Obs 1; `notes/logs-excerpts/obs1-upstream-429-retries.md` |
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
| 03 | Context overflow → compaction and retry, not a 429 (decoy 2) | Pi docs | Documented | `docs/compaction.md:41` |
| 03 | Luna prices $0.10 / $0.50; Sonnet read $0.10 and output $10.00 | Prompt caching prices A; Prompt caching prices B | Documented | `notes/prices.md` |
| 04 | Pi's `CACHE_TTL_MS` = 5 minutes, "Anthropic's default", used to explain misses | Pi source | Documented in source | `pi-coding-agent/dist/core/cache-stats.js:5` |
| 04 | OpenAI default cache lifetime 30 minutes; write 1.25× | Prompt caching prices B | Documented | `notes/prices.md` |
| 04 | Anthropic default cache lifetime 5 minutes; 5-minute write 1.25× | Prompt caching prices A | Documented | `notes/prices.md` |
| 04 | Through OpenRouter, a provider reports cache reads but `cacheWrite: 0`, even on the call that wrote the cache | Obs 4 | **Observed** (flint: 0 → 1280 → 1280 `cacheRead`, `cacheWrite` always 0) | Obs 4 table |
| 04 | Pi maps Anthropic `cache_creation_input_tokens` and OpenAI Responses `cache_write_tokens` to `cacheWrite` | Pi source | Documented in source | `pi-ai/dist/api/anthropic-messages.js:604-605`; `openai-responses-shared.js:521-528` |
| 04 | Pi only warms models that declare `promptCache`; OpenAI entries declare none (decoy 1) | Pi docs; Pi source | Documented | `docs/settings.md:26`; Pi catalog `openai.json` / `openrouter.json` |
| 04 | Cold moments (idle beyond the lifetime, compaction, sub-task start) are the cheap time to switch | BRIEF ("When does a switch pay?"); Prompt caching prices A | Documented | BRIEF.md |

## Still to verify (affects the world, not the mechanisms above)
- OpenRouter's fee, if any, on OpenAI models for Copperline's org.
- Whether OpenAI's 30-minute cache lifetime holds unchanged through OpenRouter.
- Whether OpenRouter passes OpenAI's `cache_write_tokens` through (scenario 04 assumes it does
  not, by analogy with Obs 4).
- Jev's price ($0.042/M input in Pi's catalog; not checked on OpenRouter).
- Whether paid-tier 429 bodies carry `limit_source` the way free-tier ones do.
- The `dist/` line numbers above, against the upstream `src/`.
