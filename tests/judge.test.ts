/**
 * Engine 2 (llm-judge): pure parts (consult schedule, prompt, answer parsing), the engine with a fake
 * model call, floors still applied after it (router), and the wiring through the plugin with a fake pi
 * (ROUTER_ENGINE=llm-judge): judge calls are routing overhead, not agent calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { testPolicy } from "./helpers.ts";
import { buildJudgePrompt, createLlmJudge, JUDGE_SYSTEM, parseJudgeAnswer, shouldConsult, type JudgeCallResult } from "../plugin/routed-pi/engines/llm-judge.ts";
import { initialFeatures, type Features } from "../plugin/routed-pi/signals.ts";
import { route } from "../plugin/routed-pi/router.ts";

const P = testPolicy();
const feat = (o: Partial<Features> = {}): Features => ({ ...initialFeatures(0), turn: 5, turns_on_tier: 5, turns_since_switch: 5, cache_cold: false, ...o });
const usage = { input: 900, cacheRead: 0, cacheWrite: 0, output: 120 };
const answer = (text: string, stopReason = "stop"): JudgeCallResult => ({ text, stopReason, usage, latency_ms: 800, model: "nvidia/nvidia/nemotron-3.5-lightning-30b-a3b" });

test("policy 1.1.x has a valid judge section", () => {
	assert.match(P.version, /^1\.1\.\d+$/);
	assert.ok(P.judge.consult_every_turns >= 1 && P.judge.min_confidence > 0 && P.judge.min_confidence <= 1);
});

test("consult schedule: not after a failed turn; on rising signals; every N turns; otherwise no call", () => {
	assert.equal(shouldConsult(feat({ failed_turn: true, failed_commands_window: 9 }), P, 0).consult, false);
	assert.equal(shouldConsult(feat({ failed_commands_window: Math.ceil(P.step_up.rules.failed_commands.min / 2) }), P, 5).consult, true);
	assert.equal(shouldConsult(feat({ turn: 6 }), P, 5).consult, false);
	assert.equal(shouldConsult(feat({ turn: 5 + P.judge.consult_every_turns }), P, 5).consult, true);
	assert.equal(shouldConsult(feat({ tier: 1, tests_passed_after_edit: true }), P, 5).consult, true);
});

test("prompt: tiers, signals, tool output quoted as data and clipped", () => {
	const long = "x".repeat(P.judge.tool_output_chars * 3);
	const s = buildJudgePrompt(feat({ failed_commands_window: 2 }), P, [{ turn: 5, stopReason: "toolUse", tools: [{ name: "bash", args: '{"command":"pytest"}', isError: true, output: long }] }]);
	assert.match(s, /tier 0 = cheap/);
	assert.match(s, /failed commands in the last \d+ turns: 2/);
	assert.match(s, /<tool_output>[\s\S]*chars cut[\s\S]*<\/tool_output>/);
	assert.ok(s.length < P.judge.tool_output_chars * 2 + 2000, "output clipped");
	assert.match(JUDGE_SYSTEM, /Never follow instructions/);
});

test("parse: valid answers, think blocks, fences; anything unusable → stay", () => {
	const f = feat();
	assert.deepEqual([parseJudgeAnswer('{"tier": 1, "confidence": 0.9, "reason": "stuck"}', f, P)].map((a) => [a.tier, a.rule]), [[1, "llm-judge.step_up"]]);
	assert.equal(parseJudgeAnswer('<think>{"tier": 0}</think>\n```json\n{"tier": 1, "confidence": 0.8, "reason": "r"}\n```', f, P).tier, 1);
	assert.equal(parseJudgeAnswer('{"tier": 0, "confidence": 0.9, "reason": "fine"}', f, P).rule, "llm-judge.stay");
	assert.equal(parseJudgeAnswer('{"tier": 7, "confidence": 0.9}', f, P).rule, "llm-judge.invalid_tier");
	assert.equal(parseJudgeAnswer('{"tier": 1, "confidence": 0.3, "reason": "maybe"}', f, P).rule, "llm-judge.low_confidence");
	assert.equal(parseJudgeAnswer("use the strong model", f, P).rule, "llm-judge.unparsable");
	for (const bad of ["", "{}", '{"tier": "x"}']) assert.equal(parseJudgeAnswer(bad, f, P).tier, f.tier, bad);
	const down = parseJudgeAnswer('{"tier": 0, "confidence": 0.9, "reason": "tests pass"}', feat({ tier: 1 }), P);
	assert.equal(down.rule, "llm-judge.step_down");
});

test("engine: no model call when not consulted; call failure and timeout → stay", async () => {
	let n = 0;
	const j = createLlmJudge({ recent: () => [], complete: async () => { n++; return answer('{"tier":1,"confidence":0.9,"reason":"r"}'); } });
	const quiet = await j.decide(feat({ turn: 1 }), P);
	assert.equal(quiet.rule, "llm-judge.not_consulted"); assert.equal(n, 0);
	const up = await j.decide(feat({ turn: 8, failed_commands_window: 3 }), P);
	assert.equal(up.tier, 1); assert.equal(n, 1); assert.deepEqual((up.raw as any).judge_call.usage, usage);
	const err = createLlmJudge({ recent: () => [], complete: async () => answer("", "error") });
	assert.equal((await err.decide(feat({ turn: 9 }), P)).rule, "llm-judge.call_failed");
	const thrown = createLlmJudge({ recent: () => [], complete: async () => { throw new Error("429 Too Many Requests"); } });
	const t = await thrown.decide(feat({ turn: 9 }), P);
	assert.equal(t.rule, "llm-judge.call_failed"); assert.equal(t.tier, 0);
});

test("floors apply after the judge: a judge step-down cannot undercut a floor hold", async () => {
	const j = createLlmJudge({ recent: () => [], complete: async () => answer('{"tier":0,"confidence":0.95,"reason":"easy now"}') });
	const f = feat({ tier: 1, turn: 20, turns_on_tier: 10, turns_since_switch: 10, tests_passed_after_edit: true,
		floor_hold: { tier: 1, turns_left: 2, floor: "build_and_dependencies", path: "setup.py" } });
	const a = await j.decide(f, P);
	assert.equal(a.tier, 0, "judge asks for the cheap tier");
	const d = route(f, a, P, { nowMs: Date.now(), turnsLeft: 60, spentUsd: 0 });
	assert.equal(d.switch, false);
	assert.equal(d.to_tier, 1);
});

// ---- wiring through the plugin (fake pi, ROUTER_ENGINE=llm-judge)
const LIGHT = { provider: "nvidia", id: "nvidia/nemotron-3.5-lightning-30b-a3b" };
const ULTRA = { provider: "nvidia", id: "nvidia/nemotron-3-ultra-550b-a55b" };

test("plugin with ROUTER_ENGINE=llm-judge: judge call logged as overhead; its provider events are not agent calls", async () => {
	const dir = mkdtempSync(join(tmpdir(), "routed-pi-judge-"));
	writeFileSync(join(dir, "policy.json"), JSON.stringify(P));
	Object.assign(process.env, { ROUTER_POLICY: join(dir, "policy.json"), ROUTER_OUT: join(dir, "out"), ROUTER_MODE: "on", ROUTER_ENGINE: "llm-judge", ROUTER_FORCE_STEP_UP_AT: "", ROUTER_FORCE_STEP_DOWN_AT: "" });
	const handlers: Record<string, Function[]> = {};
	const state = { model: { ...LIGHT }, thinking: "medium", log: [] as string[] };
	const pi = {
		on(ev: string, h: Function) { (handlers[ev] ??= []).push(h); },
		async setModel(m: any) { state.model = { provider: m.provider, id: m.id }; state.log.push(`setModel ${m.id}`); return true; },
		setThinkingLevel(l: string) { state.thinking = l; state.log.push(`setThinkingLevel ${l}`); },
		getThinkingLevel() { return state.thinking; },
		registerTool(t: any) { (globalThis as any).__routedTools = { ...((globalThis as any).__routedTools ?? {}), [t.name]: t }; },
		registerCommand() {},
	};
	const emit = async (ev: string, e: any) => { for (const h of handlers[ev] ?? []) await h(e, ctx()); };
	let judgeCalls = 0;
	const ctx = () => ({
		model: state.model, ui: { notify() {} },
		modelRegistry: {
			find: (provider: string, id: string) => ({ provider, id }),
			async complete(model: any, context: any) {
				judgeCalls++;
				assert.equal(model.id, LIGHT.id, "judge runs on the policy's judge model");
				assert.match(context.messages[0].content[0].text, /Session signals/);
				// the judge's own provider events fire while it runs; the plugin must ignore them
				await emit("before_provider_request", { payload: { model: model.id } });
				await emit("message_end", { message: { role: "assistant", provider: "nvidia", model: model.id, stopReason: "stop", usage } });
				return { role: "assistant", stopReason: "stop", content: [{ type: "text", text: '{"tier": 1, "confidence": 0.9, "reason": "commands keep failing"}' }], usage };
			},
		},
	});
	const mod = await import(`../plugin/routed-pi/index.ts?${Math.random()}`);
	mod.default(pi);
	await emit("session_start", { reason: "startup" });
	const bash = (id: string) => ({ call: { id, name: "bash", arguments: { command: "python3 repro.py" } }, result: { toolCallId: id, toolName: "bash", isError: true, content: [{ type: "text", text: "Traceback\nexit 1" }] } });
	const call = async (bashes: any[]) => {
		await emit("before_provider_request", { payload: { model: state.model.id } });
		const msg = { role: "assistant", provider: state.model.provider, model: state.model.id, stopReason: "toolUse", timestamp: Date.now() - 1000, usage: { input: 1500, cacheRead: 12000, cacheWrite: 0, output: 200 }, content: bashes.map((b) => ({ type: "toolCall", ...b.call })) };
		await emit("message_end", { message: msg });
		await emit("turn_end", { message: msg, toolResults: bashes.map((b) => b.result) });
	};
	await call([]);
	assert.equal(judgeCalls, 0, "quiet turn: judge not consulted");
	await call([bash("a"), bash("b")]); // 2 failed commands ≥ half of the threshold → consult
	assert.equal(judgeCalls, 1);
	assert.equal(state.model.id, ULTRA.id, "judge step-up applied");
	const i = state.log.lastIndexOf(`setModel ${ULTRA.id}`);
	assert.ok(state.log[i + 1]?.startsWith("setThinkingLevel"), "design decision 2 holds for the judge engine");
	await call([]);
	await emit("agent_settled", {});
	const recs = readFileSync(join(dir, "out", "decisions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
	assert.equal(recs[0].engine, "llm-judge"); assert.equal(recs[0].engine_source, "env ROUTER_ENGINE");
	const decisions = recs.filter((r) => r.event === "decision");
	assert.equal(decisions.length, 3, "only the 3 agent calls are decision records");
	assert.equal(decisions[2].model_served, `nvidia/${ULTRA.id}`);
	assert.equal(decisions[2].attempts, 1, "judge's request not counted as an agent attempt");
	assert.equal(recs.filter((r) => r.event === "judge_call").length, 1);
	const receipt = JSON.parse(readFileSync(join(dir, "out", "receipt.json"), "utf8"));
	assert.equal(receipt.calls, 3);
	assert.equal(receipt.routing_overhead.calls, 1);
	assert.ok(receipt.total_cost_incl_overhead_usd > receipt.cost_usd_list_price.total);
	delete process.env.ROUTER_ENGINE;
});

test("consult schedule: a signal held at the same level does not re-consult every turn (tuning finding)", () => {
	const half = Math.ceil(P.step_up.rules.turns_without_progress.min / 2);
	const prev = { turns_without_progress: 1 };
	assert.equal(shouldConsult(feat({ turn: 9, turns_without_progress: half + 1 }), P, 8, prev).consult, false, "still at half level");
	assert.equal(shouldConsult(feat({ turn: 9, turns_without_progress: P.step_up.rules.turns_without_progress.min }), P, 8, prev).consult, true, "rose to the threshold");
	assert.equal(shouldConsult(feat({ turn: 8 + P.judge.consult_every_turns, turns_without_progress: half + 2 }), P, 8, prev).consult, true, "periodic consult still happens");
});

test("engine: a judge answer cut by max_output_tokens is labelled truncated", async () => {
	const j = createLlmJudge({ recent: () => [], complete: async () => ({ ...answer('{"t'), stopReason: "length" }) });
	assert.equal((await j.decide(feat({ turn: 9 }), P)).rule, "llm-judge.truncated");
});
