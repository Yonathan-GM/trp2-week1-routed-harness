# Provider prices and cache behaviour (checked on: 2026-12-08)

All prices are USD per million tokens, standard (non-batch) tier, global routing.
Re-check before the final run: these ratios change (BRIEF.md says the same).

## Anthropic — source: https://platform.claude.com/docs/en/about-claude/pricing (fetched 2026-12-08)
Cache rules: https://platform.claude.com/docs/en/build-with-claude/prompt-caching (fetched 2026-12-08)

| Model | Input | Output | Cache read | 5m write | 1h write | Lifetime | Min cacheable |
|---|---|---|---|---|---|---|---|
| claude-opus-5-5 | 4.00 | 20.00 | 0.20 (0.05x) | 5.00 (1.25x) | 8.00 (2x) | 5 min default, 1 h optional; a read refreshes it | 512 |
| claude-sonnet-5-5 | 2.00 | 10.00 | 0.10 (0.05x) | 2.50 | 4.00 | same | 512 |
| claude-haiku-5-5 (prompt ≤100K) | 0.10 | 0.50 | 0.01 (0.1x) | 0.125 | 0.20 | same | 512 |
| claude-haiku-5-5 (prompt >100K) | 0.50 | 2.50 | 0.05 | 0.625 | 1.00 | same | 512 |
| claude-fable-5-2 | 8.00 | 40.00 | 0.20 (0.025x) | 10.00 | 16.00 | same | 512 |

Notes (quoted or summarised from the pages above):
- Haiku 5.5: "a request over the threshold pays the higher prices even when part of its prompt
  is a cache hit". Prompt length counts cache reads and writes. The price jumps 5x at 100K.
- Effort: "Changing the `output_config.effort` value can invalidate message blocks, and on some
  models tool and system caches too." An effort change carried in a mid-conversation
  `role: "system"` message (per-message effort) "leaves the cached prefix intact".
- Thinking config is rendered into the prompt; changing it "always invalidates message blocks".
- No free tier: "The Claude API has no free tier or self-serve trial". Minimum credit purchase is $5.
- Claude 4.7+ tokenizer produces ~30% more tokens for the same text than older models.

## OpenAI — sources (fetched 2026-12-08):
- Prices: https://developers.openai.com/api/docs/pricing
- Caching: https://developers.openai.com/api/docs/guides/prompt-caching

| Model | Input | Cached input | Output | Cache write | Lifetime |
|---|---|---|---|---|---|
| gpt-6.1-terra | 1.00 | 0.05 (0.05x) | 5.00 | 1.25x (30 min TTL), 2.5x (12 h TTL) | 30 min default, 12 h optional (`prompt_cache_options.ttl`) |
| gpt-6.2-sol | 2.00 | 0.10 | 10.00 | as above | as above |
| gpt-6-luna | 0.10 | 0.01 | 0.50 | as above | as above |
| gpt-6.2-astra | 8.00 | 0.40 | 40.00 | as above | as above |

Notes:
- Caching is automatic. Minimum prompt is 1,024 tokens on GPT-5.6 and later.
- Caching is per model: a different model "can use different weights and caching behavior".
- Changing `reasoning.effort` "can break prefix reuse". A `configuration_update` input item changes
  effort and keeps the prefix cacheable.
- Usage fields: `input_tokens_details.cached_tokens`, `input_tokens_details.cache_write_tokens`,
  `cache_write_tokens_details.{ttl_30m_tokens, ttl_12h_tokens}`.
- Prices shown are for the ≤272K-token context tier.

## OpenRouter free tier — https://openrouter.ai/docs/api-reference/limits (fetched 2026-12-08)
- `:free` models: 20 req/min. 50 req/day with under $10 of credits ever purchased, 1000 req/day with $10 or more.

- Re-checked 2026-12-11: unchanged.

## OpenRouter Nemotron list prices — `GET https://openrouter.ai/api/v1/models` (fetched 2026-12-11 06:53 UTC)
$/M tokens, input / cache read / output (`:free` variants are 0 / 0 / 0):
| Model | Input | Cache read | Output |
|---|---|---|---|
| nvidia/nemotron-3.5-lightning | 0.025 | 0.005 | 0.10 |
| nvidia/nemotron-3.5-super-vl | 0.15 | 0.02 | 0.47 |
| nvidia/nemotron-3-ultra-550b-a55b | 0.30 | 0.06 | 1.20 |
Cache write price and lifetime: not given by the models API.
NVIDIA free API (the route we actually use), own observation 2026-12-11: cache still served after 600 s gaps (lower
bound); coverage 79% (lightning), 54% (ultra) of an 8,061-token repeat; no cache-write field reported
(notes/harbor-plan.md, logs/probes/nvidia-cache-lifetime-2026-12-11.jsonl).

## Google Gemini API — https://aistudio.google.com/docs/pricing (fetched 2026-12-11; ai.google.dev redirects here)
$/M tokens, paid tier. Free-tier availability is per model (see notes/harbor-plan.md).
| Model | Input | Cached input | Output | Free tier |
|---|---|---|---|---|
| gemini-4-hydrogen | 1.50 | 0.075 | 7.50 | yes (incl. caching) |
| gemini-3.8-flash | 0.75 (1.50 from 2027-01-01) | 0.075 (0.15) | 3.75 (7.50) | yes (incl. caching) |
| gemini-4-neon | 3.00 | 0.15 | 15.00 | no |
| gemini-4-carbon | 4.00 | 0.20 | 20.00 | no |
| gemini-3.5-flash-lite | 0.30 | 0.03 (+ $1.00/M tokens/hour storage) | 2.50 (incl. thinking) | yes, but caching "Not available" on free tier |

gemini-3.5-flash-lite row verified verbatim 2026-12-11 (Standard tab, https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite
and https://aistudio.google.com/docs/models/gemini-3.5-flash-lite). Free tier: input/output "Free of charge",
context caching "Not available", used to improve products "Yes".
Caching docs (https://aistudio.google.com/docs/caching, 2026-12-11): implicit caching "enabled by default on all Gemini
2.5 and newer models", but 3.5 Flash-Lite is not in the implicit-caching table. Minimum 4,096 input tokens on Gemini 3/4;
"best-effort time to live (TTL) of up to 24 hours"; "offers no guaranteed retention window". Cached count field:
`usageMetadata.cachedContentTokenCount`. → For the policy: flash-lite is used only for sub-tasks (cold start), so its
cache lifetime does not enter a switch estimate; treat cache read as unavailable on free tier.
Cache storage price, cache write premium and implicit-cache lifetime: not captured (the page was truncated on
fetch). → to verify before the estimator uses Gemini.

## To verify
- Whether Pi's Anthropic provider sends effort top-level (breaks the cache) or as a per-message system item.
- Whether Pi's OpenAI provider uses the Responses API and lets me set `prompt_cache_options.ttl`.
- Whether Pi reports `cache_write_tokens` for OpenAI in its usage events.
- Real tokens and calls per SWE-rebench task in Pi (needed for the budget; my estimates are guesses).
