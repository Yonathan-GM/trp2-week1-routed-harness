/**
 * End-of-task receipt and /route explanations. Pure: built only from the decision records the
 * plugin wrote, priced with the policy's list prices.
 */
import { modelKey, priceOf, tierOf, type Policy } from "./policy.ts";
import { median } from "./estimator.ts";

export interface CallRecord {
	event: "decision";
	call: number;
	model_served: string | null; // provider/id that answered
	tier: number | null;
	effort_set: string | null;
	effort_sent: unknown;
	switch: boolean;
	gate: string;
	engine_rule: string;
	engine_reason: string;
	floor: string | null;
	estimate: { against_tier: number; usd: { stay: number; switch: number; premium: number; saving_per_call: number }; payback_calls: number | null; warm: boolean } | null;
	usage: { input: number; cacheRead: number; cacheWrite: number; output: number } | null;
	stop_reason: string | null;
	latency_s: number | null;
}

const M = 1e6;

export function priceUsage(policy: Policy, model: string, u: CallRecord["usage"]) {
	const p = policy.prices.models[model];
	if (!p || !u) return { uncached: 0, cached: 0, output: 0, total: 0, priced: !!p };
	const uncached = ((u.input + u.cacheWrite * p.cache_write_mult) * p.input) / M;
	const cached = (u.cacheRead * p.cache_read) / M;
	const output = (u.output * p.output) / M;
	return { uncached, cached, output, total: uncached + cached + output, priced: true };
}

export interface OverheadCall { model: string; usage: CallRecord["usage"]; latency_ms: number }

export function buildReceipt(policy: Policy, calls: CallRecord[], n429: number, overhead: OverheadCall[] = [], subtaskCalls: OverheadCall[] = []) {
	const byModel: Record<string, { calls: number; input: number; cacheRead: number; cacheWrite: number; output: number; usd: number }> = {};
	const usd = { uncached_input: 0, cached_input: 0, output: 0, total: 0 };
	let input = 0, cacheRead = 0, cacheWrite = 0, output = 0;
	const A = modelKey(policy.off_switch.pinned_model);
	let pinnedA = 0;
	const lat: number[] = [];
	for (const c of calls) {
		if (!c.usage || !c.model_served) continue;
		const m = (byModel[c.model_served] ??= { calls: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, usd: 0 });
		const pr = priceUsage(policy, c.model_served, c.usage);
		m.calls += 1; m.input += c.usage.input; m.cacheRead += c.usage.cacheRead; m.cacheWrite += c.usage.cacheWrite; m.output += c.usage.output; m.usd += pr.total;
		usd.uncached_input += pr.uncached; usd.cached_input += pr.cached; usd.output += pr.output; usd.total += pr.total;
		input += c.usage.input; cacheRead += c.usage.cacheRead; cacheWrite += c.usage.cacheWrite; output += c.usage.output;
		pinnedA += priceUsage(policy, A, c.usage).total;
		if (c.latency_s != null) lat.push(c.latency_s);
	}
	// Routing overhead: the judge's own model calls (llm-judge engine). Priced the same way, kept apart.
	const ov = { calls: overhead.length, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, usd: 0 };
	for (const o of overhead) {
		ov.input += o.usage.input; ov.cacheRead += o.usage.cacheRead; ov.cacheWrite += o.usage.cacheWrite; ov.output += o.usage.output;
		ov.usd += priceUsage(policy, o.model, o.usage).total;
	}
	// Second routing level: the sub-task children's model calls (summed per child attempt).
	const sub: { attempts: number; by_model: Record<string, { attempts: number; input: number; cacheRead: number; cacheWrite: number; output: number; usd: number }>; usd: number } = { attempts: 0, by_model: {}, usd: 0 };
	for (const s of subtaskCalls) {
		const m = (sub.by_model[s.model] ??= { attempts: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, usd: 0 });
		const pr = priceUsage(policy, s.model, s.usage).total;
		m.attempts += 1; m.input += s.usage.input; m.cacheRead += s.usage.cacheRead; m.cacheWrite += s.usage.cacheWrite; m.output += s.usage.output; m.usd += pr;
		sub.attempts += 1; sub.usd += pr;
	}
	const prompt = input + cacheRead + cacheWrite;
	const medLat = lat.length ? median(lat) : null;
	return {
		policy_version: policy.version,
		calls: calls.filter((c) => c.usage).length,
		switches: calls.filter((c) => c.switch).length,
		model_mix: byModel,
		tokens: { uncached_input: input, cached_input: cacheRead, cache_write: cacheWrite, output },
		cache_hit_rate: prompt ? cacheRead / prompt : null,
		cost_usd_list_price: usd,
		routing_overhead: ov,
		subtasks: sub,
		budget_gate: {
			ceiling_usd: policy.budget.cost_ceiling_per_task_usd,
			fired: calls.some((c: any) => c.budget?.gate),
			first_fired_at_call: (calls.find((c: any) => c.budget?.gate) as any)?.call ?? null,
			step_downs: calls.filter((c: any) => c.budget?.gate === "budget.step_down" && c.switch).length,
			calls_held_cheap: calls.filter((c: any) => c.budget?.gate === "budget.ceiling_reached").length,
			overridden_by_floor: calls.filter((c: any) => c.budget?.gate === "budget_gate_overridden_by_floor").length,
		},
		total_cost_incl_overhead_usd: usd.total + ov.usd + sub.usd,
		estimated_cost_if_pinned_to_A_usd: pinnedA,
		estimate_note: `ESTIMATE: the same calls with the same token counts repriced at ${A} list prices. It assumes this run's trajectory: a run pinned to A makes different calls and can carry a larger context (tuning task: estimate \$0.082, measured A \$0.135; CLAIMS.md). Not evidence of savings.`,
		median_latency_s: medLat,
		latency_target_s: policy.budget.latency_target_s,
		latency_target_met: medLat == null ? null : medLat <= policy.budget.latency_target_s,
		cost_ceiling_usd: policy.budget.cost_ceiling_per_task_usd,
		rate_limited_responses_429: n429,
		price_note: "List prices from the policy file; we paid $0 on free tiers.",
	};
}

export function receiptMarkdown(r: ReturnType<typeof buildReceipt>): string {
	const f = (x: number) => `$${x.toFixed(5)}`;
	const mix = Object.entries(r.model_mix).map(([m, v]) => `| ${m} | ${v.calls} | ${v.input} | ${v.cacheRead} | ${v.output} | ${f(v.usd)} |`).join("\n");
	return [
		`# routed-pi receipt (policy ${r.policy_version})`,
		"",
		`Calls: ${r.calls} · switches: ${r.switches} · cache hit rate: ${r.cache_hit_rate == null ? "n/a" : (100 * r.cache_hit_rate).toFixed(1) + "%"} · 429s: ${r.rate_limited_responses_429}`,
		"",
		"| model | calls | uncached in | cached in | out | list-price cost |",
		"|---|---|---|---|---|---|",
		mix,
		"",
		`Cost at list prices: ${f(r.cost_usd_list_price.total)} = uncached input ${f(r.cost_usd_list_price.uncached_input)} + cached input ${f(r.cost_usd_list_price.cached_input)} + output ${f(r.cost_usd_list_price.output)} (ceiling ${f(r.cost_ceiling_usd)}).`,
		...(r.routing_overhead.calls ? [`Routing overhead (judge calls): ${r.routing_overhead.calls} calls, ${f(r.routing_overhead.usd)}.`] : []),
		...(r.subtasks.attempts ? [`Sub-tasks: ${r.subtasks.attempts} child runs, ${f(r.subtasks.usd)} (${Object.entries(r.subtasks.by_model).map(([m, v]) => `${m} ×${v.attempts}`).join(", ")}).`] : []),
		...(r.routing_overhead.calls || r.subtasks.attempts ? [`Total including judge and sub-tasks: ${f(r.total_cost_incl_overhead_usd)}.`] : []),
		r.budget_gate.fired
			? `Budget gate FIRED at call ${r.budget_gate.first_fired_at_call} (spend reached the ${f(r.budget_gate.ceiling_usd)} ceiling): ${r.budget_gate.step_downs} forced step-down(s), ${r.budget_gate.calls_held_cheap} call(s) held on the cheap tier, ${r.budget_gate.overridden_by_floor} overridden by a floor.`
			: `Budget gate did not fire (ceiling ${f(r.budget_gate.ceiling_usd)}).`,
		`**Estimate**, cost if pinned to configuration A's model: ${f(r.estimated_cost_if_pinned_to_A_usd)}. ${r.estimate_note}`,
		`Median latency per call: ${r.median_latency_s == null ? "n/a" : r.median_latency_s.toFixed(2) + " s"} (target ${r.latency_target_s} s${r.latency_target_met == null ? "" : r.latency_target_met ? ", met" : ", NOT met"}).`,
		r.price_note,
		"",
	].join("\n");
}

/** /route: the last n decisions in plain words. */
export function explainDecisions(policy: Policy, calls: CallRecord[], n: number): string {
	const name = (tier: number | null) => (tier == null ? "?" : `${tierOf(policy, tier).name} (${tierOf(policy, tier).model.id.split("/").pop()})`);
	const f = (x: number) => `$${x.toFixed(6)}`;
	const lines = calls.slice(-n).map((c) => {
		const what = c.switch ? `switched to ${name(c.tier)}` : `stayed on ${name(c.tier)}`;
		const why = c.floor ? `a floor (${c.floor}) requires at least that tier` : c.gate.startsWith("no_switch.") ? `the engine asked for a change (${c.engine_reason}) but rule ${c.gate} kept it` : c.engine_reason;
		const est = c.estimate ? ` Estimate for this call: staying ${f(c.estimate.usd.stay)}, switching to ${name(c.estimate.against_tier)} ${f(c.estimate.usd.switch)}${c.estimate.payback_calls != null ? `, pays back after ${c.estimate.payback_calls.toFixed(1)} calls` : ""} (cache ${c.estimate.warm ? "warm" : "cold"}).` : "";
		return `Call ${c.call}: ${what} at ${c.effort_set ?? "?"} effort, because ${why}.${est}`;
	});
	return lines.length ? lines.join("\n") : "No routing decisions yet.";
}

export { priceOf };
