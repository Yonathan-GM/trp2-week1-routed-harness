/**
 * Policy: types, loading and validation. Every number the router uses comes from the policy file
 * (policy/routing-policy.json); nothing in the plugin hard-codes a model, price or threshold.
 * Pure except loadPolicy (reads one file).
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

export type Effort = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
export interface ModelRef { provider: string; id: string }
export interface Tier { tier: number; name: string; model: ModelRef; effort: Effort }
export interface ModelPrice {
	input: number; cache_read: number; output: number; // USD per 1M tokens
	cache_write_mult: number;
	cache_lifetime_s: number;
	cache_coverage: number; // share of the previous prompt that a warm cache actually serves (0..1)
	source: string;
}
export interface Floor { name: string; min_tier: number; paths: string[]; hold_turns: number; why: string }
export interface Policy {
	version: string;
	updated: string;
	enabled: boolean;
	engine: string;
	start_tier: number;
	off_switch: { pinned_model: ModelRef; pinned_effort: Effort };
	tiers: Tier[];
	subtasks: { model: ModelRef; effort: Effort; fallback_tier: number; tools: string[]; timeout_s: number; max_answer_chars: number };
	judge: {
		model: ModelRef; // the cheap model that answers for the llm-judge engine
		consult_every_turns: number; // consult at least this often (also on rising signals)
		min_confidence: number; // a switch the judge asks for below this confidence is ignored
		max_output_tokens: number;
		timeout_s: number;
		recent_turns: number; // how many recent turns the judge sees
		tool_output_chars: number; // per tool output, head+tail
	};
	prices: { models: Record<string, ModelPrice> };
	budget: { cost_ceiling_per_task_usd: number; latency_target_s: number; on_ceiling: "step_down" };
	floors: Floor[];
	signals: {
		test_command_pattern: string;
		test_failed_pattern: string;
		test_passed_pattern: string;
		ignore_failed_commands_pattern: string;
		edit_tools: string[];
		window_turns: number;
	};
	step_up: {
		to_tier: number;
		rules: {
			failed_commands: { min: number };
			failing_tests_repeat: { min: number };
			same_file_edits: { min: number };
			turns_without_progress: { min: number };
		};
	};
	step_down: {
		to_tier: number;
		rules: { tests_pass_after_edit: { enabled: boolean }; clean_turns: { min: number } };
		requires_payback: boolean;
	};
	no_switch: { after_failed_turn: boolean; min_dwell_turns: number; final_turns_reserved: number };
	estimator: { payback_horizon_calls: number; expected_output_window_k: number; chars_per_token: number };
	max_turns: number;
	/** sha256 of the policy file bytes, set by loadPolicy (traces record it). */
	sha256?: string;
}

export const EFFORTS: Effort[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

export function modelKey(m: ModelRef): string {
	return `${m.provider}/${m.id}`;
}

export function tierOf(policy: Policy, tier: number): Tier {
	const t = policy.tiers.find((x) => x.tier === tier);
	if (!t) throw new Error(`policy has no tier ${tier}`);
	return t;
}

/** Tier whose model matches m, or undefined (e.g. the model the engineer pinned by hand). */
export function tierForModel(policy: Policy, m: ModelRef | undefined): Tier | undefined {
	if (!m) return undefined;
	return policy.tiers.find((t) => t.model.provider === m.provider && t.model.id === m.id);
}

export function priceOf(policy: Policy, m: ModelRef): ModelPrice {
	const p = policy.prices.models[modelKey(m)];
	if (!p) throw new Error(`policy has no price for ${modelKey(m)}`);
	return p;
}

/** Returns a list of problems; empty means the policy is usable. */
export function validatePolicy(p: Policy): string[] {
	const errs: string[] = [];
	const num = (v: unknown, path: string, min = 0) => {
		if (typeof v !== "number" || !Number.isFinite(v) || v < min) errs.push(`${path} must be a number >= ${min} (got ${JSON.stringify(v)})`);
	};
	if (!/^\d+\.\d+\.\d+$/.test(String(p.version))) errs.push("version must be MAJOR.MINOR.PATCH");
	if (!Array.isArray(p.tiers) || p.tiers.length < 2) errs.push("tiers: need at least 2");
	const models = [...(p.tiers ?? []).map((t) => t.model), p.off_switch?.pinned_model, p.subtasks?.model, p.judge?.model].filter(Boolean) as ModelRef[];
	if (!p.judge?.model) errs.push("judge.model missing");
	num(p.subtasks?.timeout_s, "subtasks.timeout_s", 1);
	num(p.subtasks?.max_answer_chars, "subtasks.max_answer_chars", 100);
	const readOnly = ["read", "grep", "find", "ls"];
	for (const t of p.subtasks?.tools ?? []) if (!readOnly.includes(t)) errs.push(`subtasks.tools: "${t}" is not read-only (allowed: ${readOnly.join(", ")})`);
	num(p.judge?.consult_every_turns, "judge.consult_every_turns", 1);
	num(p.judge?.min_confidence, "judge.min_confidence");
	if (p.judge?.min_confidence > 1) errs.push("judge.min_confidence must be <= 1");
	num(p.judge?.max_output_tokens, "judge.max_output_tokens", 16);
	num(p.judge?.timeout_s, "judge.timeout_s", 1);
	num(p.judge?.recent_turns, "judge.recent_turns", 1);
	num(p.judge?.tool_output_chars, "judge.tool_output_chars", 100);
	for (const m of models) {
		const pr = p.prices?.models?.[modelKey(m)];
		if (!pr) { errs.push(`prices.models["${modelKey(m)}"] missing`); continue; }
		const at = `prices.models["${modelKey(m)}"]`;
		num(pr.input, `${at}.input`); num(pr.cache_read, `${at}.cache_read`); num(pr.output, `${at}.output`);
		num(pr.cache_write_mult, `${at}.cache_write_mult`); num(pr.cache_lifetime_s, `${at}.cache_lifetime_s`);
		num(pr.cache_coverage, `${at}.cache_coverage`);
		if (pr.cache_coverage > 1) errs.push(`${at}.cache_coverage must be <= 1`);
		if (!pr.source) errs.push(`${at}.source missing (every price needs a dated source)`);
	}
	for (const t of p.tiers ?? []) if (!EFFORTS.includes(t.effort)) errs.push(`tier ${t.tier}: bad effort ${t.effort}`);
	if (!EFFORTS.includes(p.off_switch?.pinned_effort)) errs.push("off_switch.pinned_effort invalid");
	const tierIds = new Set((p.tiers ?? []).map((t) => t.tier));
	for (const [path, t] of [["start_tier", p.start_tier], ["step_up.to_tier", p.step_up?.to_tier], ["step_down.to_tier", p.step_down?.to_tier], ["subtasks.fallback_tier", p.subtasks?.fallback_tier]] as const) {
		if (!tierIds.has(t as number)) errs.push(`${path}=${t} is not a tier`);
	}
	for (const f of p.floors ?? []) if (!tierIds.has(f.min_tier)) errs.push(`floor ${f.name}: min_tier ${f.min_tier} is not a tier`);
	for (const [k, r] of Object.entries(p.step_up?.rules ?? {})) num((r as { min: number }).min, `step_up.rules.${k}.min`, 1);
	num(p.step_down?.rules?.clean_turns?.min, "step_down.rules.clean_turns.min", 1);
	num(p.no_switch?.min_dwell_turns, "no_switch.min_dwell_turns");
	num(p.no_switch?.final_turns_reserved, "no_switch.final_turns_reserved");
	num(p.estimator?.payback_horizon_calls, "estimator.payback_horizon_calls", 1);
	num(p.estimator?.expected_output_window_k, "estimator.expected_output_window_k", 1);
	num(p.estimator?.chars_per_token, "estimator.chars_per_token", 1);
	num(p.budget?.cost_ceiling_per_task_usd, "budget.cost_ceiling_per_task_usd");
	num(p.budget?.latency_target_s, "budget.latency_target_s");
	if (p.budget?.on_ceiling !== "step_down") errs.push('budget.on_ceiling must be "step_down" (policy 1.2.0+)');
	num(p.signals?.window_turns, "signals.window_turns", 1);
	for (const k of ["test_command_pattern", "test_failed_pattern", "test_passed_pattern", "ignore_failed_commands_pattern"] as const) {
		try { new RegExp(p.signals?.[k] ?? "", "m"); } catch (e) { errs.push(`signals.${k}: ${String(e)}`); }
	}
	if (p.no_switch?.after_failed_turn !== true) errs.push("no_switch.after_failed_turn must be true (design decision 1)");
	return errs;
}

export function parsePolicy(text: string): Policy {
	const p = JSON.parse(text) as Policy;
	const errs = validatePolicy(p);
	if (errs.length) throw new Error(`invalid routing policy:\n- ${errs.join("\n- ")}`);
	p.sha256 = createHash("sha256").update(text).digest("hex");
	return p;
}

export function loadPolicy(path: string): Policy {
	return parsePolicy(readFileSync(path, "utf8"));
}
