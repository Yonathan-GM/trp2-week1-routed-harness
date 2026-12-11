import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateSwitch, paysBack, expectedOutput, costPerCall, type Prices } from "../plugin/routed-pi/estimator.ts";

// BRIEF "When does a switch pay?": 60,000-token prefix on a frontier model; cache read 0.05 and cache
// write 1.25 of the base input price; switching to a model at one fifth of that price.
// Prices normalised to frontier input = 1 (token-equivalents).
const frontier: Prices = { input: 1, cache_read: 0.05, output: 5, cache_write_mult: 1.25, cache_lifetime_s: 300, cache_coverage: 1 };
const cheap: Prices = { input: 0.2, cache_read: 0.01, output: 1, cache_write_mult: 1.25, cache_lifetime_s: 300, cache_coverage: 1 };
const warm60k = { prev_prompt_tokens: 60_000, prev_output_tokens: 0, new_tool_tokens: 0, seconds_since_last_call: 10, cache_reset: false };

test("60k example: stay 3,000, switch 15,000, s 2,400, payback 5 calls", () => {
	const e = estimateSwitch(warm60k, 0, frontier, cheap);
	assert.equal(e.P, 60_000);
	assert.equal(e.warm, true);
	assert.equal(e.stay, 3_000);
	assert.equal(e.switch, 15_000);
	assert.equal(e.premium, 12_000);
	assert.equal(e.saving_per_call, 2_400); // 3,000 − 600: full per-call difference
	assert.equal(e.payback_calls, 5);
});

test("60k example: horizon 4 → no switch; horizon 6 → switch", () => {
	const e = estimateSwitch(warm60k, 0, frontier, cheap);
	assert.equal(paysBack(e, 4, 80), false);
	assert.equal(paysBack(e, 6, 80), true);
	assert.equal(paysBack(e, 6, 3), false, "turns left caps the horizon");
});

test("saving includes output and new-input cost, not only cache reads", () => {
	const s = { ...warm60k, new_tool_tokens: 2_000 };
	const E = 500;
	const e = estimateSwitch(s, E, frontier, cheap);
	const cur = costPerCall(60_000, 2_000, E, frontier);
	const nxt = costPerCall(60_000, 2_000, E, cheap);
	assert.equal(e.saving_per_call, cur - nxt);
	assert.equal(e.stay, cur);
});

test("cold cache (idle gap past lifetime): stay pays full input, premium shrinks", () => {
	const cold = estimateSwitch({ ...warm60k, seconds_since_last_call: 301 }, 0, frontier, cheap);
	assert.equal(cold.warm, false);
	assert.equal(cold.stay, 60_000);
	assert.equal(cold.premium, 15_000 - 60_000);
	assert.equal(paysBack(cold, 1, 80), true, "a cold cache is a cheap moment to switch");
});

test("compaction marks the cache reset even inside the lifetime", () => {
	const e = estimateSwitch({ ...warm60k, cache_reset: true }, 0, frontier, cheap);
	assert.equal(e.warm, false);
});

test("step-up (cheap → frontier) never 'pays back': saving is negative", () => {
	const e = estimateSwitch(warm60k, 0, cheap, frontier);
	assert.ok(e.saving_per_call < 0);
	assert.equal(e.payback_calls, null);
	assert.equal(paysBack(e, 100, 100), false);
});

test("coverage < 1: only part of the previous prompt is served from cache", () => {
	const e = estimateSwitch(warm60k, 0, { ...frontier, cache_coverage: 0.79 }, cheap);
	assert.equal(e.P_cached, 60_000 * 0.79);
	assert.equal(Math.round(e.stay), Math.round(60_000 * 0.79 * 0.05 + 60_000 * 0.21 * 1));
});

test("expected output = median of the last k calls", () => {
	assert.equal(expectedOutput([100, 900, 200, 300, 400], 3), 300);
	assert.equal(expectedOutput([], 5), 0);
});
