/**
 * Switch-cost estimator (design decision 3). Pure, unit-agnostic: costs are tokens × price, with
 * prices taken from the policy (USD per 1M tokens) — divide by 1e6 for USD. Nothing here reads
 * Pi's CACHE_TTL_MS or Pi's built-in cost table.
 *
 * For the next call, prefix P = the previous prompt + its output + new tool-result tokens.
 *   warm      = cache not reset and (now − last call end) < cache_lifetime_s of the current model
 *   P_cached  = previous prompt × cache_coverage (if warm, else 0);  P_new = P − P_cached
 *   cost_per_call(m) = P_cached·cache_read_m + P_new·input_m + E·output_m   (E = expected output)
 *   stay      = cost_per_call(cur) if warm, else P·input_cur + E·output_cur
 *   switch    = P·input_new·cache_write_mult_new + E·output_new           (new model: cold cache)
 *   s         = cost_per_call(cur) − cost_per_call(new)   (steady-state saving per later call)
 *   payback   = (switch − stay) / s calls
 */
export interface Prices { input: number; cache_read: number; output: number; cache_write_mult: number; cache_lifetime_s: number; cache_coverage: number }

export interface PrefixState {
	prev_prompt_tokens: number; // input + cacheRead + cacheWrite of the previous call
	prev_output_tokens: number;
	new_tool_tokens: number; // tool results appended since
	seconds_since_last_call: number;
	cache_reset: boolean; // compaction / start of session or sub-task
}

export interface Estimate {
	P: number; P_cached: number; P_new: number;
	expected_output: number;
	warm: boolean;
	stay: number;
	switch: number;
	premium: number; // switch − stay (cost of the switch call above staying)
	saving_per_call: number; // s
	payback_calls: number | null; // premium / s, null when s <= 0
}

export function median(xs: number[]): number {
	if (xs.length === 0) return 0;
	const a = [...xs].sort((x, y) => x - y);
	const m = Math.floor(a.length / 2);
	return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Median output tokens of the last k calls (0 if none yet). */
export function expectedOutput(outputs: number[], k: number): number {
	return median(outputs.slice(-k));
}

export function costPerCall(P_cached: number, P_new: number, E: number, p: Prices): number {
	return P_cached * p.cache_read + P_new * p.input + E * p.output;
}

export function estimateSwitch(s: PrefixState, E: number, cur: Prices, next: Prices): Estimate {
	const P = s.prev_prompt_tokens + s.prev_output_tokens + s.new_tool_tokens;
	const warm = !s.cache_reset && s.prev_prompt_tokens > 0 && s.seconds_since_last_call < cur.cache_lifetime_s;
	const P_cached = warm ? Math.min(P, s.prev_prompt_tokens * cur.cache_coverage) : 0;
	const P_new = P - P_cached;
	const stay = warm ? costPerCall(P_cached, P_new, E, cur) : P * cur.input + E * cur.output;
	const sw = P * next.input * next.cache_write_mult + E * next.output;
	// Steady state after the switch: the new model's cache is warm with the same coverage.
	const steadyCached = Math.min(P, s.prev_prompt_tokens * cur.cache_coverage);
	const steadyNew = P - steadyCached;
	const steadyCachedNext = Math.min(P, s.prev_prompt_tokens * next.cache_coverage);
	const saving = costPerCall(steadyCached, steadyNew, E, cur) - costPerCall(steadyCachedNext, P - steadyCachedNext, E, next);
	const premium = sw - stay;
	return {
		P, P_cached, P_new, expected_output: E, warm, stay, switch: sw, premium,
		saving_per_call: saving,
		payback_calls: saving > 0 ? Math.max(0, premium) / saving : null,
	};
}

/** Step-down gate: switch only if it pays back within min(horizon, turns_left) later calls. */
export function paysBack(e: Estimate, horizonCalls: number, turnsLeft: number): boolean {
	if (e.saving_per_call <= 0) return false;
	if (e.premium <= 0) return true;
	return e.premium < e.saving_per_call * Math.max(0, Math.min(horizonCalls, turnsLeft));
}
