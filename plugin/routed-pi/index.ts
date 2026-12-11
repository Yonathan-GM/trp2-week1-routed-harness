/**
 * routed-pi: a Pi 1.8.0 extension that routes each LLM call to a model and effort.
 *
 * Wiring only; the logic lives in pure modules:
 *   signals.ts (features) → engine (rules | llm-judge) → router.ts (floors, no-switch rules, payback
 *   gate, cost ceiling) → here: pi.setModel + pi.setThinkingLevel at turn_end.
 *
 * Design decisions (CLAUDE.md; PREDICTIONS.md relies on them):
 *   1. Switch only after a successful turn (router.ts gate 1).
 *   2. pi.setThinkingLevel after every pi.setModel; log the effort actually sent (before_provider_request).
 *   3. Switch cost from the policy's price sheet only; never Pi's CACHE_TTL_MS or cost table.
 *
 * Env:
 *   ROUTER_POLICY  policy JSON path (default: routing-policy.json next to this file, else ../../policy/)
 *   ROUTER_OUT     trace dir (default: ./.routed-pi). Harbor: /logs/agent/router
 *   ROUTER_MODE    on | off  (off = pinned to the policy's off_switch model, no routing)
 *   Test-only, OFF unless set (logged in plugin_loaded): ROUTER_FORCE_STEP_UP_AT, ROUTER_FORCE_STEP_DOWN_AT
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { Engine, EngineAnswer } from "./engine.ts";
import { rulesEngine } from "./engines/rules.ts";
import { createLlmJudge, type JudgeCallResult, type RecentTurn } from "./engines/llm-judge.ts";
import { floorForPath } from "./floors.ts";
import { loadPolicy, modelKey, tierForModel, tierOf, type ModelRef, type Policy } from "./policy.ts";
import { buildReceipt, explainDecisions, priceUsage, receiptMarkdown, type CallRecord } from "./receipt.ts";
import { route, estimateFor, type Decision } from "./router.ts";
import { initialFeatures, markCacheCold, markSwitched, recordCall, updateFeatures, type Features, type TurnInfo } from "./signals.ts";
import { TraceWriter } from "./trace.ts";
import { runSubtask, SUBTASK_DESCRIPTION, SUBTASK_PARAMETERS, SUBTASK_PROMPT_GUIDELINES, SUBTASK_PROMPT_SNIPPET, type SubtaskSpec } from "./subtask.ts";

export const PLUGIN_VERSION = "0.3.0";
const ENGINE_NAMES = ["rules", "llm-judge"];

function here(): string {
	try { return dirname(fileURLToPath(import.meta.url)); } catch { return process.cwd(); }
}

function findPolicy(): string {
	const cands = [process.env.ROUTER_POLICY, join(here(), "routing-policy.json"), join(here(), "..", "..", "policy", "routing-policy.json")];
	for (const c of cands) if (c && existsSync(c)) return c;
	throw new Error(`routed-pi: no policy file found (tried ${cands.filter(Boolean).join(", ")})`);
}

function readBuildInfo(): unknown {
	const p = join(here(), "build-info.json");
	try { return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null; } catch { return null; }
}

function testSwitch(name: string): number | null {
	const v = process.env[name];
	if (v == null || v === "") return null;
	const n = Number(v);
	return Number.isInteger(n) && n >= 0 ? n : null;
}

function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content.map((b: any) => (b?.type === "text" ? String(b.text ?? "") : "")).join("");
}

export default function routedPi(pi: ExtensionAPI) {
	const policyPath = findPolicy();
	const policy: Policy = loadPolicy(policyPath);
	const out = new TraceWriter(process.env.ROUTER_OUT || join(process.cwd(), ".routed-pi"));
	const tests = { ROUTER_FORCE_STEP_UP_AT: testSwitch("ROUTER_FORCE_STEP_UP_AT"), ROUTER_FORCE_STEP_DOWN_AT: testSwitch("ROUTER_FORCE_STEP_DOWN_AT") };
	let mode: "on" | "off" = process.env.ROUTER_MODE === "off" || !policy.enabled ? "off" : "on";
	// Engine: the policy's, unless ROUTER_ENGINE overrides it (tuning comparisons; logged in plugin_loaded).
	const engineName = process.env.ROUTER_ENGINE || policy.engine;
	if (!ENGINE_NAMES.includes(engineName)) throw new Error(`routed-pi: unknown engine "${engineName}" (have: ${ENGINE_NAMES.join(", ")})`);
	let turnCtx: any = null; // ctx of the turn_end being decided (the judge calls the model through it)
	let judging = false; // true while the judge's own model call runs: its provider events are not agent calls
	const recentTurns: RecentTurn[] = [];
	const overhead: { turn: number; model: string; usage: CallRecord["usage"]; latency_ms: number; stop_reason: string; error: string | null }[] = [];
	const subtaskCalls: { model: string; usage: CallRecord["usage"]; latency_ms: number }[] = [];
	const engine: Engine = engineName === "rules" ? rulesEngine : createLlmJudge({
		recent: () => recentTurns,
		async complete(system, user, signal): Promise<JudgeCallResult> {
			const ref = policy.judge.model;
			const model = turnCtx?.modelRegistry?.find(ref.provider, ref.id);
			if (!model) throw new Error(`judge model ${modelKey(ref)} not in Pi's registry`);
			const t0 = Date.now();
			judging = true;
			try {
				const m: any = await turnCtx.modelRegistry.complete(model,
					{ systemPrompt: system, messages: [{ role: "user", content: [{ type: "text", text: user }], timestamp: t0 }] },
					{ signal, maxTokens: policy.judge.max_output_tokens, cacheRetention: "none" });
				const u = m?.usage ?? {};
				return {
					text: textOf(m?.content), stopReason: String(m?.stopReason ?? "?"), error: m?.errorMessage ?? null,
					usage: { input: u.input ?? 0, cacheRead: u.cacheRead ?? 0, cacheWrite: u.cacheWrite ?? 0, output: u.output ?? 0 },
					latency_ms: Date.now() - t0, model: modelKey(ref),
				};
			} finally {
				judging = false;
			}
		},
	});

	let f: Features = initialFeatures(policy.start_tier);
	let pending: (Partial<CallRecord> & { decided_at_turn: number; requests: unknown[] }) | null = null;
	const calls: CallRecord[] = [];
	let n429 = 0;
	let callN = 0;
	let receiptWritten = false;

	const nameOf = (m: { provider: string; id: string } | undefined | null) => (m ? `${m.provider}/${m.id}` : null);

	async function apply(ctx: any, target: ModelRef, effort: Decision["effort"]): Promise<{ ok: boolean; effective: string }> {
		const model = ctx.modelRegistry.find(target.provider, target.id);
		if (!model) return { ok: false, effective: String(pi.getThinkingLevel()) };
		const ok = await pi.setModel(model);
		// Design decision 2: always set effort explicitly after a model change.
		pi.setThinkingLevel(effort);
		return { ok, effective: String(pi.getThinkingLevel()) };
	}

	// List-price spend so far: agent calls + judge calls + sub-task children (all count toward the ceiling).
	function spentUsd(): number {
		return calls.reduce((s, c) => s + ((c as any).usd_list_price?.total ?? 0), 0)
			+ overhead.reduce((s, o) => s + priceUsage(policy, o.model, o.usage).total, 0)
			+ subtaskCalls.reduce((s, o) => s + priceUsage(policy, o.model, o.usage).total, 0);
	}

	function newPending(d: Partial<CallRecord> & { decided_at_turn: number }) {
		pending = { requests: [], ...d };
	}

	function flushReceipt(reason: string) {
		if (receiptWritten) return;
		receiptWritten = true;
		if (pending && pending.requests.length === 0) {
			out.append("decisions.jsonl", { event: "decision_unused", ...pending, note: "decision made after the last call; no call followed" });
		}
		const r = buildReceipt(policy, calls, n429, overhead, subtaskCalls);
		out.write("receipt.json", JSON.stringify({ reason, ...r }, null, 2) + "\n");
		out.write("receipt.md", receiptMarkdown(r));
	}

	pi.on("session_start", async (_event, ctx: any) => {
		const cur = ctx.model ? { provider: ctx.model.provider, id: ctx.model.id } : undefined;
		out.append("decisions.jsonl", {
			event: "plugin_loaded", plugin: "routed-pi", plugin_version: PLUGIN_VERSION,
			policy_version: policy.version, policy_sha256: policy.sha256, policy_path: policyPath,
			engine: engine.name, engine_source: process.env.ROUTER_ENGINE ? "env ROUTER_ENGINE" : "policy", mode, test_switches: tests, model_at_start: nameOf(cur),
			thinking_at_start: String(pi.getThinkingLevel()), pid: process.pid,
			build_info: readBuildInfo(), // git commit the plugin was uploaded from (harbor_ext/routed_pi.py)
		});
		if (mode === "off") {
			const r = await apply(ctx, policy.off_switch.pinned_model, policy.off_switch.pinned_effort);
			out.append("decisions.jsonl", { event: "routing_off", source: "env ROUTER_MODE=off or policy.enabled=false", pinned: modelKey(policy.off_switch.pinned_model), set_ok: r.ok, effort_effective: r.effective });
			newPending({ decided_at_turn: 0, gate: "routing_off", engine_rule: "off", engine_reason: "routing is off", switch: false, tier: null, floor: null, estimate: null, effort_set: policy.off_switch.pinned_effort });
			return;
		}
		const start = tierOf(policy, policy.start_tier);
		const sw = !cur || cur.provider !== start.model.provider || cur.id !== start.model.id;
		const r = await apply(ctx, start.model, start.effort);
		f = markSwitched(f, start.tier);
		newPending({ decided_at_turn: 0, gate: "start_tier", engine_rule: "start", engine_reason: `policy start tier ${start.tier} (${start.name})`, switch: sw && r.ok, tier: start.tier, floor: null, estimate: null, effort_set: start.effort, effort_effective: r.effective } as any);
	});

	// Effort actually sent, and the model in the payload (design decision 2).
	pi.on("before_provider_request", (event: any) => {
		if (judging) return undefined; // the judge's own call, not an agent call
		const p = event.payload ?? {};
		const req = {
			payload_model: p.model ?? null,
			reasoning_effort: p.reasoning_effort ?? null, reasoning: p.reasoning ?? null, thinking: p.thinking ?? null,
			enable_thinking: p.enable_thinking ?? p.chat_template_kwargs?.enable_thinking ?? null,
			thinking_config: p.generationConfig?.thinkingConfig ?? p.config?.thinkingConfig ?? null,
		};
		if (pending) pending.requests.push(req);
		return undefined; // never modify the request (context integrity)
	});

	pi.on("after_provider_response", (event: any, ctx: any) => {
		if (event.status === 429) {
			n429 += 1;
			const h = event.headers ?? {};
			out.append("429.jsonl", { model: judging ? modelKey(policy.judge.model) : nameOf(ctx.model), source: judging ? "judge" : "agent", status: 429, retry_after: h["retry-after"] ?? null, call: callN + 1 });
		}
	});

	pi.on("message_end", (event: any, ctx: any) => {
		const m = event.message;
		if (m?.role !== "assistant" || judging) return;
		callN += 1;
		const u = m.usage ?? {};
		const usage = { input: u.input ?? 0, cacheRead: u.cacheRead ?? 0, cacheWrite: u.cacheWrite ?? 0, output: u.output ?? 0 };
		const served = m.provider && m.model ? `${m.provider}/${m.model}` : nameOf(ctx.model);
		const d = pending ?? { decided_at_turn: f.turn, requests: [], gate: "no_decision", engine_rule: "none", engine_reason: "no routing decision preceded this call", switch: false, tier: f.tier, floor: null, estimate: null, effort_set: null };
		const sent = d.requests.length ? d.requests[d.requests.length - 1] as any : null;
		// How Pi transmits effort for the model that served this call (Pi 1.8.0 sends none for NVIDIA:
		// compat.supportsReasoningEffort=false, openai-completions.js:1233).
		const compat = ctx.model?.compat ?? {};
		const effortTransport = { supportsReasoningEffort: compat.supportsReasoningEffort ?? null, thinkingFormat: compat.thinkingFormat ?? null };
		const rec: CallRecord & Record<string, unknown> = {
			event: "decision", call: callN, decided_at_turn: d.decided_at_turn,
			model_served: served, tier: d.tier ?? null, switch: !!d.switch,
			effort_set: d.effort_set ?? null, effort_effective: (d as any).effort_effective ?? null,
			effort_sent: sent ? (sent.reasoning_effort ?? sent.reasoning ?? sent.thinking ?? sent.thinking_config ?? sent.enable_thinking ?? null) : null,
			effort_transport: effortTransport,
			payload_model: sent?.payload_model ?? null, attempts: d.requests.length,
			gate: d.gate ?? "?", engine: engine.name, engine_rule: d.engine_rule ?? "?", engine_reason: d.engine_reason ?? "",
			engine_answer: (d as any).engine_answer ?? null, floor: d.floor ?? null,
			features: (d as any).features ?? null, estimate: d.estimate ?? null,
			projected_task_usd: (d as any).projected_task_usd ?? null,
			// budget gate state for the decision that governed this call (spend before the decision)
			budget: (d as any).budget ?? { spent_usd: spentUsd(), ceiling_usd: policy.budget.cost_ceiling_per_task_usd, reached: spentUsd() >= policy.budget.cost_ceiling_per_task_usd, gate: null, note: "no routing decision (start, off, or no turn_end)" },
			usage, usd_list_price: served ? priceUsage(policy, served, usage) : null,
			stop_reason: m.stopReason ?? null, error: m.errorMessage ?? null,
			latency_s: typeof m.timestamp === "number" ? (Date.now() - m.timestamp) / 1000 : null,
			test_switches_used: (d as any).test_switch ?? null,
			task_outcome: null, // filled after the run from Harbor's result.json (scripts/collect_results.py)
		};
		// estimate-vs-actual check for the call this decision governed
		if (d.estimate) (rec as any).estimate_check = { estimated_usd_for_chosen: d.switch ? d.estimate.usd.switch : d.estimate.usd.stay, actual_usd: rec.usd_list_price?.total ?? null };
		out.append("decisions.jsonl", rec);
		calls.push(rec);
		pending = null;
		f = recordCall(f, { model: served ?? "?", ...usage, endedAtMs: Date.now() });
	});

	// Floors: an edit to a sensitive path on a tier below the floor is blocked; the router then
	// steps up (floors override the engine) and the stronger model re-issues the edit.
	pi.on("tool_call", (event: any) => {
		if (mode === "off" || !["edit", "write"].includes(event.toolName)) return;
		const path = event.input?.path;
		if (typeof path !== "string") return;
		const floor = floorForPath(path, policy, process.cwd());
		if (!floor) return;
		f = { ...f, floor_hold: { tier: floor.min_tier, turns_left: floor.hold_turns + 1, floor: floor.name, path } };
		if (f.tier >= floor.min_tier) return;
		out.append("decisions.jsonl", { event: "floor_block", tool: event.toolName, path, floor: floor.name, min_tier: floor.min_tier, tier: f.tier });
		return { block: true, reason: `routed-pi: ${path} is a sensitive path (${floor.why}). The edit was not applied; it will be retried on a stronger model. Re-issue the same edit.` };
	});

	pi.on("session_compact", () => {
		f = markCacheCold(f); // compaction = cache reset
		out.append("decisions.jsonl", { event: "compaction", note: "cache marked cold: the next call is a cache miss" });
	});

	pi.on("turn_end", async (event: any, ctx: any) => {
		const msg = event.message ?? {};
		const toolCalls = (Array.isArray(msg.content) ? msg.content : []).filter((b: any) => b?.type === "toolCall").map((b: any) => ({ id: b.id, name: b.name, args: b.arguments ?? {} }));
		const toolResults = (event.toolResults ?? []).map((r: any) => ({ toolCallId: r.toolCallId, toolName: r.toolName, isError: !!r.isError, text: textOf(r.content) }));
		const t: TurnInfo = { turnIndex: event.turnIndex ?? f.turn, stopReason: msg.stopReason, toolCalls, toolResults };
		f = updateFeatures(f, t, policy);
		turnCtx = ctx;
		recentTurns.push({ turn: f.turn, stopReason: msg.stopReason, tools: toolCalls.map((c: any) => {
			const r = toolResults.find((x: any) => x.toolCallId === c.id);
			return { name: c.name, args: JSON.stringify(c.args ?? {}), isError: !!r?.isError, output: r?.text ?? "" };
		}) });
		if (recentTurns.length > 10) recentTurns.shift();
		if (mode === "off") {
			newPending({ decided_at_turn: f.turn, gate: "routing_off", engine_rule: "off", engine_reason: "routing is off", switch: false, tier: null, floor: null, estimate: null, effort_set: policy.off_switch.pinned_effort });
			return;
		}
		// The actual model may differ from our tier if the engineer switched by hand; follow it.
		const actual = tierForModel(policy, ctx.model ? { provider: ctx.model.provider, id: ctx.model.id } : undefined);
		if (actual && actual.tier !== f.tier) f = { ...f, tier: actual.tier };

		let a: EngineAnswer = await engine.decide(f, policy, ctx.signal);
		const jc = (a.raw as any)?.judge_call;
		if (jc) {
			overhead.push({ turn: f.turn, model: jc.model, usage: jc.usage, latency_ms: jc.latency_ms, stop_reason: jc.stop_reason, error: jc.error });
			out.append("decisions.jsonl", { event: "judge_call", turn: f.turn, ...jc, usd_list_price: priceUsage(policy, jc.model, jc.usage), rule: a.rule, tier_wanted: a.tier, reason: a.reason, confidence: a.confidence });
		}
		let testUsed: string | null = null;
		if (tests.ROUTER_FORCE_STEP_UP_AT != null && f.turn === tests.ROUTER_FORCE_STEP_UP_AT && f.tier < policy.step_up.to_tier) {
			a = { tier: policy.step_up.to_tier, rule: "test.force_step_up", reason: `TEST SWITCH ROUTER_FORCE_STEP_UP_AT=${f.turn}`, confidence: 1 };
			testUsed = "ROUTER_FORCE_STEP_UP_AT";
		}
		if (tests.ROUTER_FORCE_STEP_DOWN_AT != null && f.turn === tests.ROUTER_FORCE_STEP_DOWN_AT && f.tier > policy.step_down.to_tier) {
			a = { tier: policy.step_down.to_tier, rule: "test.force_step_down", reason: `TEST SWITCH ROUTER_FORCE_STEP_DOWN_AT=${f.turn}`, confidence: 1 };
			testUsed = "ROUTER_FORCE_STEP_DOWN_AT";
		}
		const spent = spentUsd();
		const d = route(f, a, policy, { nowMs: Date.now(), turnsLeft: policy.max_turns - f.turn, spentUsd: spent });
		const snapshot = { ...f, calls: undefined, _failed_per_turn: undefined, _edits: undefined } as Record<string, unknown>;
		let effective = String(pi.getThinkingLevel());
		let switched = false;
		if (d.switch) {
			const r = await apply(ctx, tierOf(policy, d.to_tier).model, d.effort);
			effective = r.effective;
			switched = r.ok;
			if (r.ok) f = markSwitched(f, d.to_tier);
			else out.append("decisions.jsonl", { event: "switch_failed", to: modelKey(tierOf(policy, d.to_tier).model), reason: "setModel returned false or model not in registry" });
		}
		newPending({
			decided_at_turn: f.turn, tier: switched ? d.to_tier : f.tier, switch: switched, gate: d.gate,
			engine_rule: d.engine_rule, engine_reason: d.engine_reason, floor: d.floor, estimate: d.estimate as any,
			effort_set: switched ? d.effort : String(pi.getThinkingLevel()),
			...({ effort_effective: effective, engine_answer: a, features: snapshot, projected_task_usd: d.projected_task_usd, test_switch: testUsed, budget: d.budget } as any),
		});
	});

	pi.on("agent_settled", () => flushReceipt("agent_settled"));
	pi.on("session_shutdown", () => flushReceipt("session_shutdown"));

	// Second routing level: sub-tasks. The child sees only the spec (subtask.ts). With routing off, the
	// child runs on the pinned model instead (no routing at all).
	pi.registerTool({
		name: "subtask", label: "Subtask", description: SUBTASK_DESCRIPTION, parameters: SUBTASK_PARAMETERS as any,
		promptSnippet: SUBTASK_PROMPT_SNIPPET, promptGuidelines: SUBTASK_PROMPT_GUIDELINES,
		async execute(toolCallId: string, params: SubtaskSpec, signal: AbortSignal | undefined, _onUpdate: unknown, ctx: any) {
			const cwd = ctx?.cwd ?? process.cwd();
			const pol = mode === "off"
				? { ...policy, subtasks: { ...policy.subtasks, model: policy.off_switch.pinned_model, effort: policy.off_switch.pinned_effort } }
				: policy;
			const r = await runSubtask(params, pol, cwd, signal);
			const attempts = r.attempts.map(({ answer, ...a }) => ({ ...a, usd_list_price: priceUsage(policy, a.model, a.usage) }));
			for (const a of r.attempts) subtaskCalls.push({ model: a.model, usage: a.usage, latency_ms: a.latency_ms });
			out.append("decisions.jsonl", {
				event: "subtask", level: "subtask", tool_call_id: toolCallId, turn: f.turn, mode,
				routed_to: modelKey(pol.subtasks.model), fallback_used: r.attempts.length > 1, ok: r.ok,
				context_given: "spec only (no parent history)", spec: params, spec_chars: r.prompt.length,
				tools: pol.subtasks.tools, attempts,
			});
			if (!r.ok) throw new Error(`subtask failed on every model: ${attempts.map((a) => `${a.model}: ${a.error}`).join("; ")}`);
			return { content: [{ type: "text", text: r.answer }], details: { models: attempts.map((a) => a.model), ok: true } };
		},
	} as any);

	pi.registerCommand("route", {
		description: "routed-pi: explain recent routing decisions; `/route off` pins the model, `/route on` resumes",
		handler: async (args: string, ctx: any) => {
			const [cmd, n] = (args ?? "").trim().split(/\s+/);
			let text: string;
			if (cmd === "off") {
				mode = "off";
				const r = await apply(ctx, policy.off_switch.pinned_model, policy.off_switch.pinned_effort);
				out.append("decisions.jsonl", { event: "routing_off", source: "/route off", pinned: modelKey(policy.off_switch.pinned_model), set_ok: r.ok, effort_effective: r.effective });
				text = `Routing is OFF. Pinned to ${modelKey(policy.off_switch.pinned_model)} at ${r.effective} effort. \`/route on\` resumes.`;
			} else if (cmd === "on") {
				mode = "on";
				out.append("decisions.jsonl", { event: "routing_on", source: "/route on" });
				text = "Routing is ON. The next decision is made at the end of the current turn.";
			} else if (cmd === "status") {
				const r = buildReceipt(policy, calls, n429, overhead, subtaskCalls);
				text = `Routing ${mode.toUpperCase()} · engine ${engine.name} · policy ${policy.version} · tier ${f.tier} (${tierOf(policy, f.tier).model.id}) · ${r.calls} calls, ${r.switches} switches, list-price cost $${r.cost_usd_list_price.total.toFixed(5)}`;
			} else {
				const k = Number(cmd === "explain" ? n : cmd) || 5;
				text = explainDecisions(policy, calls, k);
				const e = estimateFor(f, policy, Date.now(), policy.tiers.find((x) => x.tier !== f.tier)!.tier);
				text += `\nNow: tier ${f.tier}; staying would cost about $${e.usd.stay.toFixed(6)} next call, switching $${e.usd.switch.toFixed(6)} (estimate, cache ${e.warm ? "warm" : "cold"}).`;
			}
			out.append("decisions.jsonl", { event: "route_command", args: args ?? "", text });
			if (ctx?.ui?.notify) ctx.ui.notify(text, "info");
			return text;
		},
	});
}
