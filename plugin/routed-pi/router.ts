/**
 * Router core: turns an engine's answer into a decision. Pure. Order (POLICY.md "How a decision is made"):
 *   1. last turn failed (error/aborted)  → stay              (design decision 1; nothing overrides it)
 *   2. floor                             → tier = max(engine tier, floor)
 *   3. same tier                         → stay
 *   4. floor-raised                      → switch (skips 5–6)
 *   5. min_dwell_turns since last switch → stay
 *   6. final_turns_reserved              → stay
 *   7. step-down without payback         → stay   (estimator)
 *   8. step-up over the cost ceiling     → stay   (estimator)
 *   9. otherwise                         → switch
 * Every decision carries a stay/switch estimate (against the target tier, or the other tier when staying).
 */
import type { EngineAnswer } from "./engine.ts";
import { estimateSwitch, expectedOutput, paysBack, costPerCall, type Estimate, type PrefixState } from "./estimator.ts";
import { applyFloor } from "./floors.ts";
import { priceOf, tierOf, type Effort, type Policy } from "./policy.ts";
import type { Features } from "./signals.ts";

export interface RouteContext {
	nowMs: number;
	turnsLeft: number; // max_turns − completed turns
	spentUsd: number; // list-price cost of the calls so far
}

export interface Decision {
	from_tier: number;
	to_tier: number;
	switch: boolean;
	effort: Effort; // effort to set (always set explicitly after a switch: design decision 2)
	engine_tier: number;
	engine_rule: string;
	engine_reason: string;
	floor: string | null;
	gate: string; // the rule that decided the outcome
	estimate: Estimate & { against_tier: number; usd: { stay: number; switch: number; premium: number; saving_per_call: number } };
	projected_task_usd: number | null;
}

export function prefixState(f: Features, policy: Policy, nowMs: number): PrefixState {
	const last = f.calls[f.calls.length - 1];
	return {
		prev_prompt_tokens: last ? last.input + last.cacheRead + last.cacheWrite : 0,
		prev_output_tokens: last ? last.output : 0,
		new_tool_tokens: Math.round(f.pending_tool_chars / policy.estimator.chars_per_token),
		seconds_since_last_call: last ? (nowMs - last.endedAtMs) / 1000 : Number.POSITIVE_INFINITY,
		cache_reset: f.cache_cold,
	};
}

export function estimateFor(f: Features, policy: Policy, nowMs: number, toTier: number) {
	const cur = priceOf(policy, tierOf(policy, f.tier).model);
	const next = priceOf(policy, tierOf(policy, toTier).model);
	const E = expectedOutput(f.calls.map((c) => c.output), policy.estimator.expected_output_window_k);
	const e = estimateSwitch(prefixState(f, policy, nowMs), E, cur, next);
	const usd = (x: number) => x / 1e6;
	return { ...e, against_tier: toTier, usd: { stay: usd(e.stay), switch: usd(e.switch), premium: usd(e.premium), saving_per_call: usd(e.saving_per_call) } };
}

export function route(f: Features, a: EngineAnswer, policy: Policy, ctx: RouteContext): Decision {
	const other = policy.tiers.find((t) => t.tier !== f.tier)?.tier ?? f.tier;
	const base = (to: number, sw: boolean, gate: string, floor: string | null, est: Decision["estimate"], projected: number | null = null): Decision => ({
		from_tier: f.tier, to_tier: sw ? to : f.tier, switch: sw,
		effort: a.effort && sw ? a.effort : tierOf(policy, sw ? to : f.tier).effort,
		engine_tier: a.tier, engine_rule: a.rule, engine_reason: a.reason,
		floor, gate, estimate: est, projected_task_usd: projected,
	});

	// 1. design decision 1: never switch after a failed (error/aborted) turn
	if (f.failed_turn && policy.no_switch.after_failed_turn) {
		return base(f.tier, false, "no_switch.after_failed_turn", null, estimateFor(f, policy, ctx.nowMs, a.tier !== f.tier ? a.tier : other));
	}
	// 2. floors apply after the engine
	const { tier: target, raisedBy } = applyFloor(a.tier, f.floor_hold);
	// 3. nothing to do
	if (target === f.tier) return base(f.tier, false, a.rule, raisedBy, estimateFor(f, policy, ctx.nowMs, other));
	const est = estimateFor(f, policy, ctx.nowMs, target);
	// 4. a floor is a must
	if (raisedBy) return base(target, true, `floor.${raisedBy}`, raisedBy, est);
	// 5–6. hysteresis and end-of-budget
	const hasSwitched = f.turn > f.turns_since_switch; // turns_since_switch counts from the start until the first switch
	if (hasSwitched && f.turns_since_switch < policy.no_switch.min_dwell_turns) {
		return base(target, false, "no_switch.min_dwell_turns", null, est);
	}
	if (ctx.turnsLeft <= policy.no_switch.final_turns_reserved) return base(target, false, "no_switch.final_turns_reserved", null, est);
	// 7. step-down must pay back
	if (target < f.tier && policy.step_down.requires_payback && !paysBack(est, policy.estimator.payback_horizon_calls, ctx.turnsLeft)) {
		return base(target, false, "no_switch.no_payback", null, est);
	}
	// 8. step-up must stay under the task's cost ceiling
	let projected: number | null = null;
	if (target > f.tier) {
		const next = priceOf(policy, tierOf(policy, target).model);
		const steady = costPerCall(est.P * next.cache_coverage, est.P * (1 - next.cache_coverage), est.expected_output, next);
		projected = ctx.spentUsd + (est.switch + steady * Math.min(policy.estimator.payback_horizon_calls, Math.max(0, ctx.turnsLeft - 1))) / 1e6;
		if (projected > policy.budget.cost_ceiling_per_task_usd) return base(target, false, "no_switch.cost_ceiling", null, est, projected);
	}
	return base(target, true, a.rule, null, est, projected);
}
