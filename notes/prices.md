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

## To verify
- Whether Pi's Anthropic provider sends effort top-level (breaks the cache) or as a per-message system item.
- Whether Pi's OpenAI provider uses the Responses API and lets me set `prompt_cache_options.ttl`.
- Whether Pi reports `cache_write_tokens` for OpenAI in its usage events.
- Real tokens and calls per SWE-rebench task in Pi (needed for the budget; my estimates are guesses).
